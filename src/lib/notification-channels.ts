import "server-only";

/**
 * Which external channels have server-side credentials configured.
 * Only booleans leave this module – never the secrets themselves.
 */
export function channelStatus() {
  const has = (...keys: string[]) => keys.every((k) => Boolean(process.env[k]?.trim()));
  return {
    whatsapp: has("WHATSAPP_ACCESS_TOKEN", "WHATSAPP_PHONE_NUMBER_ID"),
    push: has("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"),
    sms: has("SMS_PROVIDER", "SMS_API_KEY"),
    email: has("EMAIL_PROVIDER", "EMAIL_API_KEY", "EMAIL_FROM"),
  };
}

/** Event types Management can switch on/off (plan §15.13 "preferences by event type"). */
export const NOTIFICATION_EVENT_GROUPS: { group: string; events: [string, string][] }[] = [
  {
    group: "Tasks",
    events: [
      ["task.created", "Task created"],
      ["task.completed", "Task completed"],
      ["task.status_changed", "Task status changed"],
      ["task.details_updated", "Task details updated"],
      ["task.customer_message_added", "Customer message added"],
      ["task.customer_info_updated", "Customer information updated"],
      ["task.internal_notes_added", "Internal notes added"],
      ["task.attachment_uploaded", "Task attachment uploaded"],
      ["task.submitted_for_review", "Task submitted for review"],
    ],
  },
  {
    group: "Attendance",
    events: [
      ["attendance.check_in", "Check-in"],
      ["attendance.lunch_out", "Lunch Out"],
      ["attendance.lunch_in", "Lunch In"],
      ["attendance.check_out", "Check-out"],
      ["attendance.missing_check_in", "Missing check-in alert"],
      ["attendance.missing_lunch_in", "Missing lunch-in alert"],
      ["attendance.missing_check_out", "Missing check-out alert"],
      ["attendance.permission_requested", "Permission requested"],
    ],
  },
  {
    group: "Financial records",
    events: [
      ["finance.submitted", "Record submitted"],
      ["finance.created", "Record saved as pending"],
      ["finance.submitted_for_approval", "Submitted for approval"],
      ["finance.updated", "Submission updated"],
      ["finance.remarks_added", "Remarks added"],
      ["finance.receipt_uploaded", "Receipt uploaded"],
    ],
  },
  {
    group: "Meetings",
    events: [
      ["meeting.created", "Meeting created"],
      ["meeting.updated", "Meeting updated"],
      ["meeting.cancelled", "Meeting cancelled"],
      ["meeting.participant_added", "Participant added"],
      ["meeting.notes_submitted", "Meeting notes submitted"],
    ],
  },
  {
    group: "Bills & payments",
    events: [
      ["bill.upcoming", "Upcoming bill payments"],
      ["bill.due", "Bills due today"],
      ["bill.overdue", "Overdue bills"],
      ["bill.paid", "Payment completed"],
      ["bill.pending_verification", "Payment waiting for verification"],
      ["bill.verification", "Verification still pending"],
    ],
  },
  {
    group: "Salary",
    events: [["salary.payment_reminder", "Daily salary payment reminders (unpaid months)"]],
  },
  {
    group: "Reminders",
    events: [
      ["task.reminder_overdue_admin", "Overdue task reminders"],
      ["task.reminder_blocked", "Blocked tasks past deadline"],
      ["reminder.due", "Scheduled reminders"],
    ],
  },
  {
    group: "Events",
    events: [
      ["event.birthday", "Staff birthdays"],
    ],
  },
  {
    group: "B2B partners",
    events: [
      ["b2b.created", "New partner added"],
      ["b2b.details_updated", "Partner information updated"],
      ["b2b.mou_status_changed", "MOU status changed"],
      ["b2b.business_status_changed", "Business status changed"],
      ["b2b.follow_up_recorded", "Follow-up recorded"],
      ["b2b.notes_added", "Partner notes added"],
    ],
  },
  {
    group: "Staff",
    events: [
      ["staff.created", "Staff account created"],
      ["staff.profile_updated", "Profile updated"],
      ["staff.activated", "Account activated"],
      ["staff.deactivated", "Account deactivated"],
      ["staff.role_changed", "Role changed"],
    ],
  },
];
