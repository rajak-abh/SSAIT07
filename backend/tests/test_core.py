import pytest
from io import BytesIO
import pymupdf
import pytesseract
from PIL import Image
from docx import Document
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database.session import Base, get_db
from app.main import app
from app.ml.recommender import load_vectorizer, recommend, train_recommender
from app.resume_parser.parser import parse_resume
from app.resume_parser import parser as resume_parser
from app.core.config import settings
from app.middleware.rate_limit import SensitiveRouteRateLimit
from starlette.requests import Request
from starlette.responses import PlainTextResponse


@pytest.fixture
def client():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    TestingSession = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    Base.metadata.create_all(engine)
    def override_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()
    app.dependency_overrides[get_db] = override_db
    with TestClient(app) as test_client:
        middleware = app.middleware_stack
        while middleware is not None:
            if isinstance(middleware, SensitiveRouteRateLimit):
                middleware.hits.clear()
            middleware = getattr(middleware, "app", None)
        yield test_client
    app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)


def test_recommender_returns_deterministic_skill_explanation():
    internships = [{"id": 1, "title": "Python Intern", "description": "Use Python and SQL for data projects", "skills": ["Python", "SQL", "TensorFlow"], "min_cgpa": 7.0}]
    first = recommend(["Python", "SQL"], "Computer science Python data", 8.0, internships)
    second = recommend(["Python", "SQL"], "Computer science Python data", 8.0, internships)
    assert first == second
    assert first[0]["matching_skills"] == ["Python", "SQL"]
    assert first[0]["missing_skills"] == ["TensorFlow"]
    assert 0 <= first[0]["match_percentage"] <= 100


def test_recommender_handles_empty_catalogue_and_ineligible_student():
    assert recommend([], "", None, []) == []
    result = recommend([], "", 5.0, [{"id": 1, "title": "Role", "description": "", "skills": ["Go"], "min_cgpa": 7.0}])
    assert result[0]["match_percentage"] == 0
    assert result[0]["eligible"] is False


def test_joblib_recommender_can_train_on_small_catalogue(tmp_path):
    model_path = tmp_path / "tfidf.joblib"
    catalogue = [{"id": 1, "title": "Python Data Intern", "description": "Analyze datasets with Python", "skills": ["Python"], "min_cgpa": None}]
    outcome = train_recommender(catalogue, model_path)
    assert outcome["trained"] is True
    assert model_path.is_file()
    matches = recommend(["Python"], "Python data analysis", 8.0, catalogue, load_vectorizer(model_path))
    assert matches[0]["match_percentage"] > 0


def test_resume_rejects_unsupported_file():
    with pytest.raises(ValueError, match="Only PDF and DOCX"):
        parse_resume("resume.txt", b"text")


def test_resume_rejects_invalid_pdf():
    with pytest.raises(ValueError, match="corrupted"):
        parse_resume("resume.pdf", b"not a pdf")


def test_resume_parses_docx_contact_and_skills():
    document = Document()
    document.add_paragraph("Jordan Student")
    document.add_paragraph("jordan@example.edu")
    document.add_paragraph("+1 555 123 4567")
    document.add_paragraph("Skills: Python, React, SQL")
    from io import BytesIO
    buffer = BytesIO()
    document.save(buffer)
    _, parsed = parse_resume("resume.docx", buffer.getvalue())
    assert parsed["name"] == "Jordan Student"
    assert parsed["email"] == "jordan@example.edu"
    assert "Python" in parsed["skills"]


def test_resume_parses_education_and_structured_sections():
    document = Document()
    for line in ["Morgan Lee", "Education:", "University: North Campus University", "College: School of Engineering", "Degree: B.Tech Computer Science", "Branch: Computer Science", "CGPA: 8.4", "Graduation Year: 2027", "Projects:", "Campus Planner", "Experience:", "Software Intern at Acme Labs", "Certifications:", "Cloud Foundations - Acme Academy"]:
        document.add_paragraph(line)
    buffer = BytesIO()
    document.save(buffer)
    _, parsed = parse_resume("resume.docx", buffer.getvalue())
    assert parsed["education_details"]["university"] == "North Campus University"
    assert parsed["education_details"]["cgpa"] == 8.4
    assert parsed["projects"][0]["name"] == "Campus Planner"
    assert parsed["experience"][0]["company"] == "Acme Labs"
    assert parsed["certifications"][0]["issuer"] == "Acme Academy"


