import json
from datetime import date, datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.entities import CareerRecommendationCache, CompanyProfile, ExternalJob, Internship, InternshipSkill, JobRecommendation, StudentProfile
from app.services.ai_provider import AIProviderError, ai_provider_status
from app.services.career_analysis import get_profile_analysis, student_data
from app.services.career_mentor import build_career_mentor
from app.services.job_matching import build_skill_gaps, score_listing
from app.services.job_sources import _job_dict, fetch_adzuna_jobs, filter_job_matches

try:
    from app.ml.recommender import ml_rank_listings
    _ML_AVAILABLE = True
except ImportError:
    _ML_AVAILABLE = False
    def ml_rank_listings(student_data, listings):
        return listings


def _company_internship(item: Internship) -> dict:
    return {"id": item.id, "title": item.title, "company_id": item.company_id, "company_name": item.company.name,
            "description": item.description, "location": item.location or "Not specified", "remote_work": item.work_mode or "Not specified",
            "employment_type": "Internship", "experience_level": "Entry level", "experience_requirements": "Entry level",
            "salary_min": item.stipend, "salary_max": None, "salary_currency": "INR", "salary_is_estimate": False,
            "stipend": item.stipend, "duration": item.duration, "min_cgpa": item.min_cgpa, "deadline": item.deadline,
            "required_skills": [link.skill.name for link in item.skills], "education_requirements": [],
            "application_url": None, "job_source": "SkillTrack company posting", "source_label": "Company posted",
            "source_url": None, "last_updated": item.created_at, "posted_at": item.created_at}


def _analysis_summary(item: dict, analysis: dict) -> str | None:
    title = item.get("title", "").casefold()
    for path in analysis.get("career_paths", []):
        role = path.get("role", "").casefold()
        if role and (role in title or title in role):
            return path.get("reason")
    return None


def _read_cache(db: Session, student: StudentProfile, cache: CareerRecommendationCache):
    recommendations = db.query(JobRecommendation).filter_by(student_id=student.id).all()
    jobs, internships = [], []
    for record in recommendations:
        if record.external_job_id:
            entity = db.get(ExternalJob, record.external_job_id)
            if not entity or not entity.is_active:
                continue
            item = _job_dict(entity)
        elif record.internship_id:
            entity = db.get(Internship, record.internship_id)
            if not entity or not entity.is_active or (entity.deadline and entity.deadline < date.today()):
                continue
            item = _company_internship(entity)
        else:
            continue
        item.update({"match_percentage": record.matching_score,
                     "matching_skills": json.loads(record.matching_skills_json or "[]"),
                     "missing_skills": json.loads(record.missing_skills_json or "[]"),
                     "eligibility": record.eligibility, "eligible": record.eligibility == "eligible",
                     "analysis_summary": record.analysis_summary})
        (jobs if record.recommendation_type == "job" else internships).append(item)
    jobs.sort(key=lambda item: item["match_percentage"], reverse=True)
    internships.sort(key=lambda item: item["match_percentage"], reverse=True)
    return jobs, internships, json.loads(cache.analysis_json or "{}")


def _persist_recommendations(db: Session, student: StudentProfile, jobs: list[dict], internships: list[dict],
                             analysis: dict, provider: str, fingerprint: str, source_warning: str | None) -> CareerRecommendationCache:
    existing = {row.target_key: row for row in db.query(JobRecommendation).filter_by(student_id=student.id).all()}
    active_keys = set()
    for recommendation_type, items in (("job", jobs), ("internship", internships)):
        for item in items:
            entity_id = item["id"]
            target_key = f"{recommendation_type}:{item.get('job_source', 'SkillTrack')}:{item.get('provider_job_id', entity_id)}"
            active_keys.add(target_key)
            record = existing.get(target_key) or JobRecommendation(student_id=student.id, target_key=target_key)
            record.recommendation_type = recommendation_type
            record.external_job_id = entity_id if recommendation_type == "job" else None
            record.internship_id = entity_id if recommendation_type == "internship" else None
            record.matching_score = item["match_percentage"]
            record.matching_skills_json = json.dumps(item.get("matching_skills", []), ensure_ascii=False)
            record.missing_skills_json = json.dumps(item.get("missing_skills", []), ensure_ascii=False)
            record.eligibility = item.get("eligibility", "unknown")
            record.analysis_summary = item.get("analysis_summary")
            if record.id is None:
                db.add(record)
    for key, record in existing.items():
        if key not in active_keys:
            db.delete(record)
    cache = db.query(CareerRecommendationCache).filter_by(student_id=student.id).first()
    if cache is None:
        cache = CareerRecommendationCache(student_id=student.id)
        db.add(cache)
    cache.profile_hash = fingerprint
    cache.ai_provider = provider
    cache.analysis_json = json.dumps(analysis, ensure_ascii=False)
    cache.source_warning = source_warning
    cache.generated_at = datetime.now(timezone.utc)
    cache.recommendations_generated_at = datetime.now(timezone.utc)
    db.commit()
    return cache


