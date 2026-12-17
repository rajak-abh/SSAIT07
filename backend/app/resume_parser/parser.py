import io
import os
import re
import shutil
import tempfile
from pathlib import Path

import pymupdf
import pytesseract
from docx import Document
from PIL import Image

from app.core.config import settings
from app.resume_parser.ocr_engine import is_tesseract_available, ocr_image_bytes, run_windows_ocr


def extract_pdf_text(content: bytes, max_pages: int = 30) -> str:
    try:
        document = pymupdf.open(stream=content, filetype="pdf")
    except Exception as exc:
        raise ValueError("The PDF is corrupted or could not be read") from exc
    if document.page_count > max_pages:
        raise ValueError(f"The PDF exceeds the {max_pages}-page resume limit")
    if settings.tesseract_cmd:
        pytesseract.pytesseract.tesseract_cmd = settings.tesseract_cmd

    has_tesseract = bool((settings.tesseract_cmd and os.path.isfile(settings.tesseract_cmd)) or shutil.which("tesseract"))
    extracted_pages = []

    for page in document:
        # 1. Primary text extraction
        text = page.get_text().strip()
        if not text:
            # Try block-level text extraction
            try:
                blocks = page.get_text("blocks")
                text = "\n".join(b[4].strip() for b in blocks if len(b) > 4 and b[4].strip())
            except Exception:
                pass
        if not text:
            # Try word-level text extraction
            try:
                words = page.get_text("words")
                text = " ".join(w[4].strip() for w in words if len(w) > 4 and w[4].strip())
            except Exception:
                pass

        if text:
            extracted_pages.append(text)
            continue

        # Page has no text layer. If OCR is enabled, extract images and perform OCR:
        if settings.ocr_enabled:
            ocr_text = ""
            # A. Try Tesseract first if available
            if has_tesseract:
                try:
                    rect = page.rect
                    scale = min(180 / 72, 3000 / max(rect.width, rect.height))
                    pixmap = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), colorspace=pymupdf.csRGB, alpha=False)
                    image = Image.frombytes("RGB", (pixmap.width, pixmap.height), pixmap.samples)
                    ocr_text = pytesseract.image_to_string(image, lang=settings.ocr_language or "eng").strip()
                except Exception:
                    pass

            # B. If Tesseract didn't produce text, try Windows Native OCR (Windows.Media.Ocr)
            if not ocr_text:
                try:
                    pixmap = page.get_pixmap(dpi=150)
                    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
                        pixmap.save(tmp.name)
                        tmp_path = tmp.name
                    try:
                        win_texts = run_windows_ocr([tmp_path])
                        if win_texts and win_texts[0].strip():
                            ocr_text = win_texts[0].strip()
                    finally:
                        try:
                            if os.path.exists(tmp_path):
                                os.remove(tmp_path)
                        except OSError:
                            pass
                except Exception:
                    pass

            # C. If still empty, check for embedded images on the page
            if not ocr_text:
                try:
                    for img_info in page.get_images():
                        xref = img_info[0]
                        base_image = document.extract_image(xref)
                        img_bytes = base_image.get("image")
                        if img_bytes:
                            embedded_text = ocr_image_bytes(img_bytes, base_image.get("ext", "png"))
                            if embedded_text:
                                ocr_text = embedded_text
                                break
                except Exception:
                    pass

            if ocr_text:
                extracted_pages.append(ocr_text)

    # If some pages had text, return without error
    result = "\n".join(extracted_pages).strip()
    if result:
        return result

    # If NO text was extracted, try Gemini Multimodal AI OCR if configured
    if settings.gemini_api_key:
        try:
            from app.services.ai_provider import gemini_ocr_pdf
            ai_text = gemini_ocr_pdf(content)
            if ai_text.strip():
                return ai_text.strip()
        except Exception:
            pass

    if not settings.ocr_enabled:
        raise ValueError("This scanned PDF needs OCR, which is disabled on this server")

    if not has_tesseract:
        raise ValueError("This scanned PDF needs OCR. Install Tesseract OCR, configure GEMINI_API_KEY for AI OCR, or enter details in Personal & Academics.")

    raise ValueError("No readable text was found in this PDF, even after OCR")


