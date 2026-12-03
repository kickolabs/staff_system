import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { getOrgTimezone } from "@/lib/data/tasks";
import { FinanceForm } from "@/components/finance/finance-form";
import { todayIn } from "@/lib/format";

export const metadata = { title: "New financial record" };

export default async function NewFinancePage() {
  await requireSession();
  const today = todayIn(await getOrgTimezone());
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/finance" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to financial records
      </Link>
      <div>
        <h2 className="text-lg font-semibold">New financial record</h2>
        <p className="text-sm text-muted-foreground">Recorded under your name. Management is notified when you submit it for review.</p>
      </div>
      <FinanceForm mode="create" today={today} />
    </div>
  );
}
