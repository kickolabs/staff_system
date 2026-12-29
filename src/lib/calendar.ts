/**
 * Calendar date helpers. Dates are calendar days ("YYYY-MM-DD") and times are
 * wall-clock ("HH:MM[:SS]") in the organisation timezone (Asia/Kolkata), the
 * same way meetings and events are stored – so no timezone conversion here.
 */
export type CalendarView = "month" | "week" | "day";

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function addMonths(date: string, n: number): string {
  const [y, m] = date.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + n, 1, 12));
  return d.toISOString().slice(0, 10);
}

/** ISO weekday 1 (Mon) … 7 (Sun). */
export function weekday(date: string): number {
  return ((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
}

export function startOfWeek(date: string): string {
  return addDays(date, 1 - weekday(date));
}

/** 6 × 7 grid of dates covering the month of `date`, weeks starting Monday. */
export function monthGrid(date: string): string[] {
  const first = `${date.slice(0, 8)}01`;
  const start = startOfWeek(first);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

/** First and last date shown by a view (inclusive). */
export function viewRange(view: CalendarView, date: string): { from: string; to: string } {
  if (view === "day") return { from: date, to: date };
  if (view === "week") {
    const s = startOfWeek(date);
    return { from: s, to: addDays(s, 6) };
  }
  const g = monthGrid(date);
  return { from: g[0]!, to: g[41]! };
}

/** Date reached by the Previous / Next buttons. */
export function stepDate(view: CalendarView, date: string, dir: 1 | -1): string {
  if (view === "day") return addDays(date, dir);
  if (view === "week") return addDays(date, 7 * dir);
  return addMonths(date, dir);
}

export function toMinutes(t: string): number {
  const [h = 0, m = 0] = t.split(":").map(Number);
  return h * 60 + m;
}

/**
 * Side-by-side lanes for overlapping timed items in one day column, so
 * meetings at the same time are shown next to each other, not on top.
 */
export function assignLanes<T extends { start: number; end: number }>(items: T[]): (T & { lane: number; lanes: number })[] {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: (T & { lane: number; lanes: number })[] = [];
  let cluster: (T & { lane: number; lanes: number })[] = [];
  let clusterEnd = -1;
  const flush = () => {
    const lanes = Math.max(1, ...cluster.map((c) => c.lane + 1));
    for (const c of cluster) c.lanes = lanes;
    out.push(...cluster);
    cluster = [];
  };
  for (const it of sorted) {
    if (cluster.length && it.start >= clusterEnd) flush();
    const used = new Set(cluster.filter((c) => c.end > it.start).map((c) => c.lane));
    let lane = 0;
    while (used.has(lane)) lane++;
    cluster.push({ ...it, lane, lanes: 1 });
    clusterEnd = Math.max(clusterEnd, it.end);
  }
  if (cluster.length) flush();
  return out;
}