def parse_resume(filename: str, content: bytes) -> tuple[str, dict]:
    suffix = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if suffix == "pdf":
        text = extract_pdf_text(content)
    elif suffix == "docx":
        try:
            doc = Document(io.BytesIO(content))
            text = "\n".join(paragraph.text for paragraph in doc.paragraphs).strip()
        except Exception as exc:
            raise ValueError("The DOCX file is corrupted or could not be read") from exc
        if not text:
            raise ValueError("The document contains no readable text")
    elif suffix in {"png", "jpg", "jpeg", "webp"}:
        text = ocr_image_bytes(content, suffix)
        if not text and settings.gemini_api_key:
            try:
                from app.services.ai_provider import gemini_ocr_pdf
                text = gemini_ocr_pdf(content)
            except Exception:
                pass
        if not text:
            raise ValueError("No readable text could be extracted from this image. Please ensure the image is clear or enter details in Personal & Academics.")
    else:
        raise ValueError("Only PDF and DOCX resumes are supported (or PNG/JPG image resumes)")

    email = re.search(r"[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}", text)
    phone = re.search(r"(?:\+?\d[\d\s().-]{7,}\d)", text)
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    skills_dictionary = [
        "Python", "Java", "JavaScript", "TypeScript", "C++", "C#", "React", "SQL",
        "PostgreSQL", "MySQL", "MongoDB", "Machine Learning", "Deep Learning",
        "TensorFlow", "PyTorch", "FastAPI", "Django", "Flask", "Node.js", "Express",
        "AWS", "Azure", "GCP", "Docker", "Kubernetes", "Git", "HTML", "CSS", "Tailwind"
    ]
    found = [skill for skill in skills_dictionary if re.search(rf"(?<!\w){re.escape(skill)}(?!\w)", text, re.I)]

    def section(*names):
        pattern = re.compile(rf"(?:{'|'.join(names)})\s*:?\s*(.*?)(?=\n[A-Z][A-Za-z /&-]{{2,30}}\s*:?[\n]|\Z)", re.I | re.S)
        match = pattern.search(text)
        return [line.strip(" •-\t") for line in match.group(1).splitlines() if line.strip()] if match else []

    name = next((line for line in lines[:8] if not re.search(r"@|https?://|\+?\d[\d -]{7,}|education|skills|experience|phone|email", line, re.I) and len(line.split()) in (2, 3, 4)), None)
    education_lines = section("education", "academics", "qualification")

    def labeled(*labels):
        match = re.search(rf"(?:{'|'.join(labels)})\s*[:=-]\s*([^\n]+)", text, re.I)
        return match.group(1).strip() if match else ""

    degree_match = re.search(r"\b(B\.?\s?Tech|M\.?\s?Tech|BCA|MCA|BSc|MSc|Bachelor(?:'s)?|Master(?:'s)?|Ph\.?D\.?)\b[^\n]*", text, re.I)
    cgpa_match = re.search(r"\b(?:CGPA|GPA)\s*[:=-]?\s*(\d{1,2}(?:\.\d+)?)", text, re.I)
    cgpa_val = float(cgpa_match.group(1)) if cgpa_match else None
    if cgpa_val and cgpa_val > 10.0:
        if cgpa_val <= 100.0:
            cgpa_val = round(cgpa_val / 10.0, 2)
        else:
            cgpa_val = None
    year_match = re.search(r"\b(?:graduat(?:ion|e)|class of|expected)\D{0,20}(20\d{2})\b", text, re.I)
    project_entries = [{"name": line[:200], "description": "", "technologies": []} for line in section("projects", "personal projects")]
    certification_entries = []
    for line in section("certifications", "certificates"):
        parts = re.split(r"\s+(?:at|[-–—|])\s+", line, maxsplit=1)
        certification_entries.append({"title": parts[0][:200], "issuer": parts[1][:160] if len(parts) > 1 else "", "issue_date": None, "credential_url": None})
    experience_entries = []
    for line in section("experience", "work experience", "internships"):
        parts = re.split(r"\s+(?:at|@|[-–—|])\s+", line, maxsplit=1)
        experience_entries.append({"title": parts[0][:160], "company": parts[1][:200] if len(parts) > 1 else "", "description": line, "start_date": None, "end_date": None})

    parsed = {
        "name": name,
        "email": email.group(0) if email else None,
        "phone": phone.group(0).strip() if phone else None,
        "education": education_lines,
        "education_details": {
            "university": labeled("university"),
            "college": labeled("college", "institution"),
            "degree": degree_match.group(0).strip() if degree_match else "",
            "branch": labeled("branch", "major", "specialization"),
            "cgpa": cgpa_val,
            "graduation_year": int(year_match.group(1)) if year_match else None
        },
        "skills": found,
        "projects": project_entries,
        "experience": experience_entries,
        "certifications": certification_entries
    }
    return text, parsed
