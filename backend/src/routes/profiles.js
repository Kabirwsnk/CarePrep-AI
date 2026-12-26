import express from "express";
import { db } from "../config/firebaseAdmin.js";
import { verifyToken, checkFirebase } from "../middleware/authMiddleware.js";
import {
  deleteCollectionDocs,
  deleteStorageFileQuietly,
  profileRef,
  profileSub,
  requireProfile,
} from "../services/profileHelpers.js";

const router = express.Router();

const ALLOWED_RELATIONS = new Set(["self", "mother", "father", "spouse", "child", "other"]);
const ALLOWED_LANGS = new Set(["en", "hi", "mr"]);
const ALLOWED_MODES = new Set(["standard", "simple_large"]);

function cleanStringList(input, maxItems = 20, maxLen = 80) {
  if (!Array.isArray(input)) return [];
  return input
    .map((x) => String(x || "").trim().slice(0, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

router.use(verifyToken, checkFirebase);

// GET /profiles - list all profiles under the signed-in account
router.get("/", async (req, res) => {
  try {
    const col = db.collection("users").doc(req.user.uid).collection("profiles");
    let snap = await col.orderBy("createdAt", "asc").get();

    // Auto-create default "Self" profile for brand-new users
    if (snap.empty) {
      const userDoc = await db.collection("users").doc(req.user.uid).get();
      const defaultName =
        userDoc.data()?.name || req.user.name || req.user.email?.split("@")[0] || "Me";
      const now = new Date().toISOString();
      const newProfile = {
        displayName: String(defaultName).slice(0, 60),
        relation: "self",
        preferredLang: "en",
        accessibilityMode: "standard",
        allergies: [],
        conditions: [],
        emergencyContact: "",
        createdAt: now,
        updatedAt: now,
      };
      const ref = await col.add(newProfile);
      return res.json({ profiles: [{ id: ref.id, ...newProfile }] });
    }

    const profiles = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    res.json({ profiles });
  } catch (err) {
    console.error("Error listing profiles:", err.message);
    res.status(500).json({ error: "Failed to load profiles" });
  }
});

// POST /profiles - create a new family/caregiver profile
router.post("/", async (req, res) => {
  try {
    const col = db.collection("users").doc(req.user.uid).collection("profiles");
    const existing = await col.limit(11).get();
    if (existing.size >= 10) {
      return res.status(400).json({ error: "Maximum of 10 profiles per account reached" });
    }

    const displayName = String(req.body?.displayName || "").trim().slice(0, 60);
    if (!displayName) {
      return res.status(400).json({ error: "Profile name is required" });
    }

    const relation = ALLOWED_RELATIONS.has(req.body?.relation) ? req.body.relation : "other";
    const preferredLang = ALLOWED_LANGS.has(req.body?.preferredLang) ? req.body.preferredLang : "en";
    const accessibilityMode = ALLOWED_MODES.has(req.body?.accessibilityMode)
      ? req.body.accessibilityMode
      : "standard";

    const now = new Date().toISOString();
    const profileData = {
      displayName,
      relation,
      preferredLang,
      accessibilityMode,
      allergies: cleanStringList(req.body?.allergies),
      conditions: cleanStringList(req.body?.conditions),
      emergencyContact: String(req.body?.emergencyContact || "").trim().slice(0, 120),
      createdAt: now,
      updatedAt: now,
    };

    const ref = await col.add(profileData);
    res.status(201).json({ success: true, profile: { id: ref.id, ...profileData } });
  } catch (err) {
    console.error("Error creating profile:", err.message);
    res.status(500).json({ error: "Failed to create profile" });
  }
});

// PATCH /profiles/:profileId - update profile preferences
router.patch("/:profileId", requireProfile, async (req, res) => {
  try {
    const updates = { updatedAt: new Date().toISOString() };

    if (req.body?.displayName !== undefined) {
      const name = String(req.body.displayName).trim().slice(0, 60);
      if (!name) return res.status(400).json({ error: "Profile name cannot be empty" });
      updates.displayName = name;
    }
    if (req.body?.relation !== undefined && ALLOWED_RELATIONS.has(req.body.relation)) {
      updates.relation = req.body.relation;
    }
    if (req.body?.preferredLang !== undefined && ALLOWED_LANGS.has(req.body.preferredLang)) {
      updates.preferredLang = req.body.preferredLang;
    }
    if (req.body?.accessibilityMode !== undefined && ALLOWED_MODES.has(req.body.accessibilityMode)) {
      updates.accessibilityMode = req.body.accessibilityMode;
    }
    if (req.body?.allergies !== undefined) {
      updates.allergies = cleanStringList(req.body.allergies);
    }
    if (req.body?.conditions !== undefined) {
      updates.conditions = cleanStringList(req.body.conditions);
    }
    if (req.body?.emergencyContact !== undefined) {
      updates.emergencyContact = String(req.body.emergencyContact || "").trim().slice(0, 120);
    }

    await profileRef(req.user.uid, req.profileId).update(updates);
    res.json({ success: true, profile: { ...req.profile, ...updates } });
  } catch (err) {
    console.error("Error updating profile:", err.message);
    res.status(500).json({ error: "Failed to update profile" });
  }
});

// GET /profiles/:profileId/stats - live dashboard counts
router.get("/:profileId/stats", requireProfile, async (req, res) => {
  try {
    const [symptomsSnap, docsSnap, activeMedsSnap, summariesSnap] = await Promise.all([
      profileSub(req.user.uid, req.profileId, "symptoms").count().get(),
      profileSub(req.user.uid, req.profileId, "documents").count().get(),
      profileSub(req.user.uid, req.profileId, "medications").where("active", "==", true).count().get(),
      profileSub(req.user.uid, req.profileId, "visitSummaries").where("status", "==", "needs_review").count().get(),
    ]);

    res.json({
      symptomsCount: symptomsSnap.data().count,
      documentsCount: docsSnap.data().count,
      activeMedsCount: activeMedsSnap.data().count,
      pendingReviewsCount: summariesSnap.data().count,
    });
  } catch (err) {
    console.error("Error loading profile stats:", err.message);
    res.status(500).json({ error: "Failed to load dashboard stats" });
  }
});

// DELETE /profiles/:profileId - cascade delete profile and all linked records/files
router.delete("/:profileId", requireProfile, async (req, res) => {
  try {
    const col = db.collection("users").doc(req.user.uid).collection("profiles");
    const allSnap = await col.limit(2).get();
    if (allSnap.size <= 1) {
      return res.status(400).json({ error: "Cannot delete the only profile on this account" });
    }

    // Delete stored files first
    const docsSnap = await profileSub(req.user.uid, req.profileId, "documents").get();
    await Promise.all(
      docsSnap.docs.map((d) => deleteStorageFileQuietly(d.data().storagePath))
    );

    // Revoke/delete any active share links for this profile
    const sharesSnap = await db
      .collection("shareLinks")
      .where("ownerUid", "==", req.user.uid)
      .where("profileId", "==", req.profileId)
      .get();
    if (!sharesSnap.empty) {
      const batch = db.batch();
      sharesSnap.docs.forEach((s) => batch.delete(s.ref));
      await batch.commit();
    }

    // Delete subcollections then profile doc
    for (const sub of ["symptoms", "documents", "visitSummaries", "medications", "chatHistory"]) {
      await deleteCollectionDocs(profileSub(req.user.uid, req.profileId, sub));
    }
    await profileRef(req.user.uid, req.profileId).delete();

    res.json({ success: true });
  } catch (err) {
    console.error("Error deleting profile:", err.message);
    res.status(500).json({ error: "Failed to delete profile" });
  }
});

export default router;
