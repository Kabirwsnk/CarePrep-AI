# CarePrep AI — Doctor-Visit Bridge

Patient-owned **Doctor-Visit Bridge** in **English (`en`), Hindi (`hi`), and Marathi (`mr`)**—designed for adults, elderly parents, and families who face language barriers, medical jargon, or communication anxiety at clinic visits.

> **Important:** CarePrep AI is an organizational and educational tool only. It does **not** diagnose conditions, prescribe medicines, or replace a qualified doctor.

## What Makes CarePrep AI Different From a Generic Chatbot

- **Multi-profile from day 1:** Manage your own health record or family members (`Self`, `Mother`, `Father`, etc.) with per-profile language and **Simple Large-Text Mode**.
- **Guided Tap + Voice Check-In (no blank prompt anxiety):** Body area, common symptom chips, emoji severity scale, duration, triggers, and browser voice input in EN / HI / MR.
- **Grounded Prescription & Report Decoder (PDF + JPG/PNG):** Uses **Google Gemini Flash** multimodal vision to extract Indian/global brand names, generic ingredients, schedules, and verbatim `sourceQuote` snippets—never silently fabricating summaries from filenames.
- **Human-in-the-Loop Verification:** Shows the original PDF/photo side-by-side with every extracted medicine & dose, highlighting low-confidence handwriting for confirmation before saving.
- **Visual Morning / Afternoon / Evening / Bedtime Pill Plan + Read Aloud:** Clear icons, food-timing badges, and device text-to-speech playback.
- **Deterministic Med-Safety & Visit Diffs:** Local duplicate-active-ingredient detection (e.g., `Dolo-650` + `Crocin` both containing `acetaminophen`), visit-to-visit dose/timing diffs, and optional **US RxNorm / openFDA** drug label excerpts (clearly labeled to verify with a doctor or pharmacist).
- **Zero-Login "Show My Doctor" Bilingual Brief (Print / QR):** Crisp 1-page English clinical snapshot with native-language mirror toggle, printable layout, and revocable 24-hour expiring QR share links rendered 100% locally.

## Architecture

```
frontend/    React 18 + Vite + Tailwind + Chart.js + EN/HI/MR i18n
backend/     Node.js + Express + Firebase Admin (Auth, Firestore, Storage)
ai-service/  Python 3.12 + Flask + Docker + Google Gemini REST API
firebase/    Firestore rules, Storage rules, and composite indexes
```

### Key Security Features

- Profile-scoped Firestore & Storage rules (`users/{uid}/profiles/{profileId}/...`), deny-by-default.
- Backend-only `shareLinks/{tokenHash}` (256-bit random token stored as SHA-256 hash with expiry & revocation).
- `X-Service-Key` constant-time authentication between `backend` and `ai-service` (no public AI service access, no SSRF `fileUrl` fetching).
- Magic-byte file validation (PDF, JPEG, PNG only, max 10 MB) + sanitized `Content-Disposition`.
- PII scrubbing (phone, email, Aadhaar-like IDs, identifier lines) before sending context to Gemini.
- Security headers, rate limiting, and server-side chat context loading.

## Local Setup

1. **Copy env examples** (never commit `.env` files):
   - `frontend/.env.example` → `frontend/.env`
   - `backend/.env.example` → `backend/.env`
   - `ai-service/.env.example` → `ai-service/.env`
2. **Generate credentials:**
   - Fresh **Firebase Admin Service Account** private key (Firebase Console → Project Settings → Service accounts).
   - Free **Gemini API key** from [Google AI Studio](https://aistudio.google.com/apikey).
   - One matching random `AI_SERVICE_SECRET` for both `backend/.env` and `ai-service/.env`.
3. **Deploy Firebase rules & indexes:**
   - `firebase/firestore.rules`
   - `firebase/firestore.indexes.json`
   - `firebase/storage.rules`
4. **Run all three services:**
   ```bash
   # Terminal 1 — AI service (port 5001)
   cd ai-service && pip install -r requirements.txt && python main.py

   # Terminal 2 — Backend (port 3001)
   cd backend && npm install && npm run dev

   # Terminal 3 — Frontend (port 5173)
   cd frontend && npm install && npm run dev
   ```

## Tests & Verification

```bash
# Backend + QR encoder unit tests
cd backend && npm test

# AI service unit tests
cd ai-service && python -m unittest discover -s tests

# Frontend production build
cd frontend && npm run build
```

## Notes & Limitations

- **Voice (Web Speech API):** Marathi (`mr-IN`) and Hindi (`hi-IN`) TTS availability varies by OS/browser; Chrome on Android generally has the best support. The UI shows a graceful fallback message when a device lacks a voice.
- **Drug Safety Data:** NLM retired the RxNav Drug Interaction API in Jan 2024. CarePrep AI performs deterministic local duplicate-ingredient and visit-diff checks plus US RxNorm/openFDA label excerpt lookups—always confirm safety with a doctor or pharmacist.
- **Privacy:** Free-tier external LLM APIs are not HIPAA-compliant. Personal identifiers are scrubbed before LLM calls, and users are warned not to upload unnecessary ID pages.
