# Student Skills and Internship Tracker

An AI and ML-powered career intelligence platform designed for students, educational institutions, and recruiters. The system analyzes student skill profiles and resumes, matches them with live internships and job postings using natural language processing and machine learning, detects skill gaps, and generates personalized career roadmaps with Google Gemini AI.

---

## 🚀 Key Highlights & Architecture

```
                       ┌────────────────────────────────────────────────────────┐
                       │          React 19 + Vite Frontend (Port 5173)         │
                       │   SaaS Dashboard • Charts • AI Resume Analyzer • Auth   │
                       └─────────────────────────┬──────────────────────────────┘
                                                 │ REST API + JWT Bearer
                                                 ▼
                       ┌────────────────────────────────────────────────────────┐
                       │            FastAPI Backend Service (Port 8000)         │
                       │  Auth • Profiles • Resume OCR/Parser • Recommendations  │
                       └─────────────┬───────────────────────────┬──────────────┘
                                     │                           │
                   ┌─────────────────┴─────────────┐   ┌─────────┴─────────────────────┐
                   │  NLP & Machine Learning       │   │  Generative AI (Gemini / LLM) │
                   │  • TF-IDF Vectorizer          │   │  • Resume Entity Extraction   │
                   │  • Sublinear TF & N-Grams     │   │  • Career Path Synthesis      │
                   │  • Cosine Similarity (Cosine) │   │  • Job Rationale Generation   │
                   │  • Hybrid Eligibility Scoring │   │  • Skill Gap & Learning Paths │
                   └───────────────────────────────┘   └───────────────────────────────┘
                                     │
                       ┌─────────────┴─────────────┐
                       │ SQLite / PostgreSQL DB    │
                       │ SQLAlchemy 2.0 + Alembic  │
                       └───────────────────────────┘
```

---

## 🛠️ Features Breakdown

### 1. 📄 AI-Powered Resume Analysis
- **Dual Format Support:** Ingests both **PDF** (via PyMuPDF) and **DOCX** files with automatic text layer extraction.
- **OCR Fallback:** Scanned, image-only PDF pages are automatically read via **Tesseract OCR** (when installed) with RGB scale optimization.
- **Intelligent Information Extraction:** Extracts candidate contact info, degrees, universities, graduation year, CGPA, technical skills, soft skills, projects, work experience, and certifications.
- **Review & Confirm Safety Workflow:** Extracted entities are returned as a review draft; users can edit, add, or prune fields before confirming, preventing accidental profile overwrite.

### 2. 🧠 Machine Learning Job Matching Algorithm
- **TF-IDF (Term Frequency - Inverse Document Frequency):** Builds multi-dimensional vocabulary vectors for student profiles (weighted skills, career goals, projects, coursework) and opportunity postings (titles, requirements, job descriptions).
- **Sublinear TF Scaling & Bi-grams:** Applies $1 + \log(\text{tf})$ dampening and extracts 1-to-2 word n-grams (e.g. `machine learning`, `rest api`, `cloud architecture`) to capture domain concepts.
- **Cosine Similarity:** Measures angular similarity between student vector $\vec{s}$ and listing vector $\vec{j}$:
  $$\text{Cosine Similarity} = \frac{\vec{s} \cdot \vec{j}}{\|\vec{s}\| \|\vec{j}\|}$$
- **Multi-Factor Weighted Hybrid Scoring:**
  - Technical Skill Overlap: 40%
  - Education & Degree Alignment: 15%
  - Experience Level Match: 15%
  - Project Relevance: 15%
  - Career Interest Affinity: 10%
  - Location & Remote Mode Match: 5%
- **Academic Eligibility Verification:** Enforces strict CGPA cutoffs and branch constraints; students below criteria receive clear warnings and non-eligible status.
- **Skill Gap Detection:** Computes market frequencies of missing skills across matched postings and ranks them by priority (High, Medium, Recommended) with direct links to free learning resources.

### 3. ✨ Google Gemini AI Integration
- **Server-Side API Keys:** Gemini API keys (`GEMINI_API_KEY`) stay securely inside backend environment variables, never exposed to client code.
- **Structured Schema Enforced:** Uses Google Gemini `responseMimeType: "application/json"` with strict Pydantic JSON schemas.
- **Career Path Reasoning:** Explains *why* specific roles fit the student's profile based on verified skill evidence.
- **Graceful Fallback:** When no API key is provided, the system falls back to rule-based profile heuristics without failing or crashing.

### 4. 💼 Opportunity Sourcing
- **Verified Company Postings:** In-house internships published directly by registered employer accounts on SkillTrack.
- **Live Market Postings:** Aggregated genuine job listings from the **Adzuna API** (supporting multiple countries with country-specific currency conversion and query caching).
- **Zero Fabrication:** The system never synthesizes fake jobs or employers.

### 5. 🎨 Modern SaaS Frontend
- **Design System:** Clean aesthetic with modern typography (Manrope + Inter), subtle borders, soft shadows, and accessible contrast.
- **Responsive Layout:** Adaptive sidebar navigation with mobile hamburger drawer and scrim overlay.
- **Interactive Visualizations:**
  - Radar chart for skill category proficiencies.
  - Interactive bar charts for application funnels and progress.
  - Line charts for assessment performance trajectories.
  - Circular score rings (green/amber/orange) for instant matching comprehension.
