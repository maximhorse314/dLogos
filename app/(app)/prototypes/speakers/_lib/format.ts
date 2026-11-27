const DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const INT = new Intl.NumberFormat("en-US");
const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** "2026-09-12" → "Sep 12, 2026". UTC, so the server and every browser print the same text. */
export function formatDate(iso: string): string {
  return DAY.format(new Date(`${iso}T00:00:00Z`));
}

export function formatInt(n: number): string {
  return INT.format(n);
}

/** 3000 → "50 min"; 8040 → "2 h 14 min"; 7200 → "2 h". Rounded to the minute, never "0 min". */
export function formatDuration(sec: number): string {
  const total = Math.max(1, Math.round(sec / 60));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** 3735 → "1:02:15"; 845 → "14:05"; 42 → "0:42". */
export function formatClock(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

function oneDecimal(v: number): string {
  return v >= 100 ? String(Math.round(v)) : v.toFixed(1).replace(/\.0$/, "");
}

/** Under a million in full ("$48,250"); above it short ("$1.2M", "$100M", "$7.4B"). */
export function formatUsd(n: number): string {
  if (n >= 1_000_000_000) return `$${oneDecimal(n / 1_000_000_000)}B`;
  if (n >= 1_000_000) return `$${oneDecimal(n / 1_000_000)}M`;
  return `$${INT.format(Math.round(n))}`;
}

/** The hero triad's money, short enough for a 390px column: "$96K", "$413K"; under $10,000 in full. */
export function formatUsdCompact(n: number): string {
  if (n >= 1_000_000 || n < 10_000) return formatUsd(n);
  return `$${Math.round(n / 1000)}K`;
}

/** 0 → "just now"; 4 → "4 min ago"; 150 → "2 h ago"; 4000 → "2 d ago". */
export function relativeMinutes(minutes: number): string {
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

/** 7 → "seven" up to ten; digits after. */
export function numberWord(n: number): string {
  return WORDS[n] ?? formatInt(n);
}

/** 1 → "1 show"; 1200 → "1,200 shows". */
export function plural(n: number, one: string, many: string): string {
  return `${formatInt(n)} ${n === 1 ? one : many}`;
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function youtubeWatchUrl(id: string, startSec = 0): string {
  return `https://www.youtube.com/watch?v=${id}${startSec > 0 ? `&t=${startSec}s` : ""}`;
}

/** hqdefault exists for every public video (maxresdefault does not); `object-fit: cover` crops its letterbox. */
export function youtubeThumbUrl(id: string): string {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

/** 4335 → "PT1H12M15S", for JSON-LD. */
export function isoDuration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const parts = `${h ? `${h}H` : ""}${m ? `${m}M` : ""}${s ? `${s}S` : ""}`;
  return `PT${parts || "0S"}`;
}
