import type { Enums } from "@/lib/types/database";

export type TaskStatus = Enums<"task_status">;
export type FinanceStatus = Enums<"finance_status">;
export type AttendanceEventType = Enums<"attendance_event_type">;

/** Display order everywhere (Bidding is a permanent status – plan §7). */
export const TASK_STATUSES: TaskStatus[] = ["pending", "in_progress", "bidding", "completed", "blocked"];

export const TASK_STATUS_META: Record<TaskStatus, { label: string; dot: string; badge: string }> = {
  pending: {
    label: "Pending",
    dot: "bg-status-pending",
    badge: "bg-status-pending/10 text-status-pending border-status-pending/20",
  },
  in_progress: {
    label: "In Progress",
    dot: "bg-status-progress",
    badge: "bg-status-progress/10 text-status-progress border-status-progress/20",
  },
  bidding: {
    label: "Bidding",
    dot: "bg-status-bidding",
    badge: "bg-status-bidding/10 text-status-bidding border-status-bidding/20",
  },
  completed: {
    label: "Completed",
    dot: "bg-status-completed",
    badge: "bg-status-completed/10 text-status-completed border-status-completed/20",
  },
  blocked: {
    label: "Blocked",
    dot: "bg-status-blocked",
    badge: "bg-status-blocked/10 text-status-blocked border-status-blocked/20",
  },
};

export const FINANCE_STATUS_META: Record<FinanceStatus, { label: string; badge: string }> = {
  pending: { label: "Pending", badge: "bg-status-pending/10 text-status-pending border-status-pending/20" },
  submitted: { label: "Submitted", badge: "bg-status-progress/10 text-status-progress border-status-progress/20" },
  approved: { label: "Approved", badge: "bg-status-completed/10 text-status-completed border-status-completed/20" },
  rejected: { label: "Rejected", badge: "bg-status-blocked/10 text-status-blocked border-status-blocked/20" },
};

export const ATTENDANCE_EVENT_LABEL: Record<AttendanceEventType, string> = {
  check_in: "Check-in",
  lunch_out: "Lunch Out",
  lunch_in: "Lunch In",
  check_out: "Check-out",
};

export const TASK_ACTIVITY_LABEL: Record<string, string> = {
  created: "created a task",
  completed: "completed a task",
  status_changed: "changed task status",
  details_updated: "updated task details",
  customer_info_updated: "updated customer information",
  customer_message_added: "added a customer message",
  internal_notes_added: "added internal notes",
  attachment_uploaded: "uploaded an attachment",
  submitted_for_review: "submitted a task for review",
  reassigned: "reassigned a task",
  deadline_changed: "changed the deadline of a task",
};

export function humanize(value: string): string {
  return value.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