def ensure_recommendations(db: Session, student: StudentProfile, *, force: bool = False) -> dict:
    status = ai_provider_status()
    analysis, provider, fingerprint = get_profile_analysis(db, student, force=force)
    cache = db.query(CareerRecommendationCache).filter_by(student_id=student.id).first()
    snapshot_time = cache.recommendations_generated_at.replace(tzinfo=timezone.utc) if cache and cache.recommendations_generated_at and cache.recommendations_generated_at.tzinfo is None else (cache.recommendations_generated_at if cache else None)
    fresh = cache and snapshot_time and cache.profile_hash == fingerprint and (datetime.now(timezone.utc) - snapshot_time) < timedelta(hours=max(1, settings.recommendation_cache_hours))
    if fresh and not force:
        jobs, internships, cached_analysis = _read_cache(db, student, cache)
        return {"jobs": jobs, "internships": internships, "analysis": cached_analysis, "skill_gap": build_skill_gaps([*jobs, *internships]),
                "career_mentor": build_career_mentor(db, student, cached_analysis, jobs, internships),
                "ai_provider": cache.ai_provider, "ai_configured": status["configured"], "source_warning": cache.source_warning,
                "generated_at": cache.recommendations_generated_at}

    data = student_data(db, student)
    preferred = data["preferred_job_roles"] or [path["role"] for path in analysis.get("career_paths", [])]
    if not preferred:
        preferred = ["Software Developer"]
    external, source_warning = fetch_adzuna_jobs(db, preferred[:4], data.get("preferred_location"), force=force)
    job_rows = []
    for item in external:
        summary = _analysis_summary(item, analysis)
        job_rows.append(score_listing(data, item, analysis_summary=summary))
    internship_rows = db.query(Internship).filter(Internship.is_active.is_(True)).all()
    internship_items = [_company_internship(item) for item in internship_rows if not item.deadline or item.deadline >= date.today()]
    internship_recommendations = [score_listing(data, item, analysis_summary=_analysis_summary(item, analysis)) for item in internship_items]
    # Apply ML ranking (TF-IDF cosine similarity blended with rule-based scores)
    job_rows = ml_rank_listings(data, job_rows)
    internship_recommendations = ml_rank_listings(data, internship_recommendations)
    # ML ranking already sorts, but ensure final sort
    job_rows.sort(key=lambda item: item["match_percentage"], reverse=True)
    internship_recommendations.sort(key=lambda item: item["match_percentage"], reverse=True)
    _persist_recommendations(db, student, job_rows[:50], internship_recommendations[:50], analysis, provider, fingerprint, source_warning)
    cache = db.query(CareerRecommendationCache).filter_by(student_id=student.id).first()
    return {"jobs": job_rows[:50], "internships": internship_recommendations[:50], "analysis": analysis,
            "skill_gap": build_skill_gaps([*job_rows, *internship_recommendations]),
            "career_mentor": build_career_mentor(db, student, analysis, job_rows, internship_recommendations),
            "ai_provider": provider, "ai_configured": status["configured"], "source_warning": source_warning,
            "generated_at": cache.recommendations_generated_at}


def get_job_recommendations(db: Session, student: StudentProfile, *, force: bool = False, **filters) -> dict:
    result = ensure_recommendations(db, student, force=force)
    result["jobs"] = filter_job_matches(result["jobs"], **filters)
    return result


def get_internship_recommendations(db: Session, student: StudentProfile, *, force: bool = False, **filters) -> dict:
    result = ensure_recommendations(db, student, force=force)
    result["internships"] = filter_job_matches(result["internships"], **filters)
    return result


def refresh_recommendations(db: Session, student: StudentProfile, *, force: bool = False) -> dict:
    result = ensure_recommendations(db, student, force=force)
    return {**result, "message": "Recommendations refreshed from your saved profile and available listings."}

