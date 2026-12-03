import { RecordNotFound } from "@/components/shared/record-not-found";

export default function AnnouncementNotFound() {
  return <RecordNotFound what="Announcement" backHref="/news" backLabel="Back to staff news" />;
}
