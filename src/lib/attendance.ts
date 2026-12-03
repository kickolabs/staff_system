import type { AttendanceEventType } from "@/lib/constants";

export type DayTimes = {
  check_in_at: string | null;
  lunch_out_at: string | null;
  lunch_in_at: string | null;
  check_out_at: string | null;
};

export const ATTENDANCE_STEPS: { event: AttendanceEventType; key: keyof DayTimes }[] = [
  { event: "check_in", key: "check_in_at" },
  { event: "lunch_out", key: "lunch_out_at" },
  { event: "lunch_in", key: "lunch_in_at" },
  { event: "check_out", key: "check_out_at" },
];

/** Mirrors the database rules in record_attendance() for button states. */
export function isActionAllowed(event: AttendanceEventType, t: DayTimes | null, locked = false): boolean {
  if (locked) return false;
  const d = t ?? { check_in_at: null, lunch_out_at: null, lunch_in_at: null, check_out_at: null };
  switch (event) {
    case "check_in":
      return !d.check_in_at;
    case "lunch_out":
      return Boolean(d.check_in_at) && !d.lunch_out_at && !d.check_out_at;
    case "lunch_in":
      return Boolean(d.lunch_out_at) && !d.lunch_in_at && !d.check_out_at;
    case "check_out":
      return Boolean(d.check_in_at) && !d.check_out_at && !(d.lunch_out_at && !d.lunch_in_at);
  }
}

/** Time at work excluding lunch, e.g. "8h 12m". Null until checked out. */
export function workedDuration(t: DayTimes | null): string | null {
  if (!t?.check_in_at || !t.check_out_at) return null;
  let ms = new Date(t.check_out_at).getTime() - new Date(t.check_in_at).getTime();
  if (t.lunch_out_at && t.lunch_in_at) ms -= new Date(t.lunch_in_at).getTime() - new Date(t.lunch_out_at).getTime();
  if (ms < 0) return null;
  const mins = Math.round(ms / 60000);
  return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, "0")}m`;
}

/** Lunch break length, e.g. "52m". */
export function lunchDuration(t: DayTimes | null): string | null {
  if (!t?.lunch_out_at || !t.lunch_in_at) return null;
  const mins = Math.round((new Date(t.lunch_in_at).getTime() - new Date(t.lunch_out_at).getTime()) / 60000);
  return mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`;
}
