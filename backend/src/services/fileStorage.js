/**
 * Unified File Storage Adapter for CarePrep AI Backend.
 * Supports:
 *   - "supabase" (recommended free tier, no credit card, persistent across Render restarts)
 *   - "local"    (instant zero-signup disk storage for local development)
 *   - "firebase" (optional if Firebase Blaze plan is enabled)
 */

import fs from "fs";
import path from "path";
import axios from "axios";
import { bucket as firebaseBucket } from "../config/firebaseAdmin.js";

const LOCAL_ROOT = path.resolve(process.cwd(), "uploads");

export function resolveStorageMode() {
  const explicit = (process.env.STORAGE_MODE || "").trim().toLowerCase();
  if (["supabase", "local", "firebase"].includes(explicit)) return explicit;
  if (process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return "supabase";
  }
  if (process.env.FIREBASE_STORAGE_BUCKET?.trim() && firebaseBucket) {
    return "firebase";
  }
  return "local";
}

function assertSafeKey(storagePath) {
  const normalized = String(storagePath || "").replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized || normalized.includes("..")) {
    throw new Error("Invalid storage path");
  }
  return normalized;
}

function localFilePath(storagePath) {
  const safe = assertSafeKey(storagePath);
  const full = path.resolve(LOCAL_ROOT, safe);
  if (!full.startsWith(LOCAL_ROOT + path.sep)) {
    throw new Error("Invalid storage path");
  }
  return full;
}

function supabaseConfig() {
  const url = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const bucket = (process.env.SUPABASE_STORAGE_BUCKET || "medical-docs").trim();
  if (!url || !key) {
    const err = new Error("Supabase Storage is not configured (set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY)");
    err.status = 503;
    throw err;
  }
  return { url, key, bucket };
}

function encodeStoragePath(storagePath) {
  return assertSafeKey(storagePath)
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export async function saveFile(storagePath, buffer, contentType) {
  const mode = resolveStorageMode();
  const key = assertSafeKey(storagePath);

  if (mode === "supabase") {
    const { url, key: serviceKey, bucket } = supabaseConfig();
    await axios.post(
      `${url}/storage/v1/object/${encodeURIComponent(bucket)}/${encodeStoragePath(key)}`,
      buffer,
      {
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
          "Content-Type": contentType,
          "x-upsert": "true",
        },
        maxBodyLength: 15 * 1024 * 1024,
        timeout: 30_000,
      }
    );
    return { mode, storagePath: key };
  }

  if (mode === "firebase") {
    if (!firebaseBucket) {
      const err = new Error("Firebase Storage bucket is not configured");
      err.status = 503;
      throw err;
    }
    await firebaseBucket.file(key).save(buffer, {
      contentType,
      resumable: false,
      metadata: { cacheControl: "private, max-age=0, no-store" },
    });
    return { mode, storagePath: key };
  }

  // Local disk mode (development)
  const fullPath = localFilePath(key);
  await fs.promises.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.promises.writeFile(fullPath, buffer);
  return { mode, storagePath: key };
}

export async function readFileBuffer(storagePath) {
  const mode = resolveStorageMode();
  const key = assertSafeKey(storagePath);

  if (mode === "supabase") {
    const { url, key: serviceKey, bucket } = supabaseConfig();
    const resp = await axios.get(
      `${url}/storage/v1/object/authenticated/${encodeURIComponent(bucket)}/${encodeStoragePath(key)}`,
      {
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
        },
        responseType: "arraybuffer",
        timeout: 30_000,
      }
    );
    return Buffer.from(resp.data);
  }

  if (mode === "firebase") {
    if (!firebaseBucket) {
      const err = new Error("Firebase Storage bucket is not configured");
      err.status = 503;
      throw err;
    }
    const [buffer] = await firebaseBucket.file(key).download();
    return buffer;
  }

  const fullPath = localFilePath(key);
  if (!fs.existsSync(fullPath)) {
    const err = new Error("File not found in storage");
    err.status = 404;
    throw err;
  }
  return fs.promises.readFile(fullPath);
}

export async function deleteFileQuietly(storagePath) {
  if (!storagePath) return;
  try {
    const mode = resolveStorageMode();
    const key = assertSafeKey(storagePath);

    if (mode === "supabase") {
      const { url, key: serviceKey, bucket } = supabaseConfig();
      await axios.delete(
        `${url}/storage/v1/object/${encodeURIComponent(bucket)}/${encodeStoragePath(key)}`,
        {
          headers: {
            Authorization: `Bearer ${serviceKey}`,
            apikey: serviceKey,
          },
          timeout: 15_000,
        }
      );
      return;
    }

    if (mode === "firebase") {
      if (firebaseBucket) {
        await firebaseBucket.file(key).delete({ ignoreNotFound: true });
      }
      return;
    }

    const fullPath = localFilePath(key);
    if (fs.existsSync(fullPath)) {
      await fs.promises.unlink(fullPath);
    }
  } catch (err) {
    console.warn("Storage delete failed for", storagePath, ":", err.message);
  }
}

export function isStorageConfigured() {
  const mode = resolveStorageMode();
  if (mode === "supabase") {
    return Boolean(process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
  }
  if (mode === "firebase") {
    return Boolean(firebaseBucket);
  }
  return true;
}
