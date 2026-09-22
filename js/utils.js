// ---------- Time helpers ----------
// All internal times are represented as minutes-since-midnight (0-1439) for a given date,
// or as full JS Date objects when we need an actual calendar date.

export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const DAY_NAMES_FULL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function pad2(n) {
  return String(n).padStart(2, "0");
}

// "HH:MM" (24h) -> minutes since midnight
export function hmToMinutes(hm) {
  const [h, m] = hm.split(":").map(Number);
  return h * 60 + m;
}

export function minutesToHm(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${pad2(h)}:${pad2(m)}`;
}

// minutes since midnight -> "4:00 PM"
export function minutesToLabel(mins) {
  let h = Math.floor(mins / 60);
  const m = mins % 60;
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12;
  if (h === 0) h = 12;
  return m === 0 ? `${h} ${ampm}` : `${h}:${pad2(m)} ${ampm}`;
}

export function rangeLabel(startMin, endMin) {
  return `${minutesToLabel(startMin)} – ${minutesToLabel(endMin)}`;
}

export function durationLabel(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}.${Math.round((m / 60) * 10)}h`;
}

// Returns a NEW Date at local midnight for the given date
export function dateOnly(d) {
  const nd = new Date(d);
  nd.setHours(0, 0, 0, 0);
  return nd;
}

export function addDays(d, n) {
  const nd = new Date(d);
  nd.setDate(nd.getDate() + n);
  return nd;
}

export function dateKey(d) {
  const nd = dateOnly(d);
  return `${nd.getFullYear()}-${pad2(nd.getMonth() + 1)}-${pad2(nd.getDate())}`;
}

export function isSameDate(a, b) {
  return dateKey(a) === dateKey(b);
}

export function startOfWeek(d) {
  // Week starts Sunday
  const nd = dateOnly(d);
  nd.setDate(nd.getDate() - nd.getDay());
  return nd;
}

export function formatFullDate(d) {
  return d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
}

export function formatShortDate(d) {
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function daysUntil(targetDate, fromDate) {
  const a = dateOnly(fromDate).getTime();
  const b = dateOnly(targetDate).getTime();
  return Math.round((b - a) / 86400000);
}

export function uid(prefix = "id") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

// Next date on/after `fromDate` that falls on `weekday` (0=Sun..6=Sat).
// Used for recurring tasks — "the next Friday from here", inclusive of today.
export function nextOccurrence(fromDate, weekday) {
  const from = dateOnly(fromDate);
  const diff = (weekday - from.getDay() + 7) % 7;
  return addDays(from, diff);
}
