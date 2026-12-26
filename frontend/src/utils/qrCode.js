/**
 * Minimal offline QR Code generator (Byte mode, Error Correction Level L, Versions 1-6).
 * Keeps private expiring share tokens 100% local — never sends URLs to third-party QR APIs.
 */

// GF(256) with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11d)
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return EXP[LOG[a] + LOG[b]];
}

function rsGeneratorPoly(ecCount) {
  let poly = [1];
  for (let i = 0; i < ecCount; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], EXP[i]);
    }
    poly = next;
  }
  return poly;
}

export function rsEncode(dataBytes, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < dataBytes.length; i++) {
    const factor = dataBytes[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecCount - 1] = 0;
    for (let j = 0; j < ecCount; j++) {
      rem[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return rem;
}

// Level L specs for Versions 1..6 (all single-block except V6 which has 2 blocks)
const VERSION_SPECS = {
  1: { size: 21, dataBytes: 19, ecPerBlock: 7, blocks: 1, align: [] },
  2: { size: 25, dataBytes: 34, ecPerBlock: 10, blocks: 1, align: [6, 18] },
  3: { size: 29, dataBytes: 55, ecPerBlock: 15, blocks: 1, align: [6, 22] },
  4: { size: 33, dataBytes: 80, ecPerBlock: 20, blocks: 1, align: [6, 26] },
  5: { size: 37, dataBytes: 108, ecPerBlock: 26, blocks: 1, align: [6, 30] },
  6: { size: 41, dataBytes: 136, ecPerBlock: 18, blocks: 2, align: [6, 34] },
};

function selectVersion(byteLen) {
  for (let v = 1; v <= 6; v++) {
    // 4-bit mode + 8-bit length + byteLen bytes + up to 4-bit terminator
    const capacityBytes = VERSION_SPECS[v].dataBytes;
    if (byteLen + 2 <= capacityBytes) return v;
  }
  return null;
}

function buildDataCodewords(bytes, totalDataBytes) {
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  // Mode 0100 (Byte), 8-bit count (valid for V1..V9)
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = totalDataBytes * 8;
  const term = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < term; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const out = new Uint8Array(totalDataBytes);
  let idx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    out[idx++] = byte;
  }
  const pads = [0xec, 0x11];
  let p = 0;
  while (idx < totalDataBytes) {
    out[idx++] = pads[p % 2];
    p++;
  }
  return out;
}

function interleaveWithEc(data, spec) {
  const blockSize = data.length / spec.blocks;
  const dataBlocks = [];
  const ecBlocks = [];
  for (let b = 0; b < spec.blocks; b++) {
    const slice = data.subarray(b * blockSize, (b + 1) * blockSize);
    dataBlocks.push(slice);
    ecBlocks.push(rsEncode(slice, spec.ecPerBlock));
  }
  const finalBytes = [];
  for (let i = 0; i < blockSize; i++) {
    for (let b = 0; b < spec.blocks; b++) finalBytes.push(dataBlocks[b][i]);
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) finalBytes.push(ecBlocks[b][i]);
  }
  return finalBytes;
}

function bchFormatBits(maskId) {
  // EC Level L = 01
  const data = (0b01 << 3) | maskId;
  let d = data << 10;
  const gen = 0b10100110111;
  for (let i = 14; i >= 10; i--) {
    if ((d >>> i) & 1) d ^= gen << (i - 10);
  }
  return ((data << 10) | d) ^ 0b101010000010010;
}

function placeFinder(grid, reserved, row, col) {
  for (let r = -1; r <= 7; r++) {
    for (let c = -1; c <= 7; c++) {
      const rr = row + r;
      const cc = col + c;
      if (rr < 0 || cc < 0 || rr >= grid.length || cc >= grid.length) continue;
      const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
      const isBorder = inOuter && (r === 0 || r === 6 || c === 0 || c === 6);
      const isCore = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      grid[rr][cc] = isBorder || isCore ? 1 : 0;
      reserved[rr][cc] = true;
    }
  }
}

function placeAlignment(grid, reserved, rCenter, cCenter) {
  for (let r = -2; r <= 2; r++) {
    for (let c = -2; c <= 2; c++) {
      const rr = rCenter + r;
      const cc = cCenter + c;
      if (reserved[rr][cc]) continue;
      const dark = Math.max(Math.abs(r), Math.abs(c)) !== 1;
      grid[rr][cc] = dark ? 1 : 0;
      reserved[rr][cc] = true;
    }
  }
}

function placeFormat(grid, formatBits) {
  const n = grid.length;
  const bit = (i) => (formatBits >>> i) & 1;
  // Top-left
  for (let i = 0; i <= 5; i++) grid[8][i] = bit(14 - i);
  grid[8][7] = bit(8);
  grid[8][8] = bit(7);
  grid[7][8] = bit(6);
  for (let i = 0; i <= 5; i++) grid[5 - i][8] = bit(5 - i);

  // Bottom-left & top-right
  for (let i = 0; i <= 6; i++) grid[n - 1 - i][8] = bit(14 - i);
  for (let i = 0; i <= 7; i++) grid[8][n - 8 + i] = bit(7 - i);
}

/**
 * Generates a QR Code boolean matrix (true = dark module) for UTF-8 strings up to 134 bytes.
 * Returns null if the string exceeds supported capacity.
 */
export function generateQrMatrix(text) {
  const bytes = new TextEncoder().encode(String(text || ""));
  const version = selectVersion(bytes.length);
  if (!version) return null;

  const spec = VERSION_SPECS[version];
  const n = spec.size;
  const codewords = interleaveWithEc(buildDataCodewords(bytes, spec.dataBytes), spec);

  const bits = [];
  for (const cw of codewords) {
    for (let i = 7; i >= 0; i--) bits.push((cw >>> i) & 1);
  }

  const grid = Array.from({ length: n }, () => Array(n).fill(0));
  const reserved = Array.from({ length: n }, () => Array(n).fill(false));

  placeFinder(grid, reserved, 0, 0);
  placeFinder(grid, reserved, 0, n - 7);
  placeFinder(grid, reserved, n - 7, 0);

  // Timing patterns
  for (let i = 8; i < n - 8; i++) {
    grid[6][i] = i % 2 === 0 ? 1 : 0;
    grid[i][6] = i % 2 === 0 ? 1 : 0;
    reserved[6][i] = true;
    reserved[i][6] = true;
  }

  // Alignment patterns
  if (spec.align.length >= 2) {
    const pos = spec.align[spec.align.length - 1];
    placeAlignment(grid, reserved, pos, pos);
  }

  // Reserve format info + dark module
  for (let i = 0; i < 9; i++) {
    reserved[8][i] = true;
    reserved[i][8] = true;
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][n - 1 - i] = true;
    reserved[n - 1 - i][8] = true;
  }
  grid[n - 8][8] = 1;
  reserved[n - 8][8] = true;

  // Data placement (zigzag upward/downward right-to-left) with mask 0: (r + c) % 2 === 0
  let bitIdx = 0;
  let upward = true;
  for (let col = n - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < n; step++) {
      const r = upward ? n - 1 - step : step;
      for (const c of [col, col - 1]) {
        if (reserved[r][c]) continue;
        let val = bitIdx < bits.length ? bits[bitIdx++] : 0;
        if ((r + c) % 2 === 0) val ^= 1;
        grid[r][c] = val;
      }
    }
    upward = !upward;
  }

  placeFormat(grid, bchFormatBits(0));
  return grid.map((row) => row.map((cell) => cell === 1));
}
