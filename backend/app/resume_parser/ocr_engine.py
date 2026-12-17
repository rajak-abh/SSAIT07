import logging
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import List, Optional

from PIL import Image
import pytesseract

from app.core.config import settings

logger = logging.getLogger(__name__)

SCRIPT_DIR = Path(__file__).resolve().parent
WIN_OCR_SCRIPT = SCRIPT_DIR / "win_ocr.ps1"


def is_tesseract_available() -> bool:
    if settings.tesseract_cmd and os.path.isfile(settings.tesseract_cmd):
        pytesseract.pytesseract.tesseract_cmd = settings.tesseract_cmd
        return True
    if shutil.which("tesseract"):
        return True
    return False


def run_windows_ocr(image_paths: List[str]) -> List[str]:
    """
    Run Windows 10/11 native OCR via Windows.Media.Ocr.OcrEngine.
    Works natively on Windows without requiring Tesseract or any external install.
    """
    if not image_paths or not WIN_OCR_SCRIPT.is_file():
        return []

    try:
        cmd = [
            "powershell",
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            str(WIN_OCR_SCRIPT),
            "-ImagePaths",
            *image_paths
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", timeout=45)
        if proc.returncode != 0:
            logger.warning("Windows OCR PowerShell exited with code %s: %s", proc.returncode, proc.stderr)

        output = proc.stdout
        pages = []
        current = []
        recording = False
        for line in output.splitlines():
            if line.strip() == "---PAGE_START---":
                recording = True
                current = []
            elif line.strip() == "---PAGE_END---":
                recording = False
                pages.append("\n".join(current).strip())
                current = []
            elif recording:
                current.append(line)

        # If markers weren't used or single output
        if not pages and output.strip():
            pages = [output.strip()]

        return pages
    except Exception as exc:
        logger.warning("Windows native OCR encountered an issue: %s", exc)
        return []


def ocr_single_image(image_path: str) -> str:
    """
    Attempt OCR on a single image file using available engines:
    1. Tesseract (if installed)
    2. Windows Native OCR (Windows.Media.Ocr)
    3. Gemini Vision (if API key present)
    """
    text = ""

    # 1. Try Tesseract
    if is_tesseract_available():
        try:
            with Image.open(image_path) as img:
                text = pytesseract.image_to_string(img, lang=settings.ocr_language or "eng").strip()
                if text:
                    return text
        except Exception as exc:
            logger.debug("Tesseract OCR skipped: %s", exc)

    # 2. Try Windows Native OCR
    win_results = run_windows_ocr([image_path])
    if win_results and win_results[0].strip():
        return win_results[0].strip()

    # 3. Try Gemini Multimodal if configured
    if settings.gemini_api_key:
        try:
            from app.services.ai_provider import gemini_ocr_pdf
            with open(image_path, "rb") as f:
                content = f.read()
            ai_text = gemini_ocr_pdf(content)
            if ai_text.strip():
                return ai_text.strip()
        except Exception as exc:
            logger.debug("Gemini OCR fallback skipped: %s", exc)

    return text


def ocr_image_bytes(image_bytes: bytes, file_ext: str = "png") -> str:
    """Run OCR directly on raw image bytes."""
    with tempfile.NamedTemporaryFile(suffix=f".{file_ext}", delete=False) as tmp:
        tmp.write(image_bytes)
        tmp_path = tmp.name

    try:
        return ocr_single_image(tmp_path)
    finally:
        try:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)
        except OSError:
            pass
