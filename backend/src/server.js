import dotenv from "dotenv";
dotenv.config();

import express from "express";
import cors from "cors";
import { db, isFirebaseReady } from "./config/firebaseAdmin.js";
import { createRateLimiter, securityHeaders } from "./middleware/security.js";
import { resolveStorageMode } from "./services/fileStorage.js";
import authRoutes from "./routes/auth.js";
import profilesRoutes from "./routes/profiles.js";
import symptomsRoutes from "./routes/symptoms.js";
import documentsRoutes from "./routes/documents.js";
import visitSummariesRoutes from "./routes/visitSummaries.js";
import medicationsRoutes from "./routes/medications.js";
import briefsRoutes from "./routes/briefs.js";
import chatRoutes from "./routes/chat.js";
import publicShareRoutes from "./routes/publicShare.js";

const app = express();
const PORT = Number(process.env.PORT) || 3001;

app.disable("x-powered-by");
app.use(securityHeaders);

const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:3000",
  "https://careprep-ai.web.app",
  "https://careprep-ai-frontend.vercel.app",
  process.env.FRONTEND_URL,
]
  .filter(Boolean)
  .map((o) => o.replace(/\/+$/, ""));

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin.replace(/\/+$/, ""))) {
        return callback(null, true);
      }
      // Clean CORS rejection without throwing a 500 stack trace
      return callback(null, false);
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    credentials: true,
    optionsSuccessStatus: 200,
  })
);

app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true, limit: "2mb" }));
app.use(createRateLimiter({ windowMs: 60_000, max: 120 }));

app.use((req, _res, next) => {
  console.log(`${new Date().toISOString()} ${req.method} ${req.path}`);
  next();
});

// Health check
app.get("/health", async (_req, res) => {
  const firebaseReady = isFirebaseReady();
  if (!firebaseReady || !db) {
    return res.status(503).json({
      status: "unhealthy",
      firebaseReady: false,
      timestamp: new Date().toISOString(),
    });
  }

  try {
    await db.collection("_health").doc("check").get();
    res.json({
      status: "healthy",
      version: "2.0.0",
      firebaseReady: true,
      storageMode: resolveStorageMode(),
      aiServiceConfigured: Boolean(process.env.AI_SERVICE_URL),
      serviceAuthConfigured: Boolean(process.env.AI_SERVICE_SECRET),
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error("Health check error:", err.message);
    res.status(503).json({
      status: "unhealthy",
      firebaseReady: true,
      timestamp: new Date().toISOString(),
    });
  }
});

// Public zero-login doctor brief share endpoint
app.use("/share", publicShareRoutes);

// Authenticated routes
app.use("/auth", authRoutes);
app.use("/profiles", profilesRoutes);
app.use("/profiles/:profileId/symptoms", symptomsRoutes);
app.use("/profiles/:profileId/documents", documentsRoutes);
app.use("/profiles/:profileId/visit-summaries", visitSummariesRoutes);
app.use("/profiles/:profileId/medications", medicationsRoutes);
app.use("/profiles/:profileId/briefs", briefsRoutes);
app.use("/profiles/:profileId/chat", chatRoutes);

// 404 handler
app.use((_req, res) => {
  res.status(404).json({ error: "Route not found" });
});

// Global error handler (no raw internals leaked in production)
app.use((err, _req, res, _next) => {
  console.error("Unhandled backend error:", err.message);
  const status = err.status || 500;
  const isDev = process.env.NODE_ENV === "development";
  res.status(status).json({
    error: isDev || status < 500 ? err.message : "Internal server error",
  });
});

// Only listen when run directly (allows importing `app` in tests)
const isMain = process.argv[1] && process.argv[1].endsWith("server.js");
if (isMain) {
  app.listen(PORT, () => {
    console.log(`CarePrep AI Backend v2 running on http://localhost:${PORT}`);
  });
}

export default app;
