/**
 * Deterministic Medication Safety & Diff Engine.
 * Zero LLM guesswork: duplicate active ingredients & visit-to-visit diffs are computed locally.
 * Optional RxNorm normalization & openFDA Drug Label warning snippets use live public APIs
 * (note: NLM discontinued the RxNav Drug Interaction API on Jan 2, 2024).
 */

import axios from "axios";

const RXNORM_BASE = "https://rxnav.nlm.nih.gov/REST";
const OPENFDA_LABEL_URL = "https://api.fda.gov/drug/label.json";
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const INGREDIENT_ALIASES = {
  paracetamol: "acetaminophen",
  "apap": "acetaminophen",
  "vitamin d3": "cholecalciferol",
  "vit d3": "cholecalciferol",
  "vit b12": "cyanocobalamin",
  "folic acid": "folate",
  "amoxycillin": "amoxicillin",
  "clavulanate": "clavulanic acid",
  "salbutamol": "albuterol",
  "adrenaline": "epinephrine",
};

export function normalizeIngredient(name) {
  const cleaned = String(name || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  if (!cleaned) return "";
  return INGREDIENT_ALIASES[cleaned] || cleaned;
}

export function normalizeBrandKey(name) {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function scheduleKey(schedule = {}, asNeeded = false) {
  if (asNeeded) return "as_needed";
  const slots = [];
  if (schedule.morning) slots.push("morning");
  if (schedule.afternoon) slots.push("afternoon");
  if (schedule.evening) slots.push("evening");
  if (schedule.bedtime) slots.push("bedtime");
  return slots.sort().join(",") || "unspecified";
}

/**
 * Detect when two or more active medications share the same generic active ingredient.
 * Example: Dolo-650 + Crocin Advance -> both contain acetaminophen (paracetamol).
 */
export function findDuplicateIngredients(medications = []) {
  const byIngredient = new Map();

  for (const med of medications) {
    if (med.active === false) continue;
    const rawIngredients = Array.isArray(med.genericIngredients) ? med.genericIngredients : [];
    const seenForMed = new Set();
    for (const raw of rawIngredients) {
      const norm = normalizeIngredient(raw);
      if (!norm || seenForMed.has(norm)) continue;
      seenForMed.add(norm);
      if (!byIngredient.has(norm)) byIngredient.set(norm, []);
      byIngredient.get(norm).push({
        id: med.id || null,
        brandName: med.brandName,
        strength: med.strength || "",
      });
    }
  }

  const duplicates = [];
  for (const [ingredient, meds] of byIngredient.entries()) {
    if (meds.length >= 2) {
      duplicates.push({
        type: "duplicate_ingredient",
        severity: "warning",
        ingredient,
        medications: meds,
        message: `Multiple active medicines contain "${ingredient}" (${meds.map((m) => m.brandName).join(", ")}). Confirm with your doctor or pharmacist to avoid accidental double dosing.`,
      });
    }
  }
  return duplicates;
}

/**
 * Compute deterministic visit-to-visit differences between existing active meds and incoming meds.
 */
export function diffMedications(existingActive = [], incomingMeds = []) {
  const existingByKey = new Map();
  for (const med of existingActive) {
    const key = normalizeBrandKey(med.brandName);
    if (key) existingByKey.set(key, med);
  }

  const diffs = [];
  const matchedExistingKeys = new Set();

  for (const next of incomingMeds) {
    const key = normalizeBrandKey(next.brandName);
    if (!key) continue;

    // Also try matching by identical single generic ingredient set if brand name changed
    let prev = existingByKey.get(key);
    let prevKey = prev ? key : null;

    if (!prev && Array.isArray(next.genericIngredients) && next.genericIngredients.length > 0) {
      const nextIngKey = next.genericIngredients.map(normalizeIngredient).filter(Boolean).sort().join("+");
      for (const [eKey, eMed] of existingByKey.entries()) {
        if (matchedExistingKeys.has(eKey)) continue;
        const prevIngKey = (eMed.genericIngredients || []).map(normalizeIngredient).filter(Boolean).sort().join("+");
        if (prevIngKey && prevIngKey === nextIngKey) {
          prev = eMed;
          prevKey = eKey;
          break;
        }
      }
    }

    if (!prev) {
      diffs.push({
        changeType: "added",
        brandName: next.brandName,
        strength: next.strength || "",
        summary: `New medicine: ${next.brandName}${next.strength ? ` (${next.strength})` : ""}`,
      });
      continue;
    }

    matchedExistingKeys.add(prevKey);
    const changes = [];
    const prevStrength = String(prev.strength || "").trim().toLowerCase();
    const nextStrength = String(next.strength || "").trim().toLowerCase();
    if (prevStrength && nextStrength && prevStrength !== nextStrength) {
      changes.push(`strength ${prev.strength} -> ${next.strength}`);
    }

    const prevSched = scheduleKey(prev.schedule, prev.asNeeded);
    const nextSched = scheduleKey(next.schedule, next.asNeeded);
    if (prevSched !== nextSched) {
      changes.push(`timing ${prevSched.replace(/_/g, " ")} -> ${nextSched.replace(/_/g, " ")}`);
    }

    if (changes.length > 0) {
      diffs.push({
        changeType: "changed",
        brandName: next.brandName,
        previousBrandName: prev.brandName,
        previousMedId: prev.id || null,
        summary: `${next.brandName}: ${changes.join("; ")}`,
      });
    } else {
      diffs.push({
        changeType: "unchanged",
        brandName: next.brandName,
        previousMedId: prev.id || null,
        summary: `${next.brandName}: continued unchanged`,
      });
    }
  }

  return diffs;
}

/**
 * Look up normalized RxCUI and openFDA drug label warning snippets for a generic ingredient.
 * Results are cached in Firestore `drugCache` when `db` is provided.
 */
export async function lookupIngredientLabel(rawIngredient, db = null) {
  const ingredient = normalizeIngredient(rawIngredient);
  if (!ingredient) return null;

  const cacheKey = ingredient.replace(/[^a-z0-9]+/g, "_").slice(0, 100);
  if (db) {
    try {
      const snap = await db.collection("drugCache").doc(cacheKey).get();
      if (snap.exists) {
        const cached = snap.data();
        if (cached?.fetchedAt && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
          return cached.result;
        }
      }
    } catch (err) {
      console.warn("drugCache read skipped:", err.message);
    }
  }

  const result = {
    ingredient,
    rxcui: null,
    boxedWarning: null,
    interactionExcerpt: null,
    source: "US RxNorm / openFDA Drug Label API",
  };

  try {
    const rxResp = await axios.get(`${RXNORM_BASE}/rxcui.json`, {
      params: { name: ingredient, search: 1 },
      timeout: 6000,
    });
    result.rxcui = rxResp.data?.idGroup?.rxnormId?.[0] || null;
  } catch {
    // Non-fatal
  }

  try {
    const params = {
      search: `openfda.generic_name:"${ingredient}"`,
      limit: 1,
    };
    if (process.env.OPENFDA_API_KEY?.trim()) {
      params.api_key = process.env.OPENFDA_API_KEY.trim();
    }
    const fdaResp = await axios.get(OPENFDA_LABEL_URL, { params, timeout: 7000 });
    const label = fdaResp.data?.results?.[0];
    if (label) {
      const boxed = Array.isArray(label.boxed_warning) ? label.boxed_warning[0] : null;
      const interactions = Array.isArray(label.drug_interactions) ? label.drug_interactions[0] : null;
      if (boxed) result.boxedWarning = String(boxed).replace(/\s+/g, " ").trim().slice(0, 380);
      if (interactions) result.interactionExcerpt = String(interactions).replace(/\s+/g, " ").trim().slice(0, 420);
    }
  } catch {
    // 404 or timeout from openFDA is non-fatal
  }

  if (db) {
    try {
      await db.collection("drugCache").doc(cacheKey).set({
        result,
        fetchedAt: Date.now(),
      });
    } catch (err) {
      console.warn("drugCache write skipped:", err.message);
    }
  }

  return result;
}

/**
 * Scan active medications' openFDA label excerpts for mentions of OTHER active generic ingredients.
 * Clearly labeled as label-excerpt reference (NOT a clinical DDI clearance).
 */
export async function checkCrossIngredientWarnings(activeMeds = [], db = null) {
  const uniqueIngredients = [];
  const seen = new Set();

  for (const med of activeMeds) {
    if (med.active === false) continue;
    for (const raw of med.genericIngredients || []) {
      const norm = normalizeIngredient(raw);
      if (norm && !seen.has(norm)) {
        seen.add(norm);
        uniqueIngredients.push(norm);
      }
    }
  }

  const labelWarnings = [];
  const labelInfo = [];

  // Cap live lookups to 8 unique ingredients per check to keep requests snappy
  const targets = uniqueIngredients.slice(0, 8);
  const lookups = await Promise.all(targets.map((ing) => lookupIngredientLabel(ing, db)));

  for (const info of lookups) {
    if (!info) continue;
    labelInfo.push(info);

    if (info.boxedWarning) {
      labelWarnings.push({
        type: "boxed_warning",
        severity: "caution",
        ingredient: info.ingredient,
        message: `FDA boxed warning on label for "${info.ingredient}": ${info.boxedWarning}`,
        source: info.source,
      });
    }

    if (info.interactionExcerpt) {
      const lowerExcerpt = info.interactionExcerpt.toLowerCase();
      for (const other of uniqueIngredients) {
        if (other === info.ingredient || other.length < 4) continue;
        if (lowerExcerpt.includes(other)) {
          labelWarnings.push({
            type: "label_mention",
            severity: "warning",
            ingredients: [info.ingredient, other],
            message: `The US FDA drug label for "${info.ingredient}" mentions "${other}" in its drug interactions section. Ask your doctor or pharmacist to confirm safety.`,
            excerpt: info.interactionExcerpt,
            source: info.source,
          });
        }
      }
    }
  }

  return { labelWarnings, labelInfo };
}
