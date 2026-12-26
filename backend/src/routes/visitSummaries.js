import express from "express";
import { db } from "../config/firebaseAdmin.js";
import { verifyToken, checkFirebase } from "../middleware/authMiddleware.js";
import {
  checkCrossIngredientWarnings,
  diffMedications,
  findDuplicateIngredients,
  normalizeIngredient,
} from "../services/medSafety.js";
import { profileSub, requireProfile } from "../services/profileHelpers.js";

const router = express.Router({ mergeParams: true });

const VALID_FORMS = new Set(["tablet", "capsule", "syrup", "drops", "injection", "cream", "inhaler", "other"]);
const VALID_FOOD = new Set(["before_food", "with_food", "after_food", "any"]);

function sanitizeMedInput(item = {}) {
  const brandName = String(item.brandName || "").trim().slice(0, 120);
  if (!brandName) return null;
  const sched = item.schedule || {};
  const ingredients = Array.isArray(item.genericIngredients)
    ? item.genericIngredients.map(normalizeIngredient).filter(Boolean).slice(0, 6)
    : [];
  return {
    brandName,
    genericIngredients: ingredients,
    strength: String(item.strength || "").trim().slice(0, 60),
    form: VALID_FORMS.has(item.form) ? item.form : "other",
    schedule: {
      morning: Boolean(sched.morning),
      afternoon: Boolean(sched.afternoon),
      evening: Boolean(sched.evening),
      bedtime: Boolean(sched.bedtime),
    },
    asNeeded: Boolean(item.asNeeded),
    foodRule: VALID_FOOD.has(item.foodRule) ? item.foodRule : "any",
    durationText: String(item.durationText || "").trim().slice(0, 60),
    purposePlain: String(item.purposePlain || "").trim().slice(0, 300),
    instructionsPlain: String(item.instructionsPlain || "").trim().slice(0, 300),
    confidence: item.confidence === "high" ? "high" : "low",
    uncertaintyNote: String(item.uncertaintyNote || "").trim().slice(0, 240),
    sourceQuote: String(item.sourceQuote || "").trim().slice(0, 240),
  };
}

router.use(verifyToken, checkFirebase, requireProfile);

// GET /profiles/:profileId/visit-summaries
router.get("/", async (req, res) => {
  try {
    const snap = await profileSub(req.user.uid, req.profileId, "visitSummaries")
      .orderBy("createdAt", "desc")
      .limit(50)
      .get();

    const summaries = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    res.json({ summaries });
  } catch (err) {
    console.error("Error listing visit summaries:", err.message);
    res.status(500).json({ error: "Failed to load visit summaries" });
  }
});

// GET /profiles/:profileId/visit-summaries/:summaryId
router.get("/:summaryId", async (req, res) => {
  try {
    const snap = await profileSub(req.user.uid, req.profileId, "visitSummaries")
      .doc(req.params.summaryId)
      .get();
    if (!snap.exists) {
      return res.status(404).json({ error: "Visit summary not found" });
    }
    res.json({ summary: { id: snap.id, ...snap.data() } });
  } catch (err) {
    console.error("Error loading visit summary:", err.message);
    res.status(500).json({ error: "Failed to load visit summary" });
  }
});

// POST /profiles/:profileId/visit-summaries/:summaryId/confirm
// Human-in-the-loop confirmation: saves reviewed meds, computes diffs & deterministic safety checks
router.post("/:summaryId/confirm", async (req, res) => {
  try {
    const summaryRef = profileSub(req.user.uid, req.profileId, "visitSummaries").doc(req.params.summaryId);
    const snap = await summaryRef.get();
    if (!snap.exists) {
      return res.status(404).json({ error: "Visit summary not found" });
    }
    const summary = snap.data();

    const rawMeds = Array.isArray(req.body?.medications)
      ? req.body.medications
      : summary.extractedMedications || [];
    const confirmedMeds = rawMeds.map(sanitizeMedInput).filter(Boolean).slice(0, 40);

    // Fetch current active medications for diffing and cross-medication safety checks
    const medsCol = profileSub(req.user.uid, req.profileId, "medications");
    const existingSnap = await medsCol.where("active", "==", true).get();
    const existingActive = existingSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((m) => m.sourceSummaryId !== req.params.summaryId);

    const medDiffs = diffMedications(existingActive, confirmedMeds);

    // Replace any medications previously created by THIS summary (idempotent re-confirm)
    const previousFromThisSummary = await medsCol
      .where("sourceSummaryId", "==", req.params.summaryId)
      .get();

    const now = new Date().toISOString();
    const batch = db.batch();
    previousFromThisSummary.docs.forEach((d) => batch.delete(d.ref));

    const newMedRecords = [];
    for (const med of confirmedMeds) {
      const diff = medDiffs.find((d) => d.brandName === med.brandName);
      const medDocRef = medsCol.doc();
      const record = {
        ...med,
        active: true,
        confirmedByUser: true,
        startDate: summary.visitDate || now.slice(0, 10),
        endDate: null,
        previousMedId: diff?.previousMedId || null,
        sourceDocumentId: summary.documentId || null,
        sourceSummaryId: req.params.summaryId,
        createdAt: now,
        updatedAt: now,
      };
      batch.set(medDocRef, record);
      newMedRecords.push({ id: medDocRef.id, ...record });

      // If this visit changed an existing medicine's strength/timing, mark previous one superseded
      if (diff?.changeType === "changed" && diff.previousMedId) {
        batch.update(medsCol.doc(diff.previousMedId), {
          active: false,
          supersededByMedId: medDocRef.id,
          endDate: now.slice(0, 10),
          updatedAt: now,
        });
      }
    }

    await batch.commit();

    // Re-compute full active set for safety checks (existing unaffected + newly confirmed)
    const supersededIds = new Set(
      medDiffs.filter((d) => d.changeType === "changed" && d.previousMedId).map((d) => d.previousMedId)
    );
    const activeAfterConfirm = [
      ...existingActive.filter((m) => !supersededIds.has(m.id)),
      ...newMedRecords,
    ];

    const duplicateFlags = findDuplicateIngredients(activeAfterConfirm);
    const { labelWarnings } = await checkCrossIngredientWarnings(activeAfterConfirm, db);
    const safetyFlags = [...duplicateFlags, ...labelWarnings];

    const summaryUpdates = {
      status: "confirmed",
      extractedMedications: confirmedMeds,
      medDiffs,
      safetyFlags,
      confirmedAt: now,
    };
    await summaryRef.update(summaryUpdates);

    if (summary.documentId) {
      await profileSub(req.user.uid, req.profileId, "documents")
        .doc(summary.documentId)
        .update({ status: "confirmed" })
        .catch(() => {});
    }

    res.json({
      success: true,
      summary: { id: snap.id, ...summary, ...summaryUpdates },
      medications: newMedRecords,
      medDiffs,
      safetyFlags,
    });
  } catch (err) {
    console.error("Error confirming visit summary:", err.message);
    res.status(500).json({ error: "Failed to confirm visit summary" });
  }
});

export default router;