def _image_only_pdf():
    image = Image.new("RGB", (80, 40), "white")
    buffer = BytesIO()
    image.save(buffer, format="PNG")
    pdf = pymupdf.open()
    page = pdf.new_page(width=200, height=100)
    page.insert_image(page.rect, stream=buffer.getvalue())
    return pdf.tobytes()


def test_scanned_pdf_uses_ocr_when_tesseract_is_available(monkeypatch):
    monkeypatch.setattr(settings, "tesseract_cmd", None)
    monkeypatch.setattr(resume_parser.shutil, "which", lambda _: "tesseract")
    monkeypatch.setattr(pytesseract, "image_to_string", lambda *_args, **_kwargs: "Taylor Student\ntaylor@example.edu\nPython SQL")
    _, parsed = parse_resume("scanned.pdf", _image_only_pdf())
    assert parsed["email"] == "taylor@example.edu"
    assert "Python" in parsed["skills"]


def test_scanned_pdf_returns_actionable_error_without_tesseract(monkeypatch):
    monkeypatch.setattr(settings, "tesseract_cmd", None)
    monkeypatch.setattr(resume_parser.shutil, "which", lambda _: None)
    with pytest.raises(ValueError, match="Install Tesseract OCR"):
        parse_resume("scanned.pdf", _image_only_pdf())


def test_shared_rate_limit_uses_common_redis_counter():
    class FakeRedis:
        def __init__(self): self.counts = {}
        async def eval(self, _script, _keys, key, _window):
            self.counts[key] = self.counts.get(key, 0) + 1
            return [self.counts[key], 60]

    shared = FakeRedis()
    first = SensitiveRouteRateLimit(lambda *_: None, limit=2, redis_url="redis://test")
    second = SensitiveRouteRateLimit(lambda *_: None, limit=2, redis_url="redis://test")
    first.redis = shared
    second.redis = shared
    scope = {"type": "http", "method": "POST", "path": "/api/auth/login", "headers": [], "query_string": b"", "server": ("test", 80), "client": ("192.0.2.2", 1000), "scheme": "http", "http_version": "1.1"}
    async def call_next(_request): return PlainTextResponse("ok")

    async def exercise():
        assert (await first.dispatch(Request(scope), call_next)).status_code == 200
        assert (await second.dispatch(Request(scope), call_next)).status_code == 200
        blocked = await first.dispatch(Request(scope), call_next)
        assert blocked.status_code == 429
        assert blocked.headers["Retry-After"] == "60"

    import anyio
    anyio.run(exercise)


def test_registration_login_and_role_protected_profile(client):
    registered = client.post("/api/auth/register", json={"email": "learner@example.com", "password": "secure-passphrase-123", "full_name": "Learner"})
    assert registered.status_code == 201
    token = registered.json()["access_token"]
    profile = client.get("/api/students/me", headers={"Authorization": f"Bearer {token}"})
    assert profile.status_code == 200
    assert profile.json()["profile"]["full_name"] == "Learner"
    assert client.post("/api/students/me/projects", json={"name": "Portfolio", "technologies": ["React"]}, headers={"Authorization": f"Bearer {token}"}).status_code == 201
    assert client.post("/api/students/me/certifications", json={"title": "Python Basics"}, headers={"Authorization": f"Bearer {token}"}).status_code == 201
    refreshed = client.get("/api/students/me", headers={"Authorization": f"Bearer {token}"})
    assert refreshed.json()["projects"][0]["technologies"] == ["React"]
    assert refreshed.json()["certifications"][0]["title"] == "Python Basics"
    assert client.post("/api/auth/login", json={"email": "learner@example.com", "password": "wrong-password"}).status_code == 401


