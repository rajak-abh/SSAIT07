import hashlib
import json
import re
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse, urlunparse

import httpx
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.entities import ExternalJob, JobSearchCache
from app.services.ai_provider import AIProviderError, ai_provider_status
from app.services.career_analysis import analyze_job_descriptions


class JobSourceError(RuntimeError):
    pass


SKILL_TERMS = [
    "Python", "Java", "JavaScript", "TypeScript", "C++", "C#", "Go", "Rust", "PHP", "Ruby", "Kotlin", "Swift",
    "HTML", "CSS", "React", "Angular", "Vue", "Next.js", "Node.js", "Express", "FastAPI", "Django", "Flask",
    "Spring Boot", ".NET", "REST API", "GraphQL", "SQL", "PostgreSQL", "MySQL", "MongoDB", "Redis", "Oracle",
    "Machine Learning", "Deep Learning", "TensorFlow", "PyTorch", "scikit-learn", "NLP", "Computer Vision", "Pandas",
    "NumPy", "Power BI", "Tableau", "Excel", "Data Analysis", "Data Visualization", "Statistics", "Spark", "Hadoop",
    "AWS", "Azure", "Google Cloud", "Docker", "Kubernetes", "Terraform", "Linux", "Jenkins", "GitHub Actions", "CI/CD",
    "Cybersecurity", "Penetration Testing", "Networking", "QA", "Selenium", "Playwright", "Cypress", "Jest", "Pytest",
    "Agile", "Communication", "Leadership", "Problem Solving", "Teamwork", "System Design", "Microservices", "Git",
]


def extract_required_skills(title: str, description: str) -> list[str]:
    text = f"{title}\n{description}"
    return [skill for skill in SKILL_TERMS if re.search(rf"(?<![\w]){re.escape(skill)}(?![\w])", text, re.I)]


def _safe_adzuna_url(raw: str | None) -> str | None:
    if not raw:
        return None
    parsed = urlparse(raw)
    hostname = (parsed.hostname or "").lower()
    allowed = ("adzuna.co.uk", "adzuna.com", "adzuna.in", "adzuna.co.in", "adzuna.com.au", "adzuna.co.nz", "adzuna.ca", "adzuna.de", "adzuna.fr")
    if parsed.scheme not in {"http", "https"} or not any(hostname == domain or hostname.endswith("." + domain) for domain in allowed):
        return None
    return urlunparse(("https", parsed.netloc, parsed.path, parsed.params, parsed.query, ""))


def _remote_work(title: str, description: str) -> str:
    text = f"{title} {description}".casefold()
    remote = bool(re.search(r"\b(remote|work from home|fully distributed|home[- ]based)\b", text))
    onsite = bool(re.search(r"\b(on[- ]?site|in[- ]office|office based)\b", text))
    if remote and onsite:
        return "Hybrid"
    return "Remote" if remote else "On-site" if onsite else "Not specified"


def _job_payload(raw: dict, country: str) -> dict | None:
    url = _safe_adzuna_url(raw.get("redirect_url"))
    title = (raw.get("title") or "").strip()
    identifier = str(raw.get("id") or "").strip()
    if not url or not title or not identifier:
        return None
    location = raw.get("location") or {}
    company = raw.get("company") or {}
    description = (raw.get("description") or "").strip()
    try:
        posted = datetime.fromisoformat(raw["created"].replace("Z", "+00:00")) if raw.get("created") else None
    except (ValueError, TypeError):
        posted = None
    return {
        "source": "Adzuna", "provider_job_id": identifier, "country": country,
        "title": title[:250], "company": company.get("display_name", "")[:200] or None,
        "description": description[:12000], "location": (location.get("display_name") or "Location not specified")[:250],
        "remote_work": _remote_work(title, description),
        "employment_type": raw.get("contract_time") or raw.get("contract_type"), "experience_level": "",
        "salary_min": raw.get("salary_min"), "salary_max": raw.get("salary_max"),
        "salary_currency": {"in": "INR", "gb": "GBP", "us": "USD", "ca": "CAD", "au": "AUD", "de": "EUR"}.get(country.lower()),
        "salary_is_estimate": bool(raw.get("salary_is_predicted")), "application_url": url,
        "required_skills_json": json.dumps(extract_required_skills(title, description)),
        "education_requirements_json": "[]", "fetched_at": datetime.now(timezone.utc), "posted_at": posted, "is_active": True,
    }


def _job_dict(item: ExternalJob) -> dict:
    return {
        "id": item.id, "provider_job_id": item.provider_job_id, "title": item.title, "company_name": item.company,
        "description": item.description, "required_skills": json.loads(item.required_skills_json or "[]"),
        "education_requirements": json.loads(item.education_requirements_json or "[]"),
        "experience_requirements": item.experience_level or "Not specified", "experience_level": item.experience_level or "Not specified",
        "location": item.location or "Not specified", "remote_work": item.remote_work, "employment_type": item.employment_type or "Not specified",
        "salary_min": item.salary_min, "salary_max": item.salary_max, "salary_currency": item.salary_currency,
        "salary_is_estimate": item.salary_is_estimate, "application_url": item.application_url, "job_source": item.source,
        "source_url": "https://www.adzuna.in/", "source_label": "Adzuna", "posted_at": item.posted_at,
        "last_updated": item.fetched_at,
    }


