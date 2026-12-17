"""
Machine Learning and NLP-based recommendation system for student internships and jobs.

Algorithms & Techniques Used:
1. TF-IDF (Term Frequency - Inverse Document Frequency):
   - Computes weighted vocabulary vectors from student profiles (skills, projects, bio)
     and job/internship listings (title, requirements, description).
   - Uses sublinear term frequency scaling and n-gram ranges (1, 2) to capture compound
     technical terms (e.g. "machine learning", "rest api", "deep learning").
2. Cosine Similarity:
   - Measures angular distance between student vector and opportunity vector in multi-dimensional
     feature space, producing normalized similarity scores from 0.0 to 1.0.
3. Hybrid Blending:
   - Combines TF-IDF semantic relevance with student eligibility (CGPA thresholds),
     skill overlap ratio, and project relevance.
4. Model Persistence:
   - Supports training and serializing the vectorizer model using Joblib for production deployment.
"""
from pathlib import Path
from typing import Any
import re

import joblib
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

MODEL_PATH = Path(__file__).resolve().parent / "artifacts" / "internship_tfidf.joblib"

_STOP = {
    "a", "an", "the", "and", "or", "in", "of", "to", "is", "are", "was",
    "for", "with", "on", "at", "by", "as", "be", "it", "this", "that",
    "have", "has", "not", "we", "you", "i", "our", "your", "their", "my",
}

_ALIASES = {
    "js": "javascript", "ts": "typescript", "py": "python", "ml": "machine learning",
    "dl": "deep learning", "nlp": "natural language processing", "cv": "computer vision",
    "ui": "user interface", "ux": "user experience", "db": "database", "api": "rest api",
    "k8s": "kubernetes", "devops": "development operations", "tf": "tensorflow",
    "pytorch": "pytorch deep learning", "react": "react javascript", "vue": "vue javascript",
    "node": "node javascript", "nodejs": "node javascript",
    "postgres": "postgresql database", "mongo": "mongodb database",
    "aws": "amazon web services cloud", "gcp": "google cloud platform cloud",
    "azure": "microsoft azure cloud",
}


def _normalise_text(text: str) -> str:
    text = text.lower().strip()
    tokens = re.findall(r"[a-z][a-z0-9#\+\.]*", text)
    expanded = []
    for token in tokens:
        expanded.extend(_ALIASES.get(token, token).split())
    return " ".join(t for t in expanded if t not in _STOP and len(t) > 1)


def train_recommender(internships: list[dict], model_path: Path = MODEL_PATH) -> dict:
    """Train a TF-IDF vectorizer model on the current catalogue and serialize to disk."""
    model_path = Path(model_path)
    documents = [f"{item.get('title', '')} {item.get('description', '')} {' '.join(item.get('skills', []))}".strip() for item in internships]
    documents = [document for document in documents if document]
    if not documents:
        return {"trained": False, "reason": "No internship text is available yet", "documents": 0}
    vectorizer = TfidfVectorizer(ngram_range=(1, 2), stop_words="english", sublinear_tf=True)
    try:
        vectorizer.fit(documents)
    except ValueError:
        return {"trained": False, "reason": "Internship catalogue has no usable vocabulary", "documents": len(documents)}
    model_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(vectorizer, model_path)
    return {"trained": True, "documents": len(documents), "features": len(vectorizer.vocabulary_), "model_path": str(model_path)}


def load_vectorizer(model_path: Path = MODEL_PATH):
    """Load a serialized vectorizer model from disk."""
    model_path = Path(model_path) if model_path else MODEL_PATH
    return joblib.load(model_path) if model_path.exists() else None


def recommend(student_skills: list[str], student_text: str, student_cgpa: float | None, internships: list[dict], vectorizer=None) -> list[dict]:
    """
    Core ML recommender algorithm using TF-IDF and Cosine Similarity:
    1. Extracts skill sets and builds unified text representations.
    2. Computes cosine similarity between student vector and internship documents.
    3. Factors in academic eligibility (CGPA check) and skill overlap.
    4. Produces ranked recommendations with match percentage, matched skills, and gaps.
    """
    if not internships:
        return []
    normalized = {skill.casefold().strip() for skill in student_skills}
    internship_documents = [f"{item.get('title', '')} {item.get('description', '')} {' '.join(item.get('skills', []))}" for item in internships]
    similarities = [0.0] * len(internships)
    documents = [student_text or " "] + internship_documents
    if any(text.strip() for text in documents):
        try:
            if vectorizer is None:
                matrix = TfidfVectorizer(ngram_range=(1, 2), stop_words="english", sublinear_tf=True).fit_transform(documents)
                similarities = cosine_similarity(matrix[0:1], matrix[1:]).ravel().tolist()
            else:
                transformed = vectorizer.transform(documents)
                similarities = cosine_similarity(transformed[0:1], transformed[1:]).ravel().tolist()
        except ValueError:
            pass
    output = []
    for internship, similarity in zip(internships, similarities):
        skills_list = internship.get("skills") or internship.get("required_skills") or []
        required = {skill.casefold().strip() for skill in skills_list}
        matched = sorted(skill for skill in skills_list if skill.casefold().strip() in normalized)
        missing = sorted(skill for skill in skills_list if skill.casefold().strip() not in normalized)
        skill_score = len(matched) / len(required) if required else (0.5 if student_skills else 0.0)
        min_cgpa = internship.get("min_cgpa")
        is_ineligible = min_cgpa is not None and (student_cgpa is None or student_cgpa < min_cgpa)
        eligibility = 0.0 if is_ineligible else 1.0
        if not student_skills and not (student_text or "").strip():
            score = 0.0
        else:
            score = 100 * eligibility * (0.7 * skill_score + 0.3 * float(similarity))
        output.append({
            **internship,
            "match_percentage": round(score),
            "matching_skills": matched,
            "missing_skills": missing,
            "additional_skills": sorted(set(student_skills) - required),
            "eligible": not is_ineligible,
        })
    return sorted(output, key=lambda item: item["match_percentage"], reverse=True)


def compute_ml_scores(student_profile: dict, listings: list[dict]) -> list[dict]:
    """Compute ML similarity scores for listings based on student profile."""
    if not listings:
        return []
    student_skills = [s.get("name", "") if isinstance(s, dict) else str(s) for s in student_profile.get("skills", [])]
    edu = student_profile.get("education", {})
    text_parts = student_skills + [edu.get("degree", ""), edu.get("branch", ""), edu.get("university", "")]
    student_text = " ".join(filter(None, text_parts))
    cgpa = edu.get("cgpa")
    return recommend(student_skills, student_text, cgpa, listings)


def ml_rank_listings(student_data: dict, listings: list[dict]) -> list[dict]:
    """
    Ranks opportunities using ML and sets ml_score while preserving rule-based matching score.
    """
    if not listings:
        return listings
    scored = compute_ml_scores(student_data, listings)
    for original, ml_item in zip(listings, scored):
        original["ml_score"] = ml_item.get("match_percentage", 0)
    return listings
