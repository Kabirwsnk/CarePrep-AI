import express from "express";
import { db } from "../config/firebaseAdmin.js";
import { checkFirebase } from "../middleware/authMiddleware.js";
import { createRateLimiter } from "../middleware/security.js";
import { hashShareToken } from "./briefs.js";

const router = express.Router();
const publicLimiter = createRateLimiter({ windowMs: 60_000, max: 30 });

// GET /share/:token - read-only, expiring, zero-login Doctor Brief view
router.get("/:token", publicLimiter, checkFirebase, async (req, res) => {
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader("Cache-Control", "no-store");

  try {
    const rawToken = String(req.params.token || "").trim();
    if (rawToken.length < 20 || rawToken.length > 100) {
      return res.status(404).json({ error: "Share link not found" });
    }

    const tokenHash = hashShareToken(rawToken);
    const snap = await db.collection("shareLinks").doc(tokenHash).get();
    if (!snap.exists) {
      return res.status(404).json({ error: "Share link not found or expired" });
    }

    const data = snap.data();
    if (data.revoked) {
      return res.status(410).json({ error: "This share link was revoked by the patient" });
    }
    if (Date.parse(data.expiresAt) < Date.now()) {
      return res.status(410).json({ error: "This share link has expired" });
    }

    res.json({
      success: true,
      expiresAt: data.expiresAt,
      brief: data.payloadSnapshot,
    });
  } catch (err) {
    console.error("Error serving shared brief:", err.message);
    res.status(500).json({ error: "Failed to load shared brief" });
  }
});

export default router;
