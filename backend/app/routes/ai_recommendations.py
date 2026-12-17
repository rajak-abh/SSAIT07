import json
from threading import Lock

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.dependencies import require_role
from app.database.session import get_db
from app.models.entities import Resume, StudentProfile, User
from app.schemas import ResumeAnalyzeInput
from app.services.ai_provider import AIProviderError, ai_provider_status
from app.services.career_analysis import analyze_resume_text, get_profile_analysis, student_data
from app.services.recommendations import get_internship_recommendations, get_job_recommendations, refresh_recommendations
from app.routes.students import get_profile


router = APIRouter(tags=["AI job recommendations"])
_analysis_guard = Lock()
_analysis_inflight: set[int] = set()


def _filters(role: str | None, location: str | None, remote: str, experience_level: str | None,
             job_type: str | None, min_score: int) -> dict:
    return {"role": role, "location": location, "remote": remote, "experience_level": experience_level,
            "job_type": job_type, "min_score": min_score}


@router.post("/api/ai/analyze-profile")
def analyze_profile(db: Session = Depends(get_db), user: User = Depends(require_role("student"))):
    student = get_profile(db, user)
    with _analysis_guard:
        if student.id in _analysis_inflight:
            raise HTTPException(409, "A profile analysis is already running. Please wait for it to finish.")
        _analysis_inflight.add(student.id)
    try:
        analysis, provider, fingerprint = get_profile_analysis(db, student, force=True, require_ai=True)
    except AIProviderError as exc:
        raise HTTPException(exc.status_code, str(exc)) from exc
    finally:
        with _analysis_guard:
            _analysis_inflight.discard(student.id)
    return {"analysis": analysis, "provider": provider, "profile_fingerprint": fingerprint}


@router.post("/api/ai/analyze-resume")
def analyze_resume(payload: ResumeAnalyzeInput, db: Session = Depends(get_db), user: User = Depends(require_role("student"))):
    student = get_profile(db, user)
    resume = db.query(Resume).filter_by(id=payload.resume_id, student_id=student.id).first()
    if not resume:
        raise HTTPException(404, "Resume not found")
    try:
        parsed = analyze_resume_text(resume.extracted_text)
    except AIProviderError as exc:
        raise HTTPException(exc.status_code, str(exc)) from exc
    # This remains a review draft: only the existing /resumes/{id}/confirm endpoint applies fields.
    parsed["education_details"]["cgpa"] = float(parsed["education_details"]["cgpa"]) if parsed["education_details"].get("cgpa") and parsed["education_details"]["cgpa"].replace(".", "", 1).isdigit() else None
    parsed["education_details"]["graduation_year"] = int(parsed["education_details"]["graduation_year"]) if parsed["education_details"].get("graduation_year", "").isdigit() else None
    parsed["education_details"]["university"] = parsed["education_details"].get("university") or ""
    parsed["education_details"]["college"] = parsed["education_details"].get("college") or ""
    parsed["education_details"]["degree"] = parsed["education_details"].get("degree") or ""
    parsed["education_details"]["branch"] = parsed["education_details"].get("branch") or ""
    parsed["education"] = parsed.get("education", [])
    parsed["parsed_by"] = parsed.pop("source", "AI")
    resume.parsed_data = json.dumps(parsed, ensure_ascii=False)
    db.commit()
    return {"id": resume.id, "filename": resume.filename, "parsed": parsed, "message": "AI extraction is ready for review. No profile data has been changed."}


@router.get("/api/jobs/recommendations")
def job_recommendations(role: str | None = Query(default=None, max_length=120), location: str | None = Query(default=None, max_length=160),
                        remote: str = Query(default="any", pattern="^(any|remote|onsite)$"), experience_level: str | None = Query(default=None, max_length=40),
                        job_type: str | None = Query(default=None, max_length=40), min_score: int = Query(default=0, ge=0, le=100),
                        db: Session = Depends(get_db), user: User = Depends(require_role("student"))):
    student = get_profile(db, user)
    return get_job_recommendations(db, student, **_filters(role, location, remote, experience_level, job_type, min_score))


@router.get("/api/internships/recommendations")
def internship_recommendations(role: str | None = Query(default=None, max_length=120), location: str | None = Query(default=None, max_length=160),
                               remote: str = Query(default="any", pattern="^(any|remote|onsite)$"), experience_level: str | None = Query(default=None, max_length=40),
                               job_type: str | None = Query(default=None, max_length=40), min_score: int = Query(default=0, ge=0, le=100),
                               db: Session = Depends(get_db), user: User = Depends(require_role("student"))):
    student = get_profile(db, user)
    return get_internship_recommendations(db, student, **_filters(role, location, remote, experience_level, job_type, min_score))


@router.get("/api/ai/skill-gap")
def skill_gap(db: Session = Depends(get_db), user: User = Depends(require_role("student"))):
    student = get_profile(db, user)
    result = get_job_recommendations(db, student)
    return {"skill_gap": result["skill_gap"], "career_insights": result["analysis"], "generated_at": result["generated_at"],
            "ai_provider": result["ai_provider"], "ai_configured": result["ai_configured"], "source_warning": result["source_warning"]}


@router.post("/api/ai/refresh-recommendations")
def refresh_student_recommendations(force: bool = Query(default=False), db: Session = Depends(get_db), user: User = Depends(require_role("student"))):
    student = get_profile(db, user)
    try:
        return refresh_recommendations(db, student, force=force)
    except AIProviderError as exc:
        raise HTTPException(exc.status_code, str(exc)) from exc


@router.get("/api/ai/status")
def analysis_status(user: User = Depends(require_role("student"))):
    return ai_provider_status()
