import { RecordNotFound } from "@/components/shared/record-not-found";

export default function PermissionNotFound() {
  return <RecordNotFound what="Permission request" backHref="/attendance" backLabel="Back to attendance" />;
}
