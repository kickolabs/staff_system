import { RecordNotFound } from "@/components/shared/record-not-found";

export default function EventNotFound() {
  return <RecordNotFound what="Event" backHref="/events" backLabel="Back to events" />;
}