def test_swagger_bearer_scheme_works_with_json_login_token(client):
    registered = client.post("/api/auth/register", json={"email": "swagger@example.com", "password": "secure-passphrase-123"})
    assert registered.status_code == 201

    login = client.post("/api/auth/login", json={"email": "swagger@example.com", "password": "secure-passphrase-123"})
    assert login.status_code == 200
    token = login.json()["access_token"]

    schema = client.get("/openapi.json").json()
    assert schema["components"]["securitySchemes"]["HTTPBearer"]["type"] == "http"
    assert schema["components"]["securitySchemes"]["HTTPBearer"]["scheme"] == "bearer"
    assert "OAuth2PasswordBearer" not in schema["components"]["securitySchemes"]
    assert "application/json" in schema["paths"]["/api/auth/login"]["post"]["requestBody"]["content"]
    assert {"HTTPBearer": []} in schema["paths"]["/api/auth/me"]["get"]["security"]

    assert client.get("/api/auth/me").status_code == 401
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["email"] == "swagger@example.com"


def test_student_cannot_create_company_internship(client):
    response = client.post("/api/auth/register", json={"email": "student@example.com", "password": "secure-passphrase-123"})
    token = response.json()["access_token"]
    denied = client.post("/api/internships", json={"title": "Role", "description": "Role text"}, headers={"Authorization": f"Bearer {token}"})
    assert denied.status_code == 403


def test_duplicate_internship_application_is_rejected(client):
    student_response = client.post("/api/auth/register", json={"email": "student@example.com", "password": "secure-passphrase-123"})
    company_response = client.post("/api/auth/register", json={"email": "company@example.com", "password": "secure-passphrase-123", "role": "company", "company_name": "Demo Co"})
    company_token = company_response.json()["access_token"]
    created = client.post("/api/internships", json={"title": "Backend Intern", "description": "Build APIs", "skills": ["Python"]}, headers={"Authorization": f"Bearer {company_token}"})
    assert created.status_code == 201
    student_token = student_response.json()["access_token"]
    payload = {"internship_id": created.json()["id"]}
    assert client.post("/api/applications", json=payload, headers={"Authorization": f"Bearer {student_token}"}).status_code == 201
    assert client.post("/api/applications", json=payload, headers={"Authorization": f"Bearer {student_token}"}).status_code == 409


def test_company_can_update_only_its_own_applications(client):
    student_token = client.post("/api/auth/register", json={"email": "applicant@example.com", "password": "valid-account-password"}).json()["access_token"]
    owner_token = client.post("/api/auth/register", json={"email": "owner@example.com", "password": "valid-account-password", "role": "company", "company_name": "Owner Co"}).json()["access_token"]
    other_token = client.post("/api/auth/register", json={"email": "other@example.com", "password": "valid-account-password", "role": "company", "company_name": "Other Co"}).json()["access_token"]
    job = client.post("/api/internships", json={"title": "API Intern", "description": "Build APIs"}, headers={"Authorization": f"Bearer {owner_token}"}).json()
    application = client.post("/api/applications", json={"internship_id": job["id"]}, headers={"Authorization": f"Bearer {student_token}"}).json()
    path = f"/api/applications/{application['id']}/status"
    assert client.put(path, json={"status": "Shortlisted"}, headers={"Authorization": f"Bearer {owner_token}"}).status_code == 200
    assert client.put(path, json={"status": "Rejected"}, headers={"Authorization": f"Bearer {other_token}"}).status_code == 404


def test_password_reset_and_logout_revoke_refresh_token(client):
    registered = client.post("/api/auth/register", json={"email": "reset@example.com", "password": "initial-password-123"}).json()
    requested = client.post("/api/auth/forgot-password", json={"email": "reset@example.com"}).json()
    assert requested.get("development_reset_token")
    reset = client.post("/api/auth/reset-password", json={"token": requested["development_reset_token"], "password": "replacement-password-123"})
    assert reset.status_code == 200
    assert client.post("/api/auth/login", json={"email": "reset@example.com", "password": "initial-password-123"}).status_code == 401
    login = client.post("/api/auth/login", json={"email": "reset@example.com", "password": "replacement-password-123"}).json()
    access = login["access_token"]
    logout = client.post("/api/auth/logout", json={"refresh_token": login["refresh_token"]}, headers={"Authorization": f"Bearer {access}"})
    assert logout.status_code == 200
    assert client.post("/api/auth/refresh", json={"refresh_token": login["refresh_token"]}).status_code == 401


