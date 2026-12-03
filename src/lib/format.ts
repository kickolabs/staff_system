/** Organisation default timezone (overridden by org_settings.timezone where loaded). */
export const DEFAULT_TIMEZONE = "Asia/Kolkata";

/** 01-Dec-2026 */
export function formatDate(value: string | Date, timeZone = DEFAULT_TIMEZONE): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone,
  }).formatToParts(new Date(value));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("day")}-${get("month")}-${get("year")}`;
}

/** 09:36:12 AM (seconds optional) */
export function formatTime(value: string | Date, timeZone = DEFAULT_TIMEZONE, withSeconds = false): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: withSeconds ? "2-digit" : undefined,
    hour12: true,
    timeZone,
  }).format(new Date(value));
}

export function formatDateTime(value: string | Date, timeZone = DEFAULT_TIMEZONE): string {
  return `${formatDate(value, timeZone)}, ${formatTime(value, timeZone)}`;
}

/** "5 min ago", falling back to the date after a week. */
export function formatRelative(value: string | Date, timeZone = DEFAULT_TIMEZONE): string {
  const diff = Date.now() - new Date(value).getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} d ago`;
  return formatDate(value, timeZone);
}

/** UTC offset of a timezone at a given instant, e.g. "+05:30". */
export function tzOffset(timeZone: string, at = new Date()): string {
  const name =
    new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" })
      .formatToParts(at)
      .find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const m = name.match(/GMT([+-]\d{2}):?(\d{2})?/);
  return m ? `${m[1]}:${m[2] ?? "00"}` : "+00:00";
}

/** Start of a calendar day (YYYY-MM-DD) in the org timezone, as an ISO instant. */
export function dayStartISO(date: string, timeZone = DEFAULT_TIMEZONE): string {
  return new Date(`${date}T00:00:00${tzOffset(timeZone, new Date(`${date}T12:00:00Z`))}`).toISOString();
}

/** Start of the NEXT day – use as an exclusive upper bound. */
export function nextDayStartISO(date: string, timeZone = DEFAULT_TIMEZONE): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return dayStartISO(d.toISOString().slice(0, 10), timeZone);
}

/** Wall-clock time "14:30:00" → "02:30 PM" (no timezone conversion). */
export function formatClock(t: string): string {
  const [h = 0, m = 0] = t.split(":").map(Number);
  return `${String(((h + 11) % 12) + 1).padStart(2, "0")}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** Today's calendar date (YYYY-MM-DD) in the given timezone. */
export function todayIn(timeZone = DEFAULT_TIMEZONE): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** Date-only value (YYYY-MM-DD) → 01-Dec-2026, without timezone shifts. */
export function formatDay(date: string): string {
  return formatDate(`${date}T12:00:00Z`, "UTC");
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(amount);
}
