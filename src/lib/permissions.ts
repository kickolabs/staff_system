/**
 * Permission → leave rule (mirror of SQL permission_leave_days, used only for
 * the live preview in forms; the database value is always authoritative).
 *   ≤ 6h → 0 · > 6h → 0.5 · each full 12h → 1, remainder by the same rule.
 */
export function permissionLeaveDays(minutes: number): number {
  if (!Number.isFinite(minutes) || minutes <= 0) return 0;
  return Math.floor(minutes / 720) + (minutes % 720 > 360 ? 0.5 : 0);
}

/** "HH:MM" (or HH:MM:SS) pair → minutes between them; null when invalid. */
export function minutesBetween(start: string, end: string): number | null {
  const toMin = (t: string) => {
    const m = /^(\d{2}):(\d{2})/.exec(t);
    return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
  };
  const d = toMin(end) - toMin(start);
  return Number.isFinite(d) && d > 0 ? d : null;
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

export function leaveLabel(days: number): string {
  if (days === 0) return "No leave deduction";
  if (days === 0.5) return "Half-day leave";
  if (days === 1) return "Full-day leave";
  return `${days} days leave`;
}

export const PERMISSION_STATUS_META: Record<string, { label: string; cls: string }> = {
  pending: { label: "Pending", cls: "bg-status-pending/10 text-status-pending border-status-pending/20" },
  approved: { label: "Approved", cls: "bg-status-completed/10 text-status-completed border-status-completed/20" },
  rejected: { label: "Rejected", cls: "bg-status-blocked/10 text-status-blocked border-status-blocked/20" },
  cancelled: { label: "Cancelled", cls: "bg-muted text-muted-foreground border-border" },
};
