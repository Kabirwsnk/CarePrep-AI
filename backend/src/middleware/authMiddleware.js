import { auth, db, isFirebaseReady } from "../config/firebaseAdmin.js";

export function checkFirebase(_req, res, next) {
  if (!isFirebaseReady() || !db || !auth) {
    return res.status(503).json({
      error: "Database service unavailable. Please check server configuration.",
    });
  }
  next();
}

export async function verifyToken(req, res, next) {
  // Check Firebase readiness BEFORE attempting token verification
  if (!isFirebaseReady() || !auth) {
    return res.status(503).json({
      error: "Authentication service unavailable. Please check server configuration.",
    });
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Missing authorization token" });
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    return res.status(401).json({ error: "Missing authorization token" });
  }

  try {
    req.user = await auth.verifyIdToken(token);
    next();
  } catch (error) {
    const isExpired = error?.code === "auth/id-token-expired";
    console.warn("Token verification failed:", error?.code || error?.message);
    return res.status(401).json({
      error: isExpired ? "Session expired. Please sign in again." : "Unauthorized: Invalid token",
    });
  }
}
