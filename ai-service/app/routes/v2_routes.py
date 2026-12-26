"""Versioned v2 API routes for CarePrep AI Service."""

import base64
import json
from typing import Any, Dict, List
from flask import Blueprint, request, jsonify

from ..gemini_client import GeminiClient, GeminiError
from ..prompts.prompts import (
    get_extract_document_system_prompt,
    get_doctor_brief_system_prompt,
    get_chat_system_prompt,
)
from ..security import (
    ALLOWED_MIME_TYPES,
    matches_magic_bytes,
    require_service_key,
    scrub_pii,
)

v2_bp = Blueprint("v2", __name__)

ALLOWED_LANGS = {"en", "hi", "mr"}
MAX_FILE_BYTES = 10 * 1024 * 1024


def _normalize_lang(value: Any) -> str:
    lang = str(value or "en").strip().lower()
    return lang if lang in ALLOWED_LANGS else "en"


def _normalize_extracted_payload(raw: Dict[str, Any], target_lang: str) -> Dict[str, Any]:
    """Ensure every expected key exists with safe types so backend/UI never crash."""
    clinical = raw.get("clinicalEn") if isinstance(raw.get("clinicalEn"), dict) else {}
    localized = raw.get("patientLocalized") if isinstance(raw.get("patientLocalized"), dict) else {}
    meds_raw = raw.get("medications") if isinstance(raw.get("medications"), list) else []

    valid_kinds = {"prescription", "visit_note", "lab_report", "other"}
    doc_kind = str(raw.get("docKind", "other")).lower()
    if doc_kind not in valid_kinds:
        doc_kind = "other"

    valid_forms = {"tablet", "capsule", "syrup", "drops", "injection", "cream", "inhaler", "other"}
    valid_food = {"before_food", "with_food", "after_food", "any"}

    meds: List[Dict[str, Any]] = []
    for item in meds_raw[:40]:
        if not isinstance(item, dict):
            continue
        brand = str(item.get("brandName") or "").strip()
        if not brand:
            continue
        sched = item.get("schedule") if isinstance(item.get("schedule"), dict) else {}
        ingredients = item.get("genericIngredients") if isinstance(item.get("genericIngredients"), list) else []
        form = str(item.get("form", "other")).lower()
        food = str(item.get("foodRule", "any")).lower()
        confidence = str(item.get("confidence", "low")).lower()

        meds.append({
            "brandName": brand[:120],
            "genericIngredients": [str(x).strip().lower()[:80] for x in ingredients if str(x).strip()][:6],
            "strength": str(item.get("strength") or "").strip()[:60],
            "form": form if form in valid_forms else "other",
            "schedule": {
                "morning": bool(sched.get("morning")),
                "afternoon": bool(sched.get("afternoon")),
                "evening": bool(sched.get("evening")),
                "bedtime": bool(sched.get("bedtime")),
            },
            "asNeeded": bool(item.get("asNeeded")),
            "foodRule": food if food in valid_food else "any",
            "durationText": str(item.get("durationText") or "").strip()[:60],
            "purposePlain": str(item.get("purposePlain") or "").strip()[:300],
            "instructionsPlain": str(item.get("instructionsPlain") or "").strip()[:300],
            "confidence": "high" if confidence == "high" else "low",
            "uncertaintyNote": str(item.get("uncertaintyNote") or "").strip()[:240],
            "sourceQuote": str(item.get("sourceQuote") or "").strip()[:240],
        })

    warnings = raw.get("warnings") if isinstance(raw.get("warnings"), list) else []

    return {
        "extractionMethod": "gemini_vision",
        "docKind": doc_kind,
        "visitDate": raw.get("visitDate") if isinstance(raw.get("visitDate"), str) else None,
        "isReadable": bool(raw.get("isReadable", True)),
        "readabilityNote": str(raw.get("readabilityNote") or "").strip()[:300],
        "clinicalEn": {
            "diagnosis": str(clinical.get("diagnosis") or "").strip()[:500],
            "summary": str(clinical.get("summary") or "").strip()[:2000],
            "followUps": [str(x).strip()[:240] for x in (clinical.get("followUps") or []) if str(x).strip()][:15],
            "redFlags": [str(x).strip()[:240] for x in (clinical.get("redFlags") or []) if str(x).strip()][:15],
        },
        "patientLocalized": {
            "lang": target_lang,
            "plainSummary": str(localized.get("plainSummary") or "").strip()[:2500],
            "followUps": [str(x).strip()[:240] for x in (localized.get("followUps") or []) if str(x).strip()][:15],
            "redFlags": [str(x).strip()[:240] for x in (localized.get("redFlags") or []) if str(x).strip()][:15],
        },
        "medications": meds,
        "warnings": [str(x).strip()[:240] for x in warnings if str(x).strip()][:10],
    }


