/**
 * Local date helpers (avoids UTC midnight off-by-one shifts on YYYY-MM-DD strings).
 */

export function todayLocalISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseLocalDate(isoDate) {
  if (!isoDate || typeof isoDate !== "string") return null;
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) {
    const parsed = new Date(isoDate);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function formatShortLocalDate(isoDate, lang = "en") {
  const d = parseLocalDate(isoDate);
  if (!d) return isoDate || "";
  const locale = lang === "hi" ? "hi-IN" : lang === "mr" ? "mr-IN" : "en-US";
  return d.toLocaleDateString(locale, { month: "short", day: "numeric" });
}

export function formatFullLocalDate(isoDate, lang = "en") {
  const d = parseLocalDate(isoDate);
  if (!d) return isoDate || "";
  const locale = lang === "hi" ? "hi-IN" : lang === "mr" ? "mr-IN" : "en-US";
  return d.toLocaleDateString(locale, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}
