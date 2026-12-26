import crypto from "crypto";
import express from "express";
import { db } from "../config/firebaseAdmin.js";
import { verifyToken, checkFirebase } from "../middleware/authMiddleware.js";
import { createRateLimiter } from "../middleware/security.js";
import { generateDoctorBrief } from "../services/aiClient.js";
import { findDuplicateIngredients } from "../services/medSafety.js";
import { profileSub, requireProfile } from "../services/profileHelpers.js";

const router = express.Router({ mergeParams: true });

const briefLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 15,
  message: "Too many brief generation requests. Please wait a moment.",
});

export function hashShareToken(rawToken) {
  return crypto.createHash("sha256").update(String(rawToken)).digest("hex");
}

router.use(verifyToken, checkFirebase, requireProfile);

// POST /profiles/:profileId/briefs/generate - build bilingual "Show My Doctor" 1-pager
router.post("/generate", briefLimiter, async (req, res) => {
  try {
    const targetLang = ["en", "hi", "mr"].includes(req.body?.targetLang)
      ? req.body.targetLang
      : req.profile.preferredLang || "en";

    const [symptomsSnap, medsSnap] = await Promise.all([
      profileSub(req.user.uid, req.profileId, "symptoms")
        .orderBy("recordedAt", "desc")
        .limit(30)
        .get(),
      profileSub(req.user.uid, req.profileId, "medications")
        .where("active", "==", true)
        .limit(40)
        .get(),
    ]);

    const symptoms = symptomsSnap.docs.map((d) => ({
      date: d.data().recordedAt,
      label: d.data().label,
      bodyArea: d.data().bodyArea,
      severity: d.data().severity,
      duration: d.data().duration,
      triggers: d.data().triggers || [],
      notes: d.data().notes || "",
    }));

    const activeMeds = medsSnap.docs.map((d) => ({
      id: d.id,
      brandName: d.data().brandName,
      genericIngredients: d.data().genericIngredients || [],
      strength: d.data().strength || "",
      schedule: d.data().schedule || {},
      foodRule: d.data().foodRule || "any",
      asNeeded: Boolean(d.data().asNeeded),
      startDate: d.data().startDate || null,
    }));

    if (symptoms.length === 0 && activeMeds.length === 0) {
      return res.status(400).json({
        error: "Please log at least one symptom or confirm a medication before generating a Doctor Brief.",
      });
    }

    const aiBrief = await generateDoctorBrief({
      symptoms,
      activeMeds,
      allergies: req.profile.allergies || [],
      conditions: req.profile.conditions || [],
      targetLang,
    });

    const duplicateFlags = findDuplicateIngredients(activeMeds);

    res.json({
      success: true,
      brief: {
        generatedAt: new Date().toISOString(),
        profileLabel: req.profile.displayName,
        relation: req.profile.relation,
        allergies: req.profile.allergies || [],
        conditions: req.profile.conditions || [],
        emergencyContact: req.profile.emergencyContact || "",
        briefEn: aiBrief.briefEn,
        briefLocalized: aiBrief.briefLocalized,
        symptoms: symptoms.slice(0, 14),
        activeMeds,
        duplicateFlags,
      },
    });
  } catch (err) {
    console.error("Error generating doctor brief:", err.message);
    res.status(err.status || 502).json({ error: err.message || "Failed to generate doctor brief" });
  }
});

// POST /profiles/:profileId/briefs/share - create expiring zero-login QR link
router.post("/share", async (req, res) => {
  try {
    const brief = req.body?.brief;
    if (!brief || typeof brief !== "object" || !brief.briefEn) {
      return res.status(400).json({ error: "A generated brief is required to create a share link" });
    }

    const hours = Math.min(Math.max(parseInt(req.body?.expiresInHours, 10) || 24, 1), 168);
    const rawToken = crypto.randomBytes(24).toString("base64url");
    const tokenHash = hashShareToken(rawToken);
    const now = Date.now();
    const expiresAt = new Date(now + hours * 60 * 60 * 1000).toISOString();

    // Snapshot only clinical display fields (zero account email/UID/other profiles)
    const snapshot = {
      generatedAt: brief.generatedAt || new Date(now).toISOString(),
      relation: brief.relation || "patient",
      allergies: Array.isArray(brief.allergies) ? brief.allergies.slice(0, 20) : [],
      conditions: Array.isArray(brief.conditions) ? brief.conditions.slice(0, 20) : [],
      briefEn: brief.briefEn,
      symptoms: Array.isArray(brief.symptoms) ? brief.symptoms.slice(0, 14) : [],
      activeMeds: Array.isArray(brief.activeMeds) ? brief.activeMeds.slice(0, 40) : [],
      duplicateFlags: Array.isArray(brief.duplicateFlags) ? brief.duplicateFlags.slice(0, 10) : [],
    };

    await db.collection("shareLinks").doc(tokenHash).set({
      ownerUid: req.user.uid,
      profileId: req.profileId,
      scope: "doctor_brief",
      payloadSnapshot: snapshot,
      revoked: false,
      expiresAt,
      createdAt: new Date(now).toISOString(),
    });

    const baseUrl = (process.env.PUBLIC_APP_URL || process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/+$/, "");
    res.status(201).json({
      success: true,
      shareId: tokenHash,
      shareUrl: `${baseUrl}/share/${rawToken}`,
      expiresAt,
    });
  } catch (err) {
    console.error("Error creating share link:", err.message);
    res.status(500).json({ error: "Failed to create share link" });
  }
});

// GET /profiles/:profileId/briefs/shares - list active share links for revocation
router.get("/shares", async (req, res) => {
  try {
    const snap = await db
      .collection("shareLinks")
      .where("ownerUid", "==", req.user.uid)
      .where("profileId", "==", req.profileId)
      .get();

    const now = Date.now();
    const shares = snap.docs
      .map((d) => ({
        shareId: d.id,
        createdAt: d.data().createdAt,
        expiresAt: d.data().expiresAt,
        revoked: Boolean(d.data().revoked),
        expired: Date.parse(d.data().expiresAt) < now,
      }))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    res.json({ shares });
  } catch (err) {
    console.error("Error listing share links:", err.message);
    res.status(500).json({ error: "Failed to list share links" });
  }
});

// DELETE /profiles/:profileId/briefs/shares/:shareId - revoke link immediately
router.delete("/shares/:shareId", async (req, res) => {
  try {
    const ref = db.collection("shareLinks").doc(req.params.shareId);
    const snap = await ref.get();
    if (!snap.exists || snap.data().ownerUid !== req.user.uid || snap.data().profileId !== req.profileId) {
      return res.status(404).json({ error: "Share link not found" });
    }
    await ref.update({ revoked: true, revokedAt: new Date().toISOString() });
    res.json({ success: true });
  } catch (err) {
    console.error("Error revoking share link:", err.message);
    res.status(500).json({ error: "Failed to revoke share link" });
  }
});

export default router;
