"""Evidence-based career plans derived from one student's saved profile."""
from __future__ import annotations

import json
import re
from typing import Any

from app.models.entities import Resume
from app.services.career_analysis import student_data


ROLE_REQUIREMENTS = {
    "Full Stack Developer": ["HTML", "CSS", "JavaScript", "React", "Node.js", "REST APIs", "SQL", "Authentication", "Deployment"],
    "Frontend Developer": ["HTML", "CSS", "JavaScript", "React", "TypeScript", "Accessibility", "Testing", "Deployment"],
    "Backend Developer": ["Python", "REST APIs", "SQL", "Database design", "Authentication", "Testing", "Deployment"],
    "Software Development Engineer": ["Data structures", "Algorithms", "Programming", "OOP", "SQL", "Testing", "System design"],
    "Data Analyst": ["SQL", "Python", "Statistics", "Data visualization", "Excel", "Data cleaning"],
    "Data Scientist": ["Python", "Statistics", "SQL", "Machine learning", "Data visualization", "Model evaluation"],
    "AI/ML Engineer": ["Python", "Linear algebra", "Statistics", "Machine learning", "Model evaluation", "Deployment"],
    "DevOps Engineer": ["Linux", "Git", "Docker", "CI/CD", "Cloud", "Monitoring", "Infrastructure as code"],
    "Cloud Engineer": ["Linux", "Networking", "Cloud", "IAM", "Containers", "Infrastructure as code", "Monitoring"],
}

RESOURCES = {
    "javascript": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide",
    "react": "https://react.dev/learn", "node.js": "https://nodejs.org/en/learn",
    "python": "https://docs.python.org/3/tutorial/", "sql": "https://www.postgresql.org/docs/current/tutorial.html",
    "machine learning": "https://developers.google.com/machine-learning/crash-course",
    "docker": "https://docs.docker.com/get-started/", "cloud": "https://learn.microsoft.com/training/azure/",
    "data structures": "https://www.geeksforgeeks.org/data-structures/",
    "algorithms": "https://www.geeksforgeeks.org/fundamentals-of-algorithms/",
}


def _norm(text: str) -> str:
    return re.sub(r"[^a-z0-9+#.]", "", text.casefold())