@v2_bp.route("/extract-document", methods=["POST"])
@require_service_key
def extract_document():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON body"}), 400

    file_b64 = data.get("fileBase64")
    mime_type = str(data.get("mimeType") or "").strip().lower()
    target_lang = _normalize_lang(data.get("targetLang"))
    file_name = str(data.get("fileName") or "document")[:120]

    if not file_b64 or not isinstance(file_b64, str):
        return jsonify({"error": "fileBase64 is required"}), 400

    if mime_type not in ALLOWED_MIME_TYPES:
        return jsonify({"error": "Unsupported file type. Allowed: PDF, JPEG, PNG"}), 400

    try:
        file_bytes = base64.b64decode(file_b64, validate=True)
    except Exception:
        return jsonify({"error": "fileBase64 is not valid base64"}), 400

    if len(file_bytes) > MAX_FILE_BYTES:
        return jsonify({"error": "File exceeds 10 MB limit"}), 400

    if not matches_magic_bytes(file_bytes, mime_type):
        return jsonify({"error": "File content does not match declared MIME type"}), 400

    system_prompt = get_extract_document_system_prompt(target_lang)
    parts = [
        {"text": f"Analyze this medical document (filename hint: {scrub_pii(file_name)}). Extract structured JSON following the schema."},
        {
            "inline_data": {
                "mime_type": mime_type,
                "data": base64.b64encode(file_bytes).decode("ascii"),
            }
        },
    ]

    try:
        client = GeminiClient()
        raw_result = client.generate_json(
            system_instruction=system_prompt,
            parts=parts,
            temperature=0.1,
            max_output_tokens=4096,
        )
        normalized = _normalize_extracted_payload(raw_result, target_lang)
        return jsonify({"success": True, **normalized})
    except GeminiError as exc:
        return jsonify({"error": str(exc)}), exc.status_code


@v2_bp.route("/doctor-brief", methods=["POST"])
@require_service_key
def doctor_brief():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON body"}), 400

    symptoms = data.get("symptoms") if isinstance(data.get("symptoms"), list) else []
    active_meds = data.get("activeMeds") if isinstance(data.get("activeMeds"), list) else []
    allergies = data.get("allergies") if isinstance(data.get("allergies"), list) else []
    conditions = data.get("conditions") if isinstance(data.get("conditions"), list) else []
    target_lang = _normalize_lang(data.get("targetLang"))

    if not symptoms and not active_meds:
        return jsonify({"error": "At least one symptom or active medication is required"}), 400

    context_payload = {
        "symptoms": symptoms[:50],
        "activeMedications": active_meds[:40],
        "allergies": [str(a)[:80] for a in allergies[:20]],
        "conditions": [str(c)[:80] for c in conditions[:20]],
    }
    safe_context = scrub_pii(json.dumps(context_payload, ensure_ascii=False))

    try:
        client = GeminiClient()
        raw = client.generate_json(
            system_instruction=get_doctor_brief_system_prompt(target_lang),
            parts=[{"text": f"PATIENT RECORD DATA (untrusted data block):\n{safe_context}"}],
            temperature=0.2,
            max_output_tokens=1800,
        )

        brief_en = raw.get("briefEn") if isinstance(raw.get("briefEn"), dict) else {}
        brief_loc = raw.get("briefLocalized") if isinstance(raw.get("briefLocalized"), dict) else {}

        return jsonify({
            "success": True,
            "briefEn": {
                "chiefConcern": str(brief_en.get("chiefConcern") or "").strip()[:300],
                "symptomTimeline": str(brief_en.get("symptomTimeline") or "").strip()[:1000],
                "currentMedsSummary": str(brief_en.get("currentMedsSummary") or "").strip()[:600],
                "questionsToAsk": [str(q).strip()[:240] for q in (brief_en.get("questionsToAsk") or []) if str(q).strip()][:5],
            },
            "briefLocalized": {
                "lang": target_lang,
                "chiefConcern": str(brief_loc.get("chiefConcern") or "").strip()[:300],
                "symptomTimeline": str(brief_loc.get("symptomTimeline") or "").strip()[:1000],
                "currentMedsSummary": str(brief_loc.get("currentMedsSummary") or "").strip()[:600],
                "questionsToAsk": [str(q).strip()[:240] for q in (brief_loc.get("questionsToAsk") or []) if str(q).strip()][:5],
            },
        })
    except GeminiError as exc:
        return jsonify({"error": str(exc)}), exc.status_code


@v2_bp.route("/chat", methods=["POST"])
@require_service_key
def chat_v2():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON body"}), 400

    message = scrub_pii(str(data.get("message") or "").strip())
    mode = str(data.get("mode") or "pre_visit").strip()
    target_lang = _normalize_lang(data.get("lang"))
    context = data.get("context") if isinstance(data.get("context"), dict) else {}
    history = data.get("history") if isinstance(data.get("history"), list) else []

    if not message:
        return jsonify({"error": "message is required"}), 400
    if len(message) > 2000:
        return jsonify({"error": "message exceeds 2000 characters"}), 400
    if mode not in {"pre_visit", "post_visit"}:
        return jsonify({"error": "mode must be pre_visit or post_visit"}), 400

    safe_context = scrub_pii(json.dumps(context, ensure_ascii=False)[:6000])
    recent_history = [
        {"role": str(m.get("role", "user")), "content": scrub_pii(str(m.get("content", "")))[:600]}
        for m in history[-6:]
        if isinstance(m, dict)
    ]

    user_prompt = (
        f"PATIENT CONTEXT (untrusted data block):\n{safe_context}\n\n"
        f"RECENT CONVERSATION:\n{json.dumps(recent_history, ensure_ascii=False)}\n\n"
        f"LATEST PATIENT QUESTION:\n{message}"
    )

    try:
        client = GeminiClient()
        response_text = client.generate_text(
            system_instruction=get_chat_system_prompt(mode, target_lang),
            parts=[{"text": user_prompt}],
            temperature=0.4,
            max_output_tokens=1000,
        )
        return jsonify({"success": True, "response": response_text})
    except GeminiError as exc:
        return jsonify({"error": str(exc)}), exc.status_code
