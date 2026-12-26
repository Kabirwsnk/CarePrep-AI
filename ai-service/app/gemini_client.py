"""Minimal Google Gemini REST client for CarePrep AI Service."""

import json
import os
import time
from typing import Any, Dict, List, Optional
import requests


GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models"
DEFAULT_MODEL = "gemini-3.5-flash-lite"


class GeminiError(Exception):
    """Raised when Gemini API returns an error or invalid payload."""

    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.status_code = status_code


class GeminiClient:
    """Calls Gemini generateContent REST API directly with zero heavy SDK deps."""

    def __init__(self, api_key: Optional[str] = None, model: Optional[str] = None):
        self.api_key = (api_key if api_key is not None else os.getenv("GEMINI_API_KEY", "")).strip()
        self.model = (model if model is not None else os.getenv("GEMINI_MODEL", DEFAULT_MODEL)).strip() or DEFAULT_MODEL

    @property
    def is_configured(self) -> bool:
        return bool(self.api_key)

    def generate_json(
        self,
        system_instruction: str,
        parts: List[Dict[str, Any]],
        temperature: float = 0.2,
        max_output_tokens: int = 4096,
        timeout: int = 90,
    ) -> Dict[str, Any]:
        text = self._call(
            system_instruction=system_instruction,
            parts=parts,
            temperature=temperature,
            max_output_tokens=max_output_tokens,
            json_mode=True,
            timeout=timeout,
        )
        return _parse_json_strict(text)

    def generate_text(
        self,
        system_instruction: str,
        parts: List[Dict[str, Any]],
        temperature: float = 0.4,
        max_output_tokens: int = 1200,
        timeout: int = 60,
    ) -> str:
        return self._call(
            system_instruction=system_instruction,
            parts=parts,
            temperature=temperature,
            max_output_tokens=max_output_tokens,
            json_mode=False,
            timeout=timeout,
        )

    def _call(
        self,
        system_instruction: str,
        parts: List[Dict[str, Any]],
        temperature: float,
        max_output_tokens: int,
        json_mode: bool,
        timeout: int,
    ) -> str:
        if not self.is_configured:
            raise GeminiError("GEMINI_API_KEY is not configured on AI service", status_code=503)

        url = f"{GEMINI_BASE_URL}/{self.model}:generateContent"
        generation_config: Dict[str, Any] = {
            "temperature": temperature,
            "maxOutputTokens": max_output_tokens,
        }
        if json_mode:
            generation_config["responseMimeType"] = "application/json"

        payload: Dict[str, Any] = {
            "system_instruction": {"parts": [{"text": system_instruction}]},
            "contents": [{"role": "user", "parts": parts}],
            "generationConfig": generation_config,
        }

        last_err: Optional[Exception] = None
        for attempt in range(3):
            try:
                resp = requests.post(
                    url,
                    params={"key": self.api_key},
                    json=payload,
                    timeout=timeout,
                )
                if resp.status_code == 429:
                    if attempt < 2:
                        time.sleep(2 ** attempt)
                        continue
                    raise GeminiError("AI rate limit reached. Please wait a moment and try again.", status_code=429)

                if resp.status_code >= 500:
                    if attempt < 2:
                        time.sleep(1.5 * (attempt + 1))
                        continue
                    raise GeminiError("AI provider temporarily unavailable", status_code=502)

                if resp.status_code >= 400:
                    detail = _safe_error_detail(resp)
                    raise GeminiError(f"AI provider rejected request ({resp.status_code}): {detail}", status_code=502)

                data = resp.json()
                candidates = data.get("candidates") or []
                if not candidates:
                    raise GeminiError("AI returned no candidates (document may be unreadable or blocked)", status_code=422)

                content_parts = (candidates[0].get("content") or {}).get("parts") or []
                text = "".join(p.get("text", "") for p in content_parts if isinstance(p, dict)).strip()
                if not text:
                    raise GeminiError("AI returned an empty response", status_code=502)
                return text

            except (requests.Timeout, requests.ConnectionError) as exc:
                last_err = exc
                if attempt < 2:
                    time.sleep(1 + attempt)
                    continue
                raise GeminiError("AI provider connection timed out", status_code=504) from exc

        raise GeminiError(f"AI request failed: {last_err}", status_code=502)


def _safe_error_detail(resp: requests.Response) -> str:
    try:
        err = resp.json().get("error", {})
        return str(err.get("message", ""))[:200]
    except Exception:
        return ""


def _parse_json_strict(raw: str) -> Dict[str, Any]:
    """Parse JSON response, stripping accidental markdown code fences if present."""
    cleaned = raw.strip()
    if cleaned.startswith("```"):
        lines = cleaned.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        cleaned = "\n".join(lines).strip()

    try:
        parsed = json.loads(cleaned)
    except json.JSONDecodeError as exc:
        raise GeminiError("AI returned invalid JSON structure", status_code=502) from exc

    if not isinstance(parsed, dict):
        raise GeminiError("AI JSON root must be an object", status_code=502)
    return parsed
