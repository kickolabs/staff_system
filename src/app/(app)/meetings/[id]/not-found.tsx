import { RecordNotFound } from "@/components/shared/record-not-found";

export default function MeetingNotFound() {
  return <RecordNotFound what="Meeting" backHref="/meetings" backLabel="Back to meetings" />;
}
