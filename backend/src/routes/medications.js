import express from "express";
import { db } from "../config/firebaseAdmin.js";
import { verifyToken, checkFirebase } from "../middleware/authMiddleware.js";
import {
  checkCrossIngredientWarnings,
  findDuplicateIngredients,
} from "../services/medSafety.js";
import { profileSub, requireProfile } from "../services/profileHelpers.js";

const router = express.Router({ mergeParams: true });

router.use(verifyToken, checkFirebase, requireProfile);

// GET /profiles/:profileId/medications?includeInactive=true
router.get("/", async (req, res) => {
  try {
    const includeInactive = req.query.includeInactive === "true";
    const col = profileSub(req.user.uid, req.profileId, "medications");
    const snap = includeInactive
      ? await col.orderBy("createdAt", "desc").limit(100).get()
      : await col.where("active", "==", true).orderBy("createdAt", "desc").limit(100).get();

    const medications = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const duplicateFlags = findDuplicateIngredients(medications);
    res.json({ medications, duplicateFlags });
  } catch (err) {
    console.error("Error listing medications:", err.message);
    res.status(500).json({ error: "Failed to load medications" });
  }
});

// GET /profiles/:profileId/medications/safety-check
router.get("/safety-check", async (req, res) => {
  try {
    const snap = await profileSub(req.user.uid, req.profileId, "medications")
      .where("active", "==", true)
      .limit(50)
      .get();
    const activeMeds = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const duplicateFlags = findDuplicateIngredients(activeMeds);
    const { labelWarnings, labelInfo } = await checkCrossIngredientWarnings(activeMeds, db);

    res.json({
      activeCount: activeMeds.length,
      duplicateFlags,
      labelWarnings,
      labelInfo,
      disclaimer:
        "Safety checks combine local duplicate-ingredient matching with US RxNorm/openFDA drug label excerpts. Always verify with your doctor or pharmacist.",
    });
  } catch (err) {
    console.error("Error running medication safety check:", err.message);
    res.status(500).json({ error: "Failed to run safety check" });
  }
});

// PATCH /profiles/:profileId/medications/:medId - update active flag or schedule
router.patch("/:medId", async (req, res) => {
  try {
    const ref = profileSub(req.user.uid, req.profileId, "medications").doc(req.params.medId);
    const snap = await ref.get();
    if (!snap.exists) {
      return res.status(404).json({ error: "Medication not found" });
    }

    const updates = { updatedAt: new Date().toISOString() };
    if (typeof req.body?.active === "boolean") {
      updates.active = req.body.active;
      updates.endDate = req.body.active ? null : new Date().toISOString().slice(0, 10);
    }
    if (req.body?.schedule && typeof req.body.schedule === "object") {
      updates.schedule = {
        morning: Boolean(req.body.schedule.morning),
        afternoon: Boolean(req.body.schedule.afternoon),
        evening: Boolean(req.body.schedule.evening),
        bedtime: Boolean(req.body.schedule.bedtime),
      };
    }
    if (["before_food", "with_food", "after_food", "any"].includes(req.body?.foodRule)) {
      updates.foodRule = req.body.foodRule;
    }

    await ref.update(updates);
    res.json({ success: true, medication: { id: snap.id, ...snap.data(), ...updates } });
  } catch (err) {
    console.error("Error updating medication:", err.message);
    res.status(500).json({ error: "Failed to update medication" });
  }
});

export default router;
