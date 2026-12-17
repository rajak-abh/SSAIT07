import re
from collections import Counter
from datetime import date

from app.core.config import settings


ALIASES = {"js": "javascript", "jscript": "javascript", "ts": "typescript", "react.js": "react", "node": "node.js",
           "nodejs": "node.js", "postgres": "postgresql", "ml": "machine learning", "py torch": "pytorch"}
RESOURCE_LINKS = {
    "python": ("Python tutorial", "https://docs.python.org/3/tutorial/"),
    "javascript": ("MDN JavaScript guide", "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide"),
    "typescript": ("TypeScript handbook", "https://www.typescriptlang.org/docs/handbook/intro.html"),
    "react": ("React Learn", "https://react.dev/learn"), "sql": ("PostgreSQL tutorial", "https://www.postgresql.org/docs/current/tutorial.html"),
    "docker": ("Docker Get Started", "https://docs.docker.com/get-started/"),
    "kubernetes": ("Kubernetes Basics", "https://kubernetes.io/docs/tutorials/kubernetes-basics/"),
    "aws": ("AWS Skill Builder", "https://skillbuilder.aws/"),
    "azure": ("Microsoft Learn: Azure", "https://learn.microsoft.com/training/azure/"),
    "java": ("Dev.java learning paths", "https://dev.java/learn/"),
    "machine learning": ("Google Machine Learning Crash Course", "https://developers.google.com/machine-learning/crash-course"),
    "fastapi": ("FastAPI tutorial", "https://fastapi.tiangolo.com/tutorial/"),
    "django": ("Django tutorial", "https://docs.djangoproject.com/en/stable/intro/tutorial01/"),
    "git": ("Pro Git book", "https://git-scm.com/book/en/v2"),
}


def _norm(value: str) -> str:
    normalized = re.sub(r"\s+", " ", value.casefold().strip())
    return ALIASES.get(normalized, normalized)


def _overlap_ratio(required: list[str], actual: list[str]) -> tuple[float, list[str], list[str]]:
    actual_norm = {_norm(item) for item in actual if item}
    unique_required = list(dict.fromkeys(item.strip() for item in required if item.strip()))
    if not unique_required:
        return 0.0, [], []
    matched = [item for item in unique_required if _norm(item) in actual_norm]
    missing = [item for item in unique_required if _norm(item) not in actual_norm]
    return len(matched) / len(unique_required), matched, missing


def _experience_years(experience: list[dict]) -> float:
    today = date.today()
    total_months = 0
    for item in experience:
        try:
            start = date.fromisoformat(item["start_date"][:10]) if item.get("start_date") else None
            end = date.fromisoformat(item["end_date"][:10]) if item.get("end_date") else today
        except (ValueError, TypeError):
            continue
        if start and end >= start:
            total_months += max(0, (end.year - start.year) * 12 + end.month - start.month)
    return total_months / 12


def _requirements_text(item: dict) -> str:
    return " ".join(str(item.get(key) or "") for key in ("experience_requirements", "experience_level", "description")).casefold()


def _education_score(data: dict, requirements: list[str], listing_text: str) -> float:
    degree = (data["education"].get("degree") or "").casefold()
    branch = (data["education"].get("branch") or "").casefold()
    requirements = [value.casefold() for value in requirements if value]
    if requirements:
        known = [value for value in (degree, branch) if value]
        return sum(any(value in requirement or requirement in value for value in known) for requirement in requirements) / len(requirements) if known else 0.0
    # No employer education rule means there is no disqualifying mismatch.
    return 0.5


def _experience_score(data: dict, item: dict) -> float:
    requirement = (item.get("experience_level") or item.get("experience_requirements") or "").casefold()
    if not requirement or requirement == "not specified":
        return 0.5
    if any(term in requirement for term in ("entry", "intern", "graduate", "junior", "no experience")):
        return 1.0
    years_required = re.search(r"(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)", requirement)
    actual = _experience_years(data["experience"])
    if years_required:
        minimum = float(years_required.group(1))
        return min(1.0, actual / minimum) if minimum > 0 else 1.0
    if any(term in requirement for term in ("senior", "lead", "principal")):
        return min(1.0, actual / 5)
    if "mid" in requirement:
        return min(1.0, actual / 2)
    return 0.0


def _project_score(data: dict, required_skills: list[str], listing: dict) -> float:
    project_text = " ".join(" ".join([p["name"], p["description"], " ".join(p["technologies"])]) for p in data["projects"]).casefold()
    if not project_text:
        return 0.0
    if required_skills:
        return sum(_norm(skill) in {_norm(term) for term in re.findall(r"[\w+#.]+", project_text)} or skill.casefold() in project_text for skill in required_skills) / len(required_skills)
    title_tokens = {token for token in re.findall(r"[a-z0-9+#.]{3,}", listing.get("title", "").casefold())}
    return len(title_tokens & set(re.findall(r"[a-z0-9+#.]{3,}", project_text))) / len(title_tokens) if title_tokens else 0.0