def test_preferences_and_account_deletion_are_account_scoped(client):
    registered = client.post("/api/auth/register", json={"email": "prefs@example.com", "password": "valid-account-password"}).json()
    auth = {"Authorization": f"Bearer {registered['access_token']}"}
    saved = client.put("/api/students/me/preferences", json={"notifications_enabled": False, "weekly_report": True, "compact_mode": True}, headers=auth)
    assert saved.status_code == 200
    assert client.get("/api/students/me/preferences", headers=auth).json()["compact_mode"] is True
    assert client.request("DELETE", "/api/students/me", json={"password": "wrong-password"}, headers=auth).status_code == 400
    assert client.request("DELETE", "/api/students/me", json={"password": "valid-account-password"}, headers=auth).status_code == 204
    assert client.get("/api/auth/me", headers=auth).status_code == 401


def test_resume_confirmation_saves_all_reviewed_sections_without_overwriting(client, tmp_path, monkeypatch):
    from app.core.config import settings
    monkeypatch.setattr(settings, "upload_dir", str(tmp_path / "uploads"))
    token = client.post("/api/auth/register", json={"email": "resume-review@example.com", "password": "valid-account-password", "full_name": "Original Name"}).json()["access_token"]
    auth = {"Authorization": f"Bearer {token}"}
    client.post("/api/students/me/skills", json={"name": "Python", "proficiency": 90}, headers=auth)
    client.post("/api/students/me/projects", json={"name": "Existing Project"}, headers=auth)
    document = Document()
    document.add_paragraph("Casey Student")
    document.add_paragraph("casey@example.edu")
    buffer = BytesIO(); document.save(buffer)
    uploaded = client.post("/api/resumes/upload", headers=auth, files={"file": ("resume.docx", buffer.getvalue(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")})
    assert uploaded.status_code == 201
    resume_id = uploaded.json()["id"]
    review = client.post(f"/api/resumes/{resume_id}/confirm", headers=auth, json={
        "profile": {"full_name": "Casey Student", "degree": "B.Tech", "cgpa": 8.2},
        "skills": [{"name": "Python", "proficiency": 50}, {"name": "React", "proficiency": 70}],
        "projects": [{"name": "Reviewed Project", "technologies": ["React"]}],
        "certifications": [{"title": "Cloud Basics", "issuer": "Example Org"}],
        "work_experiences": [{"title": "Developer Intern", "company": "Example Co", "description": "Built APIs"}],
    })
    assert review.status_code == 200
    assert review.json()["added"] == {"skills": 1, "projects": 1, "certifications": 1, "work_experiences": 1}
    profile = client.get("/api/students/me", headers=auth).json()
    assert profile["profile"]["full_name"] == "Casey Student"
    assert profile["profile"]["branch"] is None
    assert {item["name"] for item in profile["projects"]} == {"Existing Project", "Reviewed Project"}
    skills = client.get("/api/students/me/skills", headers=auth).json()
    assert next(item for item in skills if item["name"] == "Python")["proficiency"] == 90
    assert client.get("/api/students/me/certifications", headers=auth).json()[0]["title"] == "Cloud Basics"
    assert client.get("/api/students/me/work-experiences", headers=auth).json()[0]["company"] == "Example Co"


def test_ai_recommendations_score_real_company_postings_and_are_student_scoped(client, monkeypatch):
    from app.core.config import settings
    monkeypatch.setattr(settings, "gemini_api_key", None)
    monkeypatch.setattr(settings, "openai_api_key", None)
    monkeypatch.setattr(settings, "adzuna_app_id", None)
    monkeypatch.setattr(settings, "adzuna_app_key", None)
    middleware = app.middleware_stack
    while middleware is not None:
        if isinstance(middleware, SensitiveRouteRateLimit):
            middleware.hits.clear()
        middleware = getattr(middleware, "app", None)

    learner = client.post("/api/auth/register", json={"email": "match-one@example.com", "password": "valid-account-password", "full_name": "Learner One"}).json()
    other = client.post("/api/auth/register", json={"email": "match-two@example.com", "password": "valid-account-password", "full_name": "Learner Two"}).json()
    company = client.post("/api/auth/register", json={"email": "match-company@example.com", "password": "valid-account-password", "role": "company", "company_name": "Verified Source Co"}).json()
    learner_auth = {"Authorization": f"Bearer {learner['access_token']}"}
    other_auth = {"Authorization": f"Bearer {other['access_token']}"}
    company_auth = {"Authorization": f"Bearer {company['access_token']}"}
    client.post("/api/students/me/skills", headers=learner_auth, json={"name": "Python", "proficiency": 90})
    client.put("/api/students/me", headers=learner_auth, json={"degree": "B.Tech", "branch": "Computer Science", "location": "Pune", "preferred_location": "Pune", "preferred_job_roles": "Python Developer"})
    client.put("/api/students/me", headers=other_auth, json={"degree": "B.Com", "branch": "Finance", "location": "Delhi"})
    created = client.post("/api/internships", headers=company_auth, json={
        "title": "Python Developer Intern", "description": "Build Python services and data tools.", "location": "Pune",
        "work_mode": "Remote", "skills": ["Python", "SQL"], "min_cgpa": 7.0,
    })
    assert created.status_code == 201

    first = client.get("/api/jobs/recommendations", headers=learner_auth)
    assert first.status_code == 200
    listing = next(item for item in first.json()["internships"] if item["id"] == created.json()["id"])
    assert listing["matching_skills"] == ["Python"]
    assert listing["missing_skills"] == ["SQL"]
    assert listing["match_percentage"] == 58
    assert listing["job_source"] == "SkillTrack company posting"
    assert first.json()["ai_configured"] is False
    assert first.json()["analysis"]["source"] == "profile rules"
    assert first.json()["source_warning"]

    second = client.get("/api/jobs/recommendations", headers=other_auth)
    assert second.status_code == 200
    other_listing = next(item for item in second.json()["internships"] if item["id"] == created.json()["id"])
    assert other_listing["matching_skills"] == []
    assert "Python" not in other_listing["matching_skills"]
    assert "student_id" not in second.json()
    assert client.get("/api/ai/skill-gap", headers=learner_auth).status_code == 200
    assert client.get("/api/jobs/recommendations").status_code == 401


def test_ai_resume_analysis_is_review_only_and_ownership_scoped(client, monkeypatch):
    from app.routes import ai_recommendations
    from docx import Document
    from io import BytesIO

    def extracted(_text):
        return {"name": "Taylor Student", "email": "taylor@example.edu", "phone": "", "education": [],
                "education_details": {"university": "", "college": "", "degree": "", "branch": "", "cgpa": "", "graduation_year": ""},
                "skills": ["Python"], "soft_skills": ["Communication"], "projects": [], "experience": [], "certifications": [], "source": "gemini"}

    monkeypatch.setattr(ai_recommendations, "analyze_resume_text", extracted)
    middleware = app.middleware_stack
    while middleware is not None:
        if isinstance(middleware, SensitiveRouteRateLimit):
            middleware.hits.clear()
        middleware = getattr(middleware, "app", None)
    first = client.post("/api/auth/register", json={"email": "resume-owner@example.com", "password": "valid-account-password"}).json()
    second = client.post("/api/auth/register", json={"email": "resume-not-owner@example.com", "password": "valid-account-password"}).json()
    first_auth = {"Authorization": f"Bearer {first['access_token']}"}
    document = Document()
    document.add_paragraph("Taylor Student")
    document.add_paragraph("taylor@example.edu")
    document.add_paragraph("Python Communication")
    buffer = BytesIO(); document.save(buffer)
    uploaded = client.post("/api/resumes/upload", headers=first_auth, files={"file": ("resume.docx", buffer.getvalue(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")})
    assert uploaded.status_code == 201
    resume_id = uploaded.json()["id"]
    analyzed = client.post("/api/ai/analyze-resume", headers=first_auth, json={"resume_id": resume_id})
    assert analyzed.status_code == 200
    assert analyzed.json()["parsed"]["skills"] == ["Python"]
    assert analyzed.json()["parsed"]["soft_skills"] == ["Communication"]
    assert client.get("/api/students/me", headers=first_auth).json()["skills"] == []
    assert client.post("/api/ai/analyze-resume", headers={"Authorization": f"Bearer {second['access_token']}"}, json={"resume_id": resume_id}).status_code == 404


def test_career_mentor_personalizes_projects_roadmap_and_invalidates_changed_cgpa(client, monkeypatch):
    from app.core.config import settings
    monkeypatch.setattr(settings, "gemini_api_key", None)
    monkeypatch.setattr(settings, "openai_api_key", None)
    monkeypatch.setattr(settings, "adzuna_app_id", None)
    monkeypatch.setattr(settings, "adzuna_app_key", None)
    middleware = app.middleware_stack
    while middleware is not None:
        if isinstance(middleware, SensitiveRouteRateLimit):
            middleware.hits.clear()
        middleware = getattr(middleware, "app", None)

    learner = client.post("/api/auth/register", json={"email": "mentor@example.com", "password": "valid-account-password", "full_name": "Profile Specific Student"}).json()
    company = client.post("/api/auth/register", json={"email": "mentor-company@example.com", "password": "valid-account-password", "role": "company", "company_name": "Actual Posting Co"}).json()
    auth = {"Authorization": f"Bearer {learner['access_token']}"}
    company_auth = {"Authorization": f"Bearer {company['access_token']}"}
    client.put("/api/students/me", headers=auth, json={"degree": "B.Tech", "branch": "Computer Science", "cgpa": 6.5, "career_interests": "web applications", "preferred_job_roles": "Full Stack Developer"})
    client.post("/api/students/me/skills", headers=auth, json={"name": "React", "proficiency": 75})
    client.post("/api/students/me/skills", headers=auth, json={"name": "JavaScript", "proficiency": 80})
    client.post("/api/students/me/projects", headers=auth, json={"name": "Full Stack Campus Portal", "description": "A student portal", "technologies": ["React", "JavaScript"]})
    listing = client.post("/api/internships", headers=company_auth, json={"title": "Full Stack Intern", "description": "Build web applications", "min_cgpa": 7.0, "skills": ["React"]}).json()

    first = client.get("/api/jobs/recommendations", headers=auth).json()
    mentor = first["career_mentor"]
    assert mentor["overall_profile_score"] > 0
    assert mentor["career_paths"][0]["role"] == "Full Stack Developer"
    assert mentor["career_paths"][0]["match_percentage"] > 0
    assert "React" in mentor["career_paths"][0]["existing_relevant_skills"]
    assert any(gap["skill"] == "Node.js" and gap["priority"] == "High" and gap["current_level"] == 0 for gap in mentor["career_paths"][0]["missing_skills"])
    assert mentor["recommended_projects"][0]["action"] == "improve"
    assert all("Full Stack" not in item["project"] for item in mentor["recommended_projects"] if item["action"] == "build")
    assert mentor["roadmap"][0]["tasks"][0]["topic"] in {item["skill"] for item in mentor["career_paths"][0]["missing_skills"]}
    assert mentor["opportunity_eligibility"]["not_eligible"][0]["id"] == listing["id"]

    client.put("/api/students/me", headers=auth, json={"cgpa": 7.5})
    updated = client.get("/api/jobs/recommendations", headers=auth).json()
    eligible = next(item for item in updated["internships"] if item["id"] == listing["id"])
    assert eligible["eligibility"] == "eligible"
    assert updated["career_mentor"]["opportunity_eligibility"]["eligible"]


def test_gemini_provider_uses_official_python_sdk_for_structured_json(monkeypatch):
    import sys
    from types import ModuleType, SimpleNamespace
    from app.services.ai_provider import generate_json

    monkeypatch.setattr(settings, "ai_provider", "gemini")
    monkeypatch.setattr(settings, "gemini_api_key", "server-side-test-key")
    monkeypatch.setattr(settings, "gemini_model", "gemini-test-model")
    captured = {}
    class Client:
        def __init__(self, **kwargs): captured["client"] = kwargs; self.models = self
        def __enter__(self): return self
        def __exit__(self, *_args): return False
        def generate_content(self, **kwargs):
            captured["request"] = kwargs
            return SimpleNamespace(text='{"career_paths": []}')
    sdk = ModuleType("google.genai"); sdk.Client = Client
    sdk_types = ModuleType("google.genai.types")
    sdk_types.HttpOptions = lambda **kwargs: kwargs
    sdk_types.HttpRetryOptions = lambda **kwargs: kwargs
    sdk_types.GenerateContentConfig = lambda **kwargs: kwargs
    sdk_errors = ModuleType("google.genai.errors")
    class APIError(Exception): pass
    sdk_errors.APIError = APIError
    sdk.types, sdk.errors = sdk_types, sdk_errors
    monkeypatch.setitem(sys.modules, "google.genai", sdk)
    monkeypatch.setitem(sys.modules, "google.genai.types", sdk_types)
    monkeypatch.setitem(sys.modules, "google.genai.errors", sdk_errors)
    import google
    monkeypatch.setattr(google, "genai", sdk, raising=False)

    payload, provider = generate_json("Analyze this student", {"type": "object", "properties": {}, "required": []})
    assert payload == {"career_paths": []}
    assert provider == "gemini"
    assert captured["client"]["api_key"] == "server-side-test-key"
    assert captured["request"]["model"] == "gemini-test-model"
    assert captured["request"]["config"]["response_mime_type"] == "application/json"


def test_gemini_provider_retries_temporary_errors_with_exponential_backoff(monkeypatch):
    import sys
    from types import ModuleType, SimpleNamespace
    from app.services import ai_provider

    monkeypatch.setattr(settings, "ai_provider", "gemini")
    monkeypatch.setattr(settings, "gemini_api_key", "server-side-test-key")
    monkeypatch.setattr(settings, "gemini_model", "gemini-test-model")
    sleeps = []
    monkeypatch.setattr(ai_provider.time, "sleep", sleeps.append)
    calls = []
    temporary_errors = [503, 429, 503]

    class APIError(Exception):
        def __init__(self, code):
            super().__init__(f"upstream status {code}")
            self.code = code
            self.status = "TEMPORARY"

    def generate_content(**_kwargs):
        calls.append(1)
        if len(calls) <= len(temporary_errors):
            raise APIError(temporary_errors[len(calls) - 1])
        return SimpleNamespace(text='{"status":"ok"}')

    class Client:
        def __init__(self, **_kwargs): self.models = SimpleNamespace(generate_content=generate_content)
        def __enter__(self): return self
        def __exit__(self, *_args): return False

    sdk = ModuleType("google.genai"); sdk.Client = Client
    sdk_types = ModuleType("google.genai.types")
    sdk_types.HttpOptions = lambda **kwargs: kwargs
    sdk_types.HttpRetryOptions = lambda **kwargs: kwargs
    sdk_types.GenerateContentConfig = lambda **kwargs: kwargs
    sdk_errors = ModuleType("google.genai.errors"); sdk_errors.APIError = APIError
    sdk.types, sdk.errors = sdk_types, sdk_errors
    monkeypatch.setitem(sys.modules, "google.genai", sdk)
    monkeypatch.setitem(sys.modules, "google.genai.types", sdk_types)
    monkeypatch.setitem(sys.modules, "google.genai.errors", sdk_errors)
    import google
    monkeypatch.setattr(google, "genai", sdk, raising=False)

    payload, provider = ai_provider.generate_json("Analyze this student", {"type": "object", "properties": {}, "required": []})
    assert payload == {"status": "ok"}
    assert provider == "gemini"
    assert len(calls) == 4
    assert sleeps == [0.5, 1.0, 2.0]


def test_analyze_profile_rejects_duplicate_inflight_student_request(monkeypatch):
    from fastapi import HTTPException
    from types import SimpleNamespace
    from app.routes import ai_recommendations

    student_id = 987654321
    monkeypatch.setattr(ai_recommendations, "get_profile", lambda _db, _user: SimpleNamespace(id=student_id))
    with ai_recommendations._analysis_guard:
        ai_recommendations._analysis_inflight.add(student_id)
    try:
        with pytest.raises(HTTPException) as error:
            ai_recommendations.analyze_profile(object(), object())
        assert error.value.status_code == 409
    finally:
        with ai_recommendations._analysis_guard:
            ai_recommendations._analysis_inflight.discard(student_id)


def test_register_rejects_case_insensitive_duplicate_and_blank_company_name(client):
    first = client.post("/api/auth/register", json={
        "email": "CaseTest@Example.com",
        "password": "StrongPassword123",
        "role": "student",
        "full_name": "Case Test",
    })
    assert first.status_code == 201

    duplicate = client.post("/api/auth/register", json={
        "email": "casetest@example.com",
        "password": "StrongPassword123",
        "role": "student",
        "full_name": "Case Test",
    })
    assert duplicate.status_code == 409

    blank_company = client.post("/api/auth/register", json={
        "email": "company@example.com",
        "password": "StrongPassword123",
        "role": "company",
        "company_name": "   ",
    })
    assert blank_company.status_code == 422
