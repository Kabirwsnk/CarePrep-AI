"""
CarePrep AI — Lean Gemini-powered AI Service
Handles PDF/image prescription extraction, bilingual doctor briefs, and context-grounded chat.
"""

import os
from flask import Flask, jsonify
from flask_cors import CORS
from dotenv import load_dotenv

from app.gemini_client import GeminiClient
from app.routes.v2_routes import v2_bp

load_dotenv()

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 16 * 1024 * 1024  # 16 MB request limit (for 10 MB base64 files)

allowed_origins = [
    origin.strip()
    for origin in os.getenv("ALLOWED_ORIGINS", "http://localhost:3001").split(",")
    if origin.strip()
]
CORS(app, origins=allowed_origins, methods=["GET", "POST"], allow_headers=["Content-Type", "X-Service-Key"])

app.register_blueprint(v2_bp, url_prefix="/v2")


@app.route("/health", methods=["GET"])
def health_check():
    client = GeminiClient()
    return jsonify({
        "status": "healthy",
        "service": "CarePrep AI Service",
        "version": "2.0.0",
        "geminiConfigured": client.is_configured,
        "model": client.model,
        "serviceAuthEnabled": bool(os.getenv("AI_SERVICE_SECRET", "").strip()),
    })


@app.errorhandler(413)
def handle_too_large(_error):
    return jsonify({"error": "Request payload too large (max 10 MB file)"}), 413


@app.errorhandler(404)
def handle_not_found(_error):
    return jsonify({"error": "Route not found"}), 404


@app.errorhandler(Exception)
def handle_error(error):
    # Log internally, never leak raw stack/exception internals in production
    app.logger.exception("Unhandled AI service error: %s", error)
    debug = os.getenv("FLASK_DEBUG", "False").lower() == "true"
    return jsonify({
        "error": str(error) if debug else "Internal AI service error",
    }), 500


if __name__ == "__main__":
    port = int(os.getenv("PORT", 5001))
    debug = os.getenv("FLASK_DEBUG", "False").lower() == "true"
    print(f"CarePrep AI Service v2 starting on http://localhost:{port}")
    app.run(host="0.0.0.0", port=port, debug=debug)
