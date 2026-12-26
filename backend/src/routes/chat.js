import express from "express";
import { verifyToken, checkFirebase } from "../middleware/authMiddleware.js";
import { createRateLimiter } from "../middleware/security.js";
import { chatWithAI } from "../services/aiClient.js";
import { profileSub, requireProfile } from "../services/profileHelpers.js";

const router = express.Router({ mergeParams: true });

const chatLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 20,
  message: "Too many messages. Please wait a moment.",
});

router.use(verifyToken, checkFirebase, requireProfile);

// GET /profiles/:profileId/chat?mode=pre_visit
router.get("/", async (req, res) => {
  try {
    const mode = req.query.mode === "post_visit" ? "post_visit" : "pre_visit";
    const snap = await profileSub(req.user.uid, req.profileId, "chatHistory")
      .where("mode", "==", mode)
      .orderBy("createdAt", "asc")
      .limit(60)
      .get();

    const messages = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    res.json({ messages });
  } catch (err) {
    console.error("Error loading chat history:", err.message);
    res.status(500).json({ error: "Failed to load chat history" });
  }
});

// POST /profiles/:profileId/chat - ALWAYS loads context server-side (never trusts client context)
router.post("/", chatLimiter, async (req, res) => {
  try {
    const message = String(req.body?.message || "").trim();
    const mode = req.body?.mode === "post_visit" ? "post_visit" : "pre_visit";
    const lang = ["en", "hi", "mr"].includes(req.body?.lang)
      ? req.body.lang
      : req.profile.preferredLang || "en";

    if (!message) {
      return res.status(400).json({ error: "Message is required" });
    }
    if (message.length > 2000) {
      return res.status(400).json({ error: "Message exceeds 2000 characters" });
    }

    const col = profileSub(req.user.uid, req.profileId, "chatHistory");
    const historySnap = await col
      .where("mode", "==", mode)
      .orderBy("createdAt", "desc")
      .limit(6)
      .get();
    const history = historySnap.docs
      .map((d) => ({ role: d.data().role, content: d.data().content }))
      .reverse();

    // Load grounded context strictly from Firestore
    const context = {
      allergies: req.profile.allergies || [],
      conditions: req.profile.conditions || [],
    };
    if (mode === "pre_visit") {
      const symptomsSnap = await profileSub(req.user.uid, req.profileId, "symptoms")
        .orderBy("recordedAt", "desc")
        .limit(15)
        .get();
      context.symptoms = symptomsSnap.docs.map((d) => ({
        date: d.data().recordedAt,
        label: d.data().label,
        severity: d.data().severity,
        duration: d.data().duration,
        notes: d.data().notes,
      }));
    } else {
      const [summarySnap, medsSnap] = await Promise.all([
        profileSub(req.user.uid, req.profileId, "visitSummaries")
          .orderBy("createdAt", "desc")
          .limit(1)
          .get(),
        profileSub(req.user.uid, req.profileId, "medications")
          .where("active", "==", true)
          .limit(20)
          .get(),
      ]);
      context.latestSummary = summarySnap.empty ? null : summarySnap.docs[0].data().patientLocalized || summarySnap.docs[0].data().clinicalEn;
      context.activeMedications = medsSnap.docs.map((d) => ({
        brandName: d.data().brandName,
        strength: d.data().strength,
        schedule: d.data().schedule,
        foodRule: d.data().foodRule,
      }));
    }

    const aiResult = await chatWithAI({ message, mode, lang, context, history });
    const now = Date.now();
    const userMsg = { mode, role: "user", content: message, lang, createdAt: new Date(now).toISOString() };
    const botMsg = { mode, role: "assistant", content: aiResult.response, lang, createdAt: new Date(now + 1).toISOString() };

    const [uRef, bRef] = await Promise.all([col.add(userMsg), col.add(botMsg)]);
    res.json({
      success: true,
      userMessage: { id: uRef.id, ...userMsg },
      assistantMessage: { id: bRef.id, ...botMsg },
    });
  } catch (err) {
    console.error("Error in chat:", err.message);
    res.status(err.status || 502).json({ error: err.message || "Chat service failed" });
  }
});

export default router;
