import express from "express";
import multer from "multer";
import { v4 as uuidv4 } from "uuid";
import { db } from "../config/firebaseAdmin.js";
import { verifyToken, checkFirebase } from "../middleware/authMiddleware.js";
import { createRateLimiter } from "../middleware/security.js";
import { extractDocument } from "../services/aiClient.js";
import {
  isStorageConfigured,
  readFileBuffer,
  resolveStorageMode,
  saveFile,
} from "../services/fileStorage.js";
import {
  ALLOWED_MIME_TYPES,
  MAX_UPLOAD_BYTES,
  buildContentDisposition,
  extensionForMime,
  matchesMagicBytes,
  sanitizeFileName,
} from "../services/fileValidation.js";
import {
  deleteStorageFileQuietly,
  profileSub,
  requireProfile,
} from "../services/profileHelpers.js";

const router = express.Router({ mergeParams: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Only PDF, JPG, and PNG files are allowed"));
    }
  },
});

const extractLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 12,
  message: "Too many document scans in one minute. Please wait briefly.",
});

router.use(verifyToken, checkFirebase, requireProfile);

// GET /profiles/:profileId/documents
router.get("/", async (req, res) => {
  try {
    const snap = await profileSub(req.user.uid, req.profileId, "documents")
      .orderBy("createdAt", "desc")
      .limit(100)
      .get();

    const documents = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        fileName: data.fileName,
        fileType: data.fileType,
        fileSize: data.fileSize,
        docKind: data.docKind || "other",
        status: data.status || "uploaded",
        summaryId: data.summaryId || null,
        errorMessage: data.errorMessage || null,
        createdAt: data.createdAt,
      };
    });
    res.json({ documents });
  } catch (err) {
    console.error("Error listing documents:", err.message);
    res.status(500).json({ error: "Failed to load documents" });
  }
});

// POST /profiles/:profileId/documents - upload PDF/JPG/PNG to Firebase Storage
router.post(
  "/",
  (req, res, next) => {
    upload.single("file")(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return res.status(400).json({ error: "File exceeds 10 MB limit" });
        }
        return res.status(400).json({ error: `Upload error: ${err.message}` });
      }
      if (err) {
        return res.status(400).json({ error: err.message });
      }
      next();
    });
  },
  async (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: "No file uploaded" });
    }
    if (!isStorageConfigured()) {
      return res.status(503).json({ error: "File storage is not configured" });
    }

    const mimeType = req.file.mimetype;
    if (!matchesMagicBytes(req.file.buffer, mimeType)) {
      return res.status(400).json({
        error: "File contents do not match the file type. Please upload a valid PDF, JPG, or PNG.",
      });
    }

    const fileId = uuidv4();
    const ext = extensionForMime(mimeType);
    const safeName = sanitizeFileName(req.file.originalname);
    const storagePath = `users/${req.user.uid}/profiles/${req.profileId}/documents/${fileId}${ext}`;

    try {
      await saveFile(storagePath, req.file.buffer, mimeType);

      const docData = {
        fileId,
        fileName: safeName,
        fileType: mimeType,
        fileSize: req.file.size,
        storagePath,
        storageMode: resolveStorageMode(),
        docKind: "other",
        status: "uploaded",
        summaryId: null,
        errorMessage: null,
        createdAt: new Date().toISOString(),
      };

      const ref = await profileSub(req.user.uid, req.profileId, "documents").add(docData);
      res.status(201).json({
        success: true,
        document: {
          id: ref.id,
          fileName: docData.fileName,
          fileType: docData.fileType,
          fileSize: docData.fileSize,
          docKind: docData.docKind,
          status: docData.status,
          summaryId: null,
          createdAt: docData.createdAt,
        },
      });
    } catch (err) {
      // Clean up orphaned Storage object if Firestore save failed
      await deleteStorageFileQuietly(storagePath);
      console.error("Error uploading document:", err.message);
      res.status(500).json({ error: "Failed to upload document" });
    }
  }
);