def _interest_score(data: dict, listing: dict) -> float:
    interests = [*data["career_interests"], *data["preferred_job_roles"]]
    title = listing.get("title", "").casefold()
    description = listing.get("description", "").casefold()
    scores = [1.0 if value.casefold() in title else 0.5 if value.casefold() in description else 0.0 for value in interests]
    preferred_type = (data.get("preferred_job_type") or "").casefold().replace("-", "_").replace(" ", "_")
    listing_type = (listing.get("employment_type") or "").casefold().replace("-", "_").replace(" ", "_")
    if preferred_type and listing_type:
        scores.append(1.0 if preferred_type in listing_type or listing_type in preferred_type else 0.0)
    return max(scores, default=0.0)


def _location_score(data: dict, listing: dict) -> float:
    preference = (data.get("preferred_location") or "").casefold().strip()
    work_preference = (data.get("remote_preference") or "any").casefold()
    location = (listing.get("location") or "").casefold()
    work_mode = (listing.get("remote_work") or "not specified").casefold()
    score = 1.0 if not preference else 1.0 if preference in location else 0.0
    if work_preference != "any":
        mode_match = (work_preference == "remote" and work_mode == "remote") or (work_preference == "onsite" and work_mode in {"on-site", "hybrid"})
        if work_mode == "not specified":
            mode_match = False
        score = min(score, 1.0 if mode_match else 0.0)
    return score


def _eligibility(data: dict, item: dict, matched_education: float) -> str:
    min_cgpa = item.get("min_cgpa")
    cgpa = data["education"].get("cgpa")
    if min_cgpa is not None:
        if cgpa is None:
            return "unknown"
        if cgpa < min_cgpa:
            return "not_eligible"
    education_requirements = item.get("education_requirements") or []
    if education_requirements:
        if not data["education"].get("degree") and not data["education"].get("branch"):
            return "unknown"
        if matched_education < 1:
            return "not_eligible"
    return "eligible" if min_cgpa is not None or education_requirements else "unknown"


def score_listing(data: dict, item: dict, *, analysis_summary: str | None = None) -> dict:
    student_skills = [skill["name"] for skill in data["skills"]]
    required = item.get("required_skills") or []
    skill_match, matching, missing = _overlap_ratio(required, student_skills)
    education_match = _education_score(data, item.get("education_requirements") or [], item.get("description", ""))
    experience_match = _experience_score(data, item)
    project_match = _project_score(data, required, item)
    interest_match = _interest_score(data, item)
    location_match = _location_score(data, item)
    weights = settings.job_match_weights
    weight_total = sum(max(0.0, weight) for weight in weights.values())
    components = {"technical_skill": skill_match, "education": education_match, "experience": experience_match,
                  "project_relevance": project_match, "career_interest": interest_match, "location": location_match}
    score = 100 * sum(max(0.0, weights[key]) * components[key] for key in components) / weight_total if weight_total else 0
    eligibility = _eligibility(data, item, education_match)
    return {**item, "match_percentage": round(max(0, min(100, score))), "matching_skills": matching,
            "missing_skills": missing, "eligible": eligibility == "eligible", "eligibility": eligibility,
            "match_breakdown": {key: round(value * 100) for key, value in components.items()},
            "analysis_summary": analysis_summary}


def build_skill_gaps(recommendations: list[dict]) -> dict:
    recommended = [item for item in recommendations if item.get("match_percentage", 0) >= 20]
    frequency = Counter(skill for item in recommended for skill in item.get("missing_skills", []))
    details = []
    for skill, count in frequency.most_common(20):
        examples = [item for item in recommended if skill in item.get("missing_skills", [])]
        role_names = list(dict.fromkeys(item.get("title", "this role") for item in examples[:3]))
        context = next((sentence.strip() for item in examples for sentence in re.split(r"(?<=[.!?])\s+", item.get("description", "")) if skill.casefold() in sentence.casefold()), "")
        resource = RESOURCE_LINKS.get(_norm(skill))
        details.append({"skill": skill, "priority": "High" if count >= 3 else "Medium" if count == 2 else "Recommended",
                        "recommended_for": role_names,
                        "why_required": context[:240] if context else f"This skill is listed in {count} matched job or internship posting(s).",
                        "resource_name": resource[0] if resource else "Learning resource",
                        "resource_url": resource[1] if resource else None, "listing_count": count})
    strengths = list(dict.fromkeys(skill for item in recommended for skill in item.get("matching_skills", [])))
    return {"existing_skills": strengths, "missing_skills": details,
            "roadmap": [{"step": index + 1, "skill": item["skill"], "priority": item["priority"], "reason": item["why_required"],
                         "resource_name": item["resource_name"], "resource_url": item["resource_url"]} for index, item in enumerate(details[:8])]}