def build_career_mentor(db, student, analysis: dict[str, Any], jobs: list[dict], internships: list[dict]) -> dict:
    data = student_data(db, student)
    skills = data["skills"]
    skill_names = [item["name"] for item in skills]
    skill_map = {_norm(item["name"]): item for item in skills}
    evidence_text = " ".join(
        [" ".join(skill_names), " ".join(p["name"] + " " + p["description"] + " " + " ".join(p["technologies"]) for p in data["projects"]),
         " ".join(e["title"] + " " + e["description"] for e in data["experience"])]
    ).casefold()
    paths = []
    for path in analysis.get("career_paths", [])[:8]:
        role = path.get("role", "")
        requirement = next((v for k, v in ROLE_REQUIREMENTS.items() if k.casefold() == role.casefold()), ROLE_REQUIREMENTS["Software Development Engineer"])
        existing, gaps = [], []
        for skill in requirement:
            entry = skill_map.get(_norm(skill))
            if entry or skill.casefold() in evidence_text:
                existing.append(skill)
                if entry and entry["proficiency"] < 70:
                    gaps.append(skill)
            else:
                gaps.append(skill)
        preference_bonus = 12 if any(role.casefold() in value.casefold() or value.casefold() in role.casefold() for value in data["preferred_job_roles"] + data["career_interests"]) else 0
        project_hits = sum(1 for project in data["projects"] if any(t.casefold() in (project["description"] + " " + " ".join(project["technologies"])).casefold() for t in requirement))
        score = round(min(96, 20 + 65 * len(existing) / max(1, len(requirement)) + min(10, project_hits * 5) + preference_bonus))
        missing_details = []
        for skill in gaps:
            current = skill_map.get(_norm(skill))
            level = current["proficiency"] if current else (20 if skill.casefold() in evidence_text else 0)
            missing_details.append({"skill": skill, "priority": "High" if len(missing_details) < 3 else "Medium",
                "current_level": level, "required_level": 70,
                "reason": f"{skill} is a core requirement for {role} and is {'not demonstrated' if level == 0 else 'below the target proficiency'} in your profile.",
                "resource_url": RESOURCES.get(skill.casefold()), "learning_topics": [f"{skill} fundamentals", f"Apply {skill} in a small {role} task"]})
        paths.append({"role": role, "match_percentage": score, "why_suited": path.get("reason", ""),
            "existing_relevant_skills": existing, "missing_skills": missing_details,
            "difficulty": "Advanced" if len(gaps) > 5 else "Intermediate" if gaps else "Ready to specialize",
            "career_opportunities": [f"{role} roles in {data['education'].get('branch') or 'software and technology'} teams", "Internships and entry-level openings that match your experience"],
            "next_steps": [f"Build one portfolio project demonstrating {gaps[0]}" if gaps else "Deepen one existing project with testing and deployment", f"Use your {len(existing)} relevant skill(s) in a role-specific portfolio and resume"]})
    paths.sort(key=lambda item: item["match_percentage"], reverse=True)

    existing_project_text = " ".join(p["name"] + " " + p["description"] + " " + " ".join(p["technologies"]) for p in data["projects"]).casefold()
    project_advice = [{"project": p["name"], "action": "improve", "suggestions": ["Add tests and document setup", "Publish a live demo and explain your design decisions", "Add measurable outcomes and screenshots to the README"]} for p in data["projects"][:5]]
    target = paths[0] if paths else None
    if target:
        for project in project_advice:
            project["technologies"] = [gap["skill"] for gap in target["missing_skills"][:4]]
            project["features"] = ["Automated tests and input validation", "Authentication and persistent data", "Deployed demo with monitoring and setup documentation"]
            project["resume_value"] = f"Strengthens your {target['role']} evidence by showing maintainability and a working deployment."
        idea = f"{target['role']} portfolio project"
        project_demonstrates_target = any(
            any(_norm(skill) in _norm(project["name"] + " " + project["description"] + " " + " ".join(project["technologies"])) for skill in target["existing_relevant_skills"])
            for project in data["projects"]
        )
        if not project_demonstrates_target and not any(word in existing_project_text for word in target["role"].casefold().split()[:2]):
            project_advice.append({"project": idea, "action": "build", "technologies": target["missing_skills"][0:4] and [g["skill"] for g in target["missing_skills"][:4]] or target["existing_relevant_skills"][:4],
                "features": ["Authentication and role-based access", "Validated API with persistent storage", "Automated tests, deployment, and clear documentation"],
                "resume_value": f"Demonstrates an end-to-end {target['role']} workflow with production practices."})

    tasks = []
    if target:
        for gap in target["missing_skills"][:8]:
            tasks.append({"topic": gap["skill"], "priority": gap["priority"], "estimated_duration": "1–2 weeks", "learning_objective": f"Reach practical working ability in {gap['skill']} for {target['role']} work.", "practical_assignment": f"Build a small feature using {gap['skill']} and add it to a portfolio project.", "expected_outcome": f"A reviewed code sample demonstrating {gap['skill']}.", "resource_url": gap["resource_url"]})
        if not tasks:
            tasks.append({"topic": "Production quality and interview practice", "priority": "High", "estimated_duration": "2 weeks", "learning_objective": f"Strengthen your existing {target['role']} evidence.", "practical_assignment": "Add tests, deployment, monitoring, and a concise architecture note to your strongest project.", "expected_outcome": "A deployable project you can explain in interviews."})
    roadmap = [{"month": index // 2 + 1, "tasks": tasks[index:index + 2]} for index in range(0, min(len(tasks), 8), 2)]

    profile_fields = [bool(data.get("full_name")), bool(data["education"].get("degree")), bool(data["education"].get("branch")), data["education"].get("cgpa") is not None,
        bool(skills), bool(data["projects"]), bool(data["certifications"]), bool(data["experience"]), bool(data["achievements"]), bool(data["career_interests"] or data["preferred_job_roles"])]
    resume = db.query(Resume).filter_by(student_id=student.id).order_by(Resume.created_at.desc()).first()
    resume_text = resume.extracted_text.casefold() if resume else ""
    resume_suggestions = []
    missing_resume_information = []
    for label, terms in [("Add measurable outcomes to project and work bullets", ("%", "increased", "reduced", "users", "latency")), ("Add links to source code or live demos", ("github.com", "http://", "https://")), ("Include a concise summary tailored to your target role", ("summary", "objective"))]:
        if not any(term in resume_text for term in terms): resume_suggestions.append(label)
    if not resume: resume_suggestions.insert(0, "Upload a resume to get a content-based review; no resume is currently saved.")
    if resume:
        parsed = json.loads(resume.parsed_data or "{}")
        for key, label in (("name", "name"), ("email", "contact email"), ("education", "education"), ("skills", "technical skills"), ("projects", "project evidence"), ("experience", "work experience")):
            if not parsed.get(key): missing_resume_information.append(label)
    resume_quality = {"score": None if not resume else max(0, 100 - len(resume_suggestions) * 20 - len(missing_resume_information) * 8),
        "missing_information": missing_resume_information if resume else ["Upload a resume for content review"],
        "strengths": ([label for label, terms in [("Quantified results", ("%", "increased", "reduced", "users", "latency")), ("Portfolio links", ("github.com", "http://", "https://"))] if any(term in resume_text for term in terms)] if resume else [])}
    known_jobs = [*jobs, *internships]
    listing_summary = lambda item: {key: item.get(key) for key in ("id", "title", "company_name", "location", "min_cgpa", "match_percentage", "eligibility", "application_url")}
    opportunities = {"eligible": [listing_summary(item) for item in known_jobs if item.get("eligibility") == "eligible"], "not_eligible": [listing_summary(item) for item in known_jobs if item.get("eligibility") == "not_eligible"], "unknown": [listing_summary(item) for item in known_jobs if item.get("eligibility") == "unknown"], "cgpa": data["education"].get("cgpa")}
    if data["education"].get("cgpa") is not None and opportunities["not_eligible"]:
        opportunities["cgpa_guidance"] = "Some real listings state eligibility criteria your profile does not currently meet. Improving CGPA may expand eligibility where a listing specifies a higher minimum."
    else:
        opportunities["cgpa_guidance"] = "Eligibility is based only on requirements present in the available listing data; unstated requirements are marked unknown."
    return {"overall_profile_score": round(100 * sum(profile_fields) / len(profile_fields)), "career_paths": paths[:3], "recommended_projects": project_advice,
        "roadmap": roadmap, "resume_improvements": resume_suggestions, "resume_quality": resume_quality, "opportunity_eligibility": opportunities,
        "profile_completeness": {"completed": sum(profile_fields), "total": len(profile_fields)}}
