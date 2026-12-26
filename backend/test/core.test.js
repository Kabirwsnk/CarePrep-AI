import test from "node:test";
import assert from "node:assert/strict";
import {
  diffMedications,
  findDuplicateIngredients,
  normalizeIngredient,
} from "../src/services/medSafety.js";
import {
  buildContentDisposition,
  matchesMagicBytes,
  sanitizeFileName,
} from "../src/services/fileValidation.js";
import { hashShareToken } from "../src/routes/briefs.js";
import {
  deleteFileQuietly,
  readFileBuffer,
  resolveStorageMode,
  saveFile,
} from "../src/services/fileStorage.js";
import { generateQrMatrix, rsEncode } from "../../frontend/src/utils/qrCode.js";

test("normalizeIngredient maps Indian aliases to canonical US generics", () => {
  assert.equal(normalizeIngredient("Paracetamol"), "acetaminophen");
  assert.equal(normalizeIngredient("  VIT D3  "), "cholecalciferol");
  assert.equal(normalizeIngredient("amoxycillin"), "amoxicillin");
});

test("findDuplicateIngredients flags Dolo-650 + Crocin Advance overlap", () => {
  const meds = [
    { id: "1", brandName: "Dolo-650", genericIngredients: ["paracetamol"], strength: "650 mg", active: true },
    { id: "2", brandName: "Crocin Advance", genericIngredients: ["acetaminophen"], strength: "500 mg", active: true },
    { id: "3", brandName: "Pan-D", genericIngredients: ["pantoprazole", "domperidone"], active: true },
    { id: "4", brandName: "Old Calpol", genericIngredients: ["paracetamol"], active: false },
  ];
  const flags = findDuplicateIngredients(meds);
  assert.equal(flags.length, 1);
  assert.equal(flags[0].ingredient, "acetaminophen");
  assert.equal(flags[0].medications.length, 2);
});

test("diffMedications detects added, strength changed, timing changed, and unchanged", () => {
  const existing = [
    { id: "m1", brandName: "Pan-D", genericIngredients: ["pantoprazole", "domperidone"], strength: "40 mg", schedule: { morning: true } },
    { id: "m2", brandName: "Telma", genericIngredients: ["telmisartan"], strength: "20 mg", schedule: { morning: true } },
    { id: "m3", brandName: "Metformin", genericIngredients: ["metformin"], strength: "500 mg", schedule: { morning: true, evening: true } },
  ];
  const incoming = [
    { brandName: "Pan-D", genericIngredients: ["pantoprazole", "domperidone"], strength: "40 mg", schedule: { morning: true } },
    { brandName: "Telma", genericIngredients: ["telmisartan"], strength: "40 mg", schedule: { morning: true } },
    { brandName: "Metformin", genericIngredients: ["metformin"], strength: "500 mg", schedule: { morning: true } },
    { brandName: "Augmentin 625", genericIngredients: ["amoxicillin", "clavulanic acid"], strength: "625 mg", schedule: { morning: true, evening: true } },
  ];
  const diffs = diffMedications(existing, incoming);
  const byName = Object.fromEntries(diffs.map((d) => [d.brandName, d.changeType]));
  assert.equal(byName["Pan-D"], "unchanged");
  assert.equal(byName["Telma"], "changed");
  assert.equal(byName["Metformin"], "changed");
  assert.equal(byName["Augmentin 625"], "added");
});

test("matchesMagicBytes validates PDF/JPEG/PNG headers and rejects spoofed files", () => {
  assert.equal(matchesMagicBytes(Buffer.from("%PDF-1.7 sample bytes"), "application/pdf"), true);
  assert.equal(matchesMagicBytes(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]), "image/jpeg"), true);
  assert.equal(matchesMagicBytes(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]), "image/png"), true);
  assert.equal(matchesMagicBytes(Buffer.from("MZ fake exe content"), "application/pdf"), false);
  assert.equal(matchesMagicBytes(Buffer.from("not an image"), "image/png"), false);
});

test("sanitizeFileName & Content-Disposition block CRLF/quote injection", () => {
  const nasty = 'rx"\r\nX-Injected: true/../../etc.pdf';
  const safe = sanitizeFileName(nasty);
  assert.ok(!safe.includes("\r") && !safe.includes("\n") && !safe.includes('"') && !safe.includes("/"));
  const header = buildContentDisposition(nasty);
  assert.ok(!header.includes("\r") && !header.includes("\n"));
});

test("hashShareToken returns stable 64-char SHA-256 hex digest", () => {
  const h1 = hashShareToken("secret-token-123");
  const h2 = hashShareToken("secret-token-123");
  const h3 = hashShareToken("different-token");
  assert.equal(h1.length, 64);
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
});

test("QR encoder produces valid sized matrices with finder & timing patterns", () => {
  const sampleUrl = "https://careprep-ai.web.app/share/AbCdEfGhIjKlMnOpQrStUvWxYz012345";
  const matrix = generateQrMatrix(sampleUrl);
  assert.ok(matrix);
  const n = matrix.length;
  // 64-byte URL fits in Version 4-L (33x33)
  assert.equal(n, 33);
  // Top-left finder corners are dark
  assert.equal(matrix[0][0], true);
  assert.equal(matrix[0][6], true);
  assert.equal(matrix[6][0], true);
  assert.equal(matrix[3][3], true);
  // Dark module invariant
  assert.equal(matrix[n - 8][8], true);
  // RS encoder output length matches ecCount
  const ec = rsEncode(new Uint8Array([1, 2, 3, 4]), 7);
  assert.equal(ec.length, 7);
  // Strings > 134 bytes return null gracefully
  assert.equal(generateQrMatrix("x".repeat(150)), null);
});

test("fileStorage local roundtrip works and blocks path traversal", async () => {
  const prevMode = process.env.STORAGE_MODE;
  process.env.STORAGE_MODE = "local";
  try {
    assert.equal(resolveStorageMode(), "local");
    const key = "users/test_user/profiles/p1/documents/sample.pdf";
    const bytes = Buffer.from("%PDF-1.7 test");
    await saveFile(key, bytes, "application/pdf");
    const loaded = await readFileBuffer(key);
    assert.deepEqual(loaded, bytes);
    await deleteFileQuietly(key);
    await assert.rejects(() => saveFile("../escape.pdf", bytes, "application/pdf"), /Invalid storage path/);
  } finally {
    if (prevMode === undefined) delete process.env.STORAGE_MODE;
    else process.env.STORAGE_MODE = prevMode;
  }
});
