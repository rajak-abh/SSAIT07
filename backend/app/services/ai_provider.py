import json
import logging
import re
import time
from typing import Any

import httpx

from app.core.config import settings


logger = logging.getLogger(__name__)
GEMINI_MAX_RETRIES = 3
GEMINI_RETRY_BASE_SECONDS = 0.5


class AIProviderError(RuntimeError):
    def __init__(self, message: str, status_code: int = 503):
        super().__init__(message)
        self.status_code = status_code


def _safe_provider_detail(value: Any) -> str:
    """Keep useful upstream details in logs without allowing credentials through."""
    detail = str(value or "").replace("\r", " ").replace("\n", " ")[:1200]
    detail = re.sub(r"(?i)(x-goog-api-key|api[_-]?key|authorization|bearer|access[_-]?token|password|secret)(\s*[:=]\s*|\s+)[^\s,;]+", r"\1\2[REDACTED]", detail)
    if settings.gemini_api_key:
        detail = detail.replace(settings.gemini_api_key, "[REDACTED]")
    if settings.openai_api_key:
        detail = detail.replace(settings.openai_api_key, "[REDACTED]")
    return detail


def _log_gemini_failure(exc: Exception) -> None:
    code = getattr(exc, "code", None)
    status = getattr(exc, "status", None)
    details = getattr(exc, "message", None) or str(exc)
    logger.error("Gemini request failed (exception=%s, http_status=%s, status=%s): %s",
                 type(exc).__name__, code, status, _safe_provider_detail(details))


def _strict_openai_schema(schema: dict) -> dict:
    """OpenAI strict JSON-schema mode requires all object fields and forbids extras."""
    result = dict(schema)
    if result.get("type") == "object":
        properties = {key: _strict_openai_schema(value) if isinstance(value, dict) else value for key, value in result.get("properties", {}).items()}
        result["properties"] = properties
        result["required"] = list(properties)
        result["additionalProperties"] = False
    if result.get("type") == "array" and isinstance(result.get("items"), dict):
        result["items"] = _strict_openai_schema(result["items"])
    return result


def ai_provider_status() -> dict[str, Any]:
    provider = settings.ai_provider.strip().lower()
    key = settings.gemini_api_key if provider == "gemini" else settings.openai_api_key if provider == "openai" else None
    return {"provider": provider, "configured": bool(key), "model": settings.gemini_model if provider == "gemini" else settings.openai_model}