def fetch_adzuna_jobs(db: Session, role_terms: list[str], location: str | None, *, force: bool = False) -> tuple[list[dict], str | None]:
    if not settings.adzuna_app_id or not settings.adzuna_app_key:
        return [], "Adzuna is not configured; showing verified internships from the SkillTrack database."
    query = " ".join(dict.fromkeys(role.strip() for role in role_terms if role.strip()))[:160] or "software developer"
    where = (location or "").strip()[:160]
    country = settings.adzuna_country.strip().lower()
    if not re.fullmatch(r"[a-z]{2}", country):
        return [], "ADZUNA_COUNTRY must be a two-letter country code."
    cache_key = hashlib.sha256(json.dumps([country, query.casefold(), where.casefold()], separators=(",", ":")).encode()).hexdigest()
    cache = db.query(JobSearchCache).filter_by(query_hash=cache_key).first()
    fresh_after = datetime.now(timezone.utc) - timedelta(hours=max(1, settings.adzuna_cache_hours))
    if cache and cache.fetched_at.replace(tzinfo=timezone.utc) > fresh_after and not force:
        ids = json.loads(cache.job_ids_json or "[]")
        rows = db.query(ExternalJob).filter(ExternalJob.id.in_(ids), ExternalJob.is_active.is_(True)).all() if ids else []
        return [_job_dict(row) for row in rows], None
    try:
        response = httpx.get(
            f"https://api.adzuna.com/v1/api/jobs/{country}/search/1",
            params={"app_id": settings.adzuna_app_id, "app_key": settings.adzuna_app_key,
                    "results_per_page": 20, "what": query, "content-type": "application/json", **({"where": where} if where else {})},
            timeout=httpx.Timeout(15.0, connect=5.0),
        )
        if response.status_code == 429:
            return [], "The job source rate limit was reached. Try again after a short wait."
        response.raise_for_status()
        raw_results = response.json().get("results", [])
    except (httpx.HTTPError, ValueError):
        # Continue to use live verified company listings even if the external provider is down.
        return [], "Live job search is temporarily unavailable; showing verified internships from the SkillTrack database."
    normalized = [payload for item in raw_results if isinstance(item, dict) if (payload := _job_payload(item, country))]
    for payload in normalized:
        row = db.query(ExternalJob).filter_by(source=payload["source"], provider_job_id=payload["provider_job_id"]).first()
        if row is None:
            row = ExternalJob(**payload)
            db.add(row)
        else:
            for field, value in payload.items():
                setattr(row, field, value)
    db.flush()
    rows_by_key = {row.provider_job_id: row for row in db.query(ExternalJob).filter(
        ExternalJob.source == "Adzuna", ExternalJob.provider_job_id.in_([item["provider_job_id"] for item in normalized])
    ).all()} if normalized else {}
    job_ids = [rows_by_key[item["provider_job_id"]].id for item in normalized if item["provider_job_id"] in rows_by_key]
    if cache is None:
        cache = JobSearchCache(query_hash=cache_key)
        db.add(cache)
    cache.job_ids_json = json.dumps(job_ids)
    cache.fetched_at = datetime.now(timezone.utc)
    try:
        provider_status = ai_provider_status()
        if provider_status["configured"]:
            unanalysed = [item for item in normalized if not json.loads(rows_by_key[item["provider_job_id"]].education_requirements_json or "[]") and not json.loads(rows_by_key[item["provider_job_id"]].required_skills_json or "[]")]
            try:
                analyses = analyze_job_descriptions([{"id": rows_by_key[item["provider_job_id"]].id, **item} for item in unanalysed[:10]])
                for job_id, analysis in analyses.items():
                    row = db.get(ExternalJob, int(job_id))
                    if row:
                        row.required_skills_json = json.dumps(analysis["required_skills"] or json.loads(row.required_skills_json or "[]"))
                        row.education_requirements_json = json.dumps(analysis["education_requirements"])
                        row.experience_level = analysis["experience_level"] or row.experience_level
                        if analysis["remote_work"] in {"Remote", "On-site", "Hybrid"}:
                            row.remote_work = analysis["remote_work"]
            except AIProviderError:
                pass
    finally:
        db.commit()
    rows = db.query(ExternalJob).filter(ExternalJob.id.in_(job_ids), ExternalJob.is_active.is_(True)).all() if job_ids else []
    return [_job_dict(row) for row in rows], None


def filter_job_matches(items: list[dict], *, role: str | None = None, location: str | None = None,
                       remote: str = "any", experience_level: str | None = None, job_type: str | None = None,
                       min_score: int = 0) -> list[dict]:
    out = []
    for item in items:
        if item.get("match_percentage", 0) < min_score:
            continue
        if role and role.casefold() not in item.get("title", "").casefold():
            continue
        if location and location.casefold() not in item.get("location", "").casefold():
            continue
        mode = item.get("remote_work", "").casefold()
        if remote == "remote" and mode != "remote":
            continue
        if remote == "onsite" and mode not in {"on-site", "hybrid"}:
            continue
        if experience_level and experience_level.casefold() not in item.get("experience_level", "").casefold():
            continue
        normalized_type = item.get("employment_type", "").casefold().replace("-", "_").replace(" ", "_")
        if job_type and job_type.casefold() not in normalized_type:
            continue
        out.append(item)
    return out
