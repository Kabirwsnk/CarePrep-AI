"""Security helpers for CarePrep AI Service."""

import hmac
import os
import re
from functools import wraps
from flask import request, jsonify


def require_service_key(fn):
    """Require matching X-Service-Key header using constant-time comparison."""
    @wraps(fn)
    def wrapper(*args, **kwargs):
        expected = os.getenv("AI_SERVICE_SECRET", "").strip()
        is_debug = os.getenv("FLASK_DEBUG", "False").lower() == "true"

        if not expected:
            if is_debug:
                return fn(*args, **kwargs)
            return jsonify({"error": "AI service authentication is not configured"}), 503

        provided = request.headers.get("X-Service-Key", "").strip()
        if not provided or not hmac.compare_digest(provided, expected):
            return jsonify({"error": "Unauthorized"}), 401

        return fn(*args, **kwargs)
    return wrapper


# Basic PII scrubbing before sending free-text context to an external LLM.
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_PHONE_RE = re.compile(r"(?:\+?\d{1,3}[\s-]?)?(?:\(?\d{3,5}\)?[\s-]?)?\d{3,5}[\s-]?\d{4,5}\b")
_AADHAAR_RE = re.compile(r"\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b")
_ID_LINE_RE = re.compile(
    r"(?im)^(\s*(?:patient\s*name|name|phone|mobile|tel|email|address|mrn|uhid|aadhaar|pan|id\s*(?:no|number)?)\s*[:\-]\s*).+$"
)


def scrub_pii(text: str) -> str:
    """Redact common personal identifiers before LLM transmission."""
    if not text:
        return ""
    cleaned = _ID_LINE_RE.sub(r"\1[REDACTED]", text)
    cleaned = _EMAIL_RE.sub("[EMAIL_REDACTED]", cleaned)
    cleaned = _AADHAAR_RE.sub("[ID_REDACTED]", cleaned)
    cleaned = _PHONE_RE.sub(_redact_phone_if_long, cleaned)
    return cleaned


def _redact_phone_if_long(match: re.Match) -> str:
    digits = re.sub(r"\D", "", match.group(0))
    # Avoid redacting short medical numbers like dosages (e.g., 500 mg) or years (2025)
    if 10 <= len(digits) <= 13:
        return "[PHONE_REDACTED]"
    return match.group(0)


# Allowed MIME types and magic-byte signatures
ALLOWED_MIME_TYPES = {"application/pdf", "image/jpeg", "image/png"}


def matches_magic_bytes(data: bytes, mime_type: str) -> bool:
    """Verify binary file header matches the declared MIME type."""
    if not data or len(data) < 8:
        return False
    if mime_type == "application/pdf":
        return data[:5] == b"%PDF-"
    if mime_type == "image/jpeg":
        return data[:3] == b"\xff\xd8\xff"
    if mime_type == "image/png":
        return data[:8] == b"\x89PNG\r\n\x1a\n"
    return False