def generate_json(prompt: str, schema: dict, *, max_output_tokens: int = 1800) -> tuple[dict, str]:
    """Call the selected provider using structured JSON output. Provider keys stay server-side."""
    provider = settings.ai_provider.strip().lower()
    timeout = httpx.Timeout(45.0, connect=8.0)
    try:
        with httpx.Client(timeout=timeout) as client:
            if provider == "gemini":
                if not settings.gemini_api_key:
                    raise AIProviderError("Gemini is not configured. Set GEMINI_API_KEY in the backend environment.", 503)
                try:
                    from google import genai
                    from google.genai import errors, types
                except ImportError as exc:
                    raise AIProviderError("Install the google-genai package to use Gemini.", 503) from exc
                try:
                    http_options = types.HttpOptions(
                        timeout=45000,
                        retry_options=types.HttpRetryOptions(attempts=1),
                    )
                    with genai.Client(api_key=settings.gemini_api_key, http_options=http_options) as sdk_client:
                        for retry_number in range(GEMINI_MAX_RETRIES + 1):
                            try:
                                result = sdk_client.models.generate_content(
                                    model=settings.gemini_model,
                                    contents=prompt,
                                    config=types.GenerateContentConfig(
                                        response_mime_type="application/json", response_json_schema=schema,
                                        max_output_tokens=max_output_tokens, temperature=0.1,
                                    ),
                                )
                                break
                            except errors.APIError as exc:
                                _log_gemini_failure(exc)
                                code = getattr(exc, "code", None)
                                if code in (429, 503) and retry_number < GEMINI_MAX_RETRIES:
                                    delay = GEMINI_RETRY_BASE_SECONDS * (2 ** retry_number)
                                    logger.warning("Retrying temporary Gemini failure (http_status=%s, retry=%s/%s, delay_seconds=%s)",
                                                   code, retry_number + 1, GEMINI_MAX_RETRIES, delay)
                                    time.sleep(delay)
                                    continue
                                if code == 429:
                                    raise AIProviderError("Gemini is rate limited. Please wait briefly and retry your analysis.", 429) from exc
                                if code in (401, 403):
                                    raise AIProviderError("Gemini authentication failed. Check the backend API key and its permissions.", 502) from exc
                                if code == 404:
                                    raise AIProviderError("Gemini could not find the configured model. Check GEMINI_MODEL and model access.", 502) from exc
                                if code == 503:
                                    raise AIProviderError("Gemini is temporarily unavailable. Please retry your analysis shortly.", 503) from exc
                                if isinstance(code, int) and code >= 500:
                                    raise AIProviderError("Gemini is temporarily unavailable. Please retry your analysis shortly.", 503) from exc
                                raise AIProviderError("Gemini could not complete the analysis. Check the backend key and model configuration.", 502) from exc
                    text = result.text or ""
                except AIProviderError:
                    raise
                except Exception as exc:
                    logger.error("Gemini request failed (exception=%s): %s", type(exc).__name__, _safe_provider_detail(exc))
                    if "timeout" in type(exc).__name__.lower() or isinstance(exc, TimeoutError):
                        raise AIProviderError("Gemini timed out. Please retry your analysis shortly.", 504) from exc
                    raise AIProviderError("Gemini is temporarily unavailable. Try again later.", 503) from exc
            elif provider == "openai":
                if not settings.openai_api_key:
                    raise AIProviderError("OpenAI is not configured. Set OPENAI_API_KEY in the backend environment.", 503)
                response = client.post("https://api.openai.com/v1/chat/completions", headers={
                    "Authorization": f"Bearer {settings.openai_api_key}",
                }, json={
                    "model": settings.openai_model,
                    "messages": [{"role": "system", "content": "Return only valid JSON that follows the supplied schema."}, {"role": "user", "content": prompt}],
                    "response_format": {"type": "json_schema", "json_schema": {"name": "skilltrack_analysis", "strict": True, "schema": _strict_openai_schema(schema)}},
                    "max_tokens": max_output_tokens,
                    "temperature": 0.1,
                })
                if response.status_code == 429:
                    raise AIProviderError("The AI provider rate limit was reached. Try again later.", 429)
                if response.is_error:
                    raise AIProviderError("OpenAI could not complete the analysis. Check the backend key and model configuration.", 502)
                text = response.json().get("choices", [{}])[0].get("message", {}).get("content", "")
            else:
                raise AIProviderError("AI_PROVIDER must be either 'gemini' or 'openai'.", 503)
    except httpx.TimeoutException as exc:
        raise AIProviderError("The AI provider request timed out. Try again later.", 504) from exc
    except httpx.HTTPError as exc:
        raise AIProviderError("The AI provider is temporarily unavailable.", 503) from exc
    try:
        data = json.loads(text)
    except (TypeError, json.JSONDecodeError) as exc:
        if provider == "gemini":
            position = getattr(exc, "pos", None)
            logger.error("Gemini returned invalid JSON (exception=%s, position=%s, response_chars=%s)",
                         type(exc).__name__, position, len(text) if isinstance(text, str) else 0)
        raise AIProviderError("The AI provider returned invalid structured data.", 502) from exc
    if not isinstance(data, dict):
        if provider == "gemini":
            logger.error("Gemini returned JSON with unexpected top-level type=%s", type(data).__name__)
        raise AIProviderError("The AI provider returned an unexpected response shape.", 502)
    return data, provider


def gemini_ocr_pdf(content: bytes) -> str:
    """Use Gemini Multimodal capabilities to extract text from scanned or image-based resumes."""
    if not settings.gemini_api_key:
        return ""
    import base64
    b64_pdf = base64.b64encode(content).decode("utf-8")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.gemini_model}:generateContent"
    timeout = httpx.Timeout(45.0, connect=8.0)
    try:
        with httpx.Client(timeout=timeout) as client:
            response = client.post(url, headers={"x-goog-api-key": settings.gemini_api_key}, json={
                "contents": [{
                    "role": "user",
                    "parts": [
                        {"text": "Transcribe all visible text from this resume accurately, including full name, contact information, education, technical skills, soft skills, projects, and experience."},
                        {"inline_data": {"mime_type": "application/pdf", "data": b64_pdf}}
                    ]
                }],
                "generationConfig": {"temperature": 0.0, "maxOutputTokens": 3000}
            })
            if response.is_success:
                candidates = response.json().get("candidates", [])
                if candidates:
                    return "".join(part.get("text", "") for part in candidates[0].get("content", {}).get("parts", []))
    except Exception:
        pass
    return ""
