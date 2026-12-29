import { RecordNotFound } from "@/components/shared/record-not-found";

export default function ReminderNotFound() {
  return <RecordNotFound what="Reminder" backHref="/reminders" backLabel="Back to reminders" />;
}