- **Smooth Feedback:** Toast alerts, animated skeleton placeholders during async fetches, and granular form progress spinners.

---

## 🏁 Quick Start & Setup

### Prerequisites
- **Python:** 3.10 or newer (tested with Python 3.10 – 3.14)
- **Node.js:** 20.19+ or 22.12+ (tested with Node.js 22.x)
- **PowerShell** (on Windows) or Bash (on Linux/macOS)

### One-Click Development Start (Windows)

Open PowerShell in this project directory and run:

```powershell
.\start-dev.ps1
```

The script automatically:
1. Creates the Python virtual environment at `backend/.venv`.
2. Installs backend dependencies from `backend/requirements.txt`.
3. Creates `.env` from `.env.example` if missing.
4. Installs frontend dependencies via `npm ci`.
5. Runs database migrations via Alembic.
6. Launches the FastAPI backend at <http://127.0.0.1:8000> and Vite frontend at <http://127.0.0.1:5173>.

---

### Manual Setup Instructions

#### 1. Backend

```bash
cd backend

# Create and activate virtual environment
python -m venv .venv

# Windows:
.\.venv\Scripts\Activate.ps1
# Linux / macOS:
# source .venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Configure environment variables
copy .env.example .env
# Edit .env and optionally add GEMINI_API_KEY and ADZUNA credentials

# Apply migrations
alembic upgrade head

# Seed initial development data (optional)
python seed.py

# Start API server
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

#### 2. Frontend

```bash
cd frontend/my-application

# Install npm dependencies
npm install

# Start Vite development server
npm run dev
```

Visit <http://127.0.0.1:5173> in your browser.

---

## 🔑 Environment Configuration (`backend/.env`)

```ini
# Database & Core
DATABASE_URL=sqlite:///./skilltrack.db
JWT_SECRET_KEY=your-long-random-secret-key-at-least-32-chars
JWT_ACCESS_MINUTES=30
JWT_REFRESH_DAYS=14
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
APP_ENV=development

# Google Gemini API
AI_PROVIDER=gemini
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-2.5-flash

# Optional: Live External Job Search (Adzuna)
ADZUNA_APP_ID=
ADZUNA_APP_KEY=
ADZUNA_COUNTRY=in
```

---

## 👥 Seed / Test Accounts

When you run `python seed.py`, the following demo credentials are created for development:

| Role | Email | Password |
|---|---|---|
| **Student** | `demo.student@example.test` | `DemoStudent!2026` |
| **Company** | `demo.company@example.test` | `DemoCompany!2026` |
| **Administrator** | `admin@skilltrack.local` | `AdminPass!2026` |

---

## 🧪 Testing

The backend includes a comprehensive unit and integration test suite:

```powershell
cd backend
.\.venv\Scripts\pytest.exe -o pythonpath=. -p no:cacheprovider --basetemp=./test_tmp tests
```

To build and verify the frontend:

```powershell
cd frontend/my-application
npm run build
```

---

## 📋 Completed Features & Remaining Limitations

### Completed Features
- [x] Full REST API with FastAPI, SQLAlchemy 2.0, and Alembic migrations.
- [x] Secure JWT authentication with access/refresh token pairs, token revocation table, and rate limiting.
- [x] PDF & DOCX resume upload with PyMuPDF text parsing and Tesseract OCR fallback.
- [x] Gemini AI-driven resume extraction with entity validation (education, skills, projects, experience).
- [x] Multi-tab student profile management (Personal, Resume Analyzer, Experience, Account).
- [x] TF-IDF + Cosine Similarity ML recommendation engine (`app/ml/recommender.py`).
- [x] Skill gap analysis with prioritized learning resources and roadmaps.
- [x] Real-time opportunity matching against company postings and Adzuna external jobs.
- [x] Interactive skill assessments with timed countdown, MCQ options, and topic score breakdown.
- [x] Mock interview simulator with question categories (DSA, JS, Python, ML, System Design, HR) and review points.
- [x] Performance dashboard with Recharts trends (line charts, application bar charts, radar chart).
- [x] Company portal to publish internships, filter applicants, and update candidate statuses.
- [x] Admin dashboard for user and listing management.
- [x] 100% test pass rate across all 19 test suites.
- [x] Zero build errors on Vite production bundling.

### Remaining Limitations & Future Scope
- **Live Gemini API Key:** Requires the user or deployment environment to supply `GEMINI_API_KEY` in `backend/.env`. (System automatically falls back to deterministic rule-based analysis if unset).
- **OCR on Scanned PDFs:** Requires the Tesseract OCR binary to be installed on the host OS (`tesseract` executable in PATH or `TESSERACT_CMD` configured in `.env`). Standard text-based PDFs and DOCX files require no external software.
- **External Jobs Live Search:** Requires an Adzuna developer account (`ADZUNA_APP_ID` / `ADZUNA_APP_KEY`). Verified company postings from the SkillTrack platform work out of the box regardless.
