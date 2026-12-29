import { RecordNotFound } from "@/components/shared/record-not-found";

export default function BillNotFound() {
  return <RecordNotFound what="Bill" backHref="/finance/bills" backLabel="Back to bills" />;
}
