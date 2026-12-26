import express from "express";
import { verifyToken, checkFirebase } from "../middleware/authMiddleware.js";
import { profileSub, requireProfile } from "../services/profileHelpers.js";

const router = express.Router({ mergeParams: true });

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ALLOWED_SOURCES = new Set(["tap", "voice", "text"]);
const ALLOWED_BODY_AREAS = new Set([
  "head", "eyes_ears", "throat_neck", "chest", "stomach", "back", "joints_limbs", "skin", "whole_body", "other",
]);

router.use(verifyToken, checkFirebase, requireProfile);

// GET /profiles/:profileId/symptoms
router.get("/", async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 200);
    const snap = await profileSub(req.user.uid, req.profileId, "symptoms")
      .orderBy("recordedAt", "desc")
      .limit(limit)
      .get();

    const symptoms = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    res.json({ symptoms });
  } catch (err) {
    console.error("Error fetching symptoms:", err.message);
    res.status(500).json({ error: "Failed to fetch symptoms" });
  }
});

// POST /profiles/:profileId/symptoms
router.post("/", async (req, res) => {
  try {
    const label = String(req.body?.label || req.body?.symptom || "").trim().slice(0, 120);
    if (!label) {
      return res.status(400).json({ error: "Symptom description is required" });
    }

    const severityNum = Number(req.body?.severity);
    if (!Number.isInteger(severityNum) || severityNum < 1 || severityNum > 10) {
      return res.status(400).json({ error: "Severity must be an integer between 1 and 10" });
    }

    const recordedAt = String(req.body?.recordedAt || req.body?.date || "").trim();
    if (!DATE_RE.test(recordedAt) || Number.isNaN(Date.parse(`${recordedAt}T00:00:00Z`))) {
      return res.status(400).json({ error: "Date must be a valid YYYY-MM-DD value" });
    }

    const bodyArea = ALLOWED_BODY_AREAS.has(req.body?.bodyArea) ? req.body.bodyArea : "other";
    const source = ALLOWED_SOURCES.has(req.body?.source) ? req.body.source : "tap";
    const triggers = Array.isArray(req.body?.triggers)
      ? req.body.triggers.map((t) => String(t || "").trim().slice(0, 50)).filter(Boolean).slice(0, 10)
      : [];

    const data = {
      label,
      symptomKey: String(req.body?.symptomKey || "").trim().slice(0, 60),
      bodyArea,
      severity: severityNum,
      duration: String(req.body?.duration || "").trim().slice(0, 60),
      triggers,
      notes: String(req.body?.notes || "").trim().slice(0, 600),
      source,
      lang: ["en", "hi", "mr"].includes(req.body?.lang) ? req.body.lang : req.profile.preferredLang || "en",
      recordedAt,
      createdAt: new Date().toISOString(),
    };

    const ref = await profileSub(req.user.uid, req.profileId, "symptoms").add(data);
    res.status(201).json({ success: true, symptom: { id: ref.id, ...data } });
  } catch (err) {
    console.error("Error adding symptom:", err.message);
    res.status(500).json({ error: "Failed to log symptom" });
  }
});

// DELETE /profiles/:profileId/symptoms/:symptomId
router.delete("/:symptomId", async (req, res) => {
  try {
    const ref = profileSub(req.user.uid, req.profileId, "symptoms").doc(req.params.symptomId);
    const snap = await ref.get();
    if (!snap.exists) {
      return res.status(404).json({ error: "Symptom not found" });
    }
    await ref.delete();
    res.json({ success: true });
  } catch (err) {
    console.error("Error deleting symptom:", err.message);
    res.status(500).json({ error: "Failed to delete symptom" });
  }
});

export default router;
