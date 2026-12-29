import Link from "next/link";
import { Receipt, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";

/** Sections of Financial Records: existing expense records + bills. */
export function FinanceTabs({ active }: { active: "records" | "bills" }) {
  const tab = (key: "records" | "bills", href: string, label: string, Icon: typeof Wallet) => (
    <Link
      href={href}
      aria-current={active === key ? "page" : undefined}
      className={cn(
        "inline-flex h-9 items-center gap-1.5 border-b-2 px-3 text-sm font-medium",
        active === key ? "border-[var(--primary)] text-accent-foreground" : "border-transparent text-muted-foreground hover:text-heading",
      )}
    >
      <Icon className="size-4" /> {label}
    </Link>
  );
  return (
    <nav aria-label="Financial records sections" className="flex gap-1 border-b">
      {tab("records", "/finance", "Expense records", Wallet)}
      {tab("bills", "/finance/bills", "Bills & recurring payments", Receipt)}
    </nav>
  );
}