// GET /profiles/:profileId/documents/:docId/file - authorized streaming proxy
router.get("/:docId/file", async (req, res) => {
  try {
    const snap = await profileSub(req.user.uid, req.profileId, "documents").doc(req.params.docId).get();
    if (!snap.exists) {
      return res.status(404).json({ error: "Document not found" });
    }
    const data = snap.data();
    const buffer = await readFileBuffer(data.storagePath);

    res.setHeader("Content-Type", data.fileType);
    res.setHeader("Content-Disposition", buildContentDisposition(data.fileName));
    res.setHeader("Cache-Control", "private, max-age=300");
    res.send(buffer);
  } catch (err) {
    if (err.status === 404 || err.response?.status === 404 || err.response?.status === 400) {
      return res.status(404).json({ error: "File not found in storage" });
    }
    console.error("Error streaming document file:", err.message);
    res.status(500).json({ error: "Failed to serve file" });
  }
});

// POST /profiles/:profileId/documents/:docId/extract - extract structured JSON via Gemini Vision
router.post("/:docId/extract", extractLimiter, async (req, res) => {
  const docRef = profileSub(req.user.uid, req.profileId, "documents").doc(req.params.docId);
  try {
    const snap = await docRef.get();
    if (!snap.exists) {
      return res.status(404).json({ error: "Document not found" });
    }
    const docData = snap.data();
    const targetLang = ["en", "hi", "mr"].includes(req.body?.targetLang)
      ? req.body.targetLang
      : req.profile.preferredLang || "en";

    await docRef.update({ status: "extracting", errorMessage: null });

    const fileBuffer = await readFileBuffer(docData.storagePath);
    const extracted = await extractDocument({
      fileBase64: fileBuffer.toString("base64"),
      mimeType: docData.fileType,
      fileName: docData.fileName,
      targetLang,
    });

    const now = new Date().toISOString();
    const summaryData = {
      documentId: req.params.docId,
      documentName: docData.fileName,
      documentType: docData.fileType,
      status: "needs_review",
      extractionMethod: extracted.extractionMethod || "gemini_vision",
      docKind: extracted.docKind || "other",
      visitDate: extracted.visitDate || null,
      isReadable: extracted.isReadable !== false,
      readabilityNote: extracted.readabilityNote || "",
      clinicalEn: extracted.clinicalEn || { diagnosis: "", summary: "", followUps: [], redFlags: [] },
      patientLocalized: extracted.patientLocalized || { lang: targetLang, plainSummary: "", followUps: [], redFlags: [] },
      extractedMedications: extracted.medications || [],
      warnings: extracted.warnings || [],
      safetyFlags: [],
      medDiffs: [],
      confirmedAt: null,
      createdAt: now,
    };

    const summaryRef = await profileSub(req.user.uid, req.profileId, "visitSummaries").add(summaryData);

    await docRef.update({
      docKind: summaryData.docKind,
      status: "needs_review",
      summaryId: summaryRef.id,
      errorMessage: null,
      extractedAt: now,
    });

    res.json({
      success: true,
      summary: { id: summaryRef.id, ...summaryData },
    });
  } catch (err) {
    console.error("Error extracting document:", err.message);
    await docRef.update({ status: "failed", errorMessage: err.message }).catch(() => {});
    res.status(err.status || 502).json({ error: err.message || "Document extraction failed" });
  }
});

// DELETE /profiles/:profileId/documents/:docId - cascade delete file, summaries, and linked meds
router.delete("/:docId", async (req, res) => {
  try {
    const docRef = profileSub(req.user.uid, req.profileId, "documents").doc(req.params.docId);
    const snap = await docRef.get();
    if (!snap.exists) {
      return res.status(404).json({ error: "Document not found" });
    }
    const data = snap.data();

    await deleteStorageFileQuietly(data.storagePath);

    const [summariesSnap, medsSnap] = await Promise.all([
      profileSub(req.user.uid, req.profileId, "visitSummaries").where("documentId", "==", req.params.docId).get(),
      profileSub(req.user.uid, req.profileId, "medications").where("sourceDocumentId", "==", req.params.docId).get(),
    ]);

    const batch = db.batch();
    summariesSnap.docs.forEach((d) => batch.delete(d.ref));
    medsSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(docRef);
    await batch.commit();

    res.json({ success: true });
  } catch (err) {
    console.error("Error deleting document:", err.message);
    res.status(500).json({ error: "Failed to delete document" });
  }
});

export default router;
