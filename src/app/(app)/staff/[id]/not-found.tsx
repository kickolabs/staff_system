import { RecordNotFound } from "@/components/shared/record-not-found";

export default function StaffNotFound() {
  return <RecordNotFound what="Staff member" backHref="/staff" backLabel="Back to staff" />;
}
