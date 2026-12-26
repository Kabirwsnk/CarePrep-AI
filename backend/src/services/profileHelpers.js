import { db } from "../config/firebaseAdmin.js";
import { deleteFileQuietly } from "./fileStorage.js";

export function profileRef(uid, profileId) {
  return db.collection("users").doc(uid).collection("profiles").doc(profileId);
}

export function profileSub(uid, profileId, subcollection) {
  return profileRef(uid, profileId).collection(subcollection);
}

/**
 * Middleware: verifies :profileId exists under req.user.uid and attaches req.profile.
 */
export async function requireProfile(req, res, next) {
  try {
    const { profileId } = req.params;
    if (!profileId || profileId.length > 100) {
      return res.status(400).json({ error: "Invalid profile ID" });
    }
    const snap = await profileRef(req.user.uid, profileId).get();
    if (!snap.exists) {
      return res.status(404).json({ error: "Profile not found" });
    }
    req.profileId = profileId;
    req.profile = { id: snap.id, ...snap.data() };
    next();
  } catch (err) {
    console.error("Error loading profile:", err.message);
    res.status(500).json({ error: "Failed to load profile" });
  }
}

export async function deleteStorageFileQuietly(storagePath) {
  await deleteFileQuietly(storagePath);
}

export async function deleteCollectionDocs(collectionRef, batchSize = 100) {
  let snap = await collectionRef.limit(batchSize).get();
  while (!snap.empty) {
    const batch = db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    if (snap.size < batchSize) break;
    snap = await collectionRef.limit(batchSize).get();
  }
}
