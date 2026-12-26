import admin from "firebase-admin";
import dotenv from "dotenv";

dotenv.config();

let firebaseInitialized = false;

if (!admin.apps.length) {
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  let privateKey = process.env.FIREBASE_PRIVATE_KEY;
  const storageBucket =
    process.env.FIREBASE_STORAGE_BUCKET?.trim() ||
    (projectId ? `${projectId}.appspot.com` : undefined);

  if (privateKey) {
    privateKey = privateKey.replace(/\\n/g, "\n").trim();
    if (!privateKey.includes("-----BEGIN PRIVATE KEY-----")) {
      console.warn("Warning: FIREBASE_PRIVATE_KEY is missing standard PEM header");
    }
  }

  if (!projectId || !clientEmail || !privateKey) {
    console.error("Firebase environment variables missing or incomplete:");
    console.error("  FIREBASE_PROJECT_ID:", projectId ? "set" : "missing");
    console.error("  FIREBASE_CLIENT_EMAIL:", clientEmail ? "set" : "missing");
    console.error("  FIREBASE_PRIVATE_KEY:", privateKey ? "set" : "missing");
  } else {
    try {
      admin.initializeApp({
        credential: admin.credential.cert({
          projectId,
          clientEmail,
          privateKey,
        }),
        storageBucket,
      });
      firebaseInitialized = true;
      console.log("Firebase Admin initialized successfully");
    } catch (initError) {
      console.error("Firebase Admin initialization failed:", initError.message);
    }
  }
} else {
  firebaseInitialized = true;
}

export function isFirebaseReady() {
  return firebaseInitialized && admin.apps.length > 0;
}

const auth = isFirebaseReady() ? admin.auth() : null;
const db = isFirebaseReady() ? admin.firestore() : null;
const bucket = isFirebaseReady() ? admin.storage().bucket() : null;

export { auth, db, bucket };
export default admin;
