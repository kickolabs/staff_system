import { RecordNotFound } from "@/components/shared/record-not-found";

export default function PartnerNotFound() {
  return <RecordNotFound what="Partner" backHref="/b2b" backLabel="Back to B2B partners" />;
}
