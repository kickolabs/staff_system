import Link from "next/link";
import { cn } from "@/lib/utils";

const TABS = [
  { key: "tasks", label: "Task reports", href: "/reports" },
  { key: "performance", label: "Task performance", href: "/reports/performance" },
] as const;

export function ReportTabs({ active }: { active: (typeof TABS)[number]["key"] }) {
  return (
    <nav aria-label="Report type" className="no-print flex gap-1">
      {TABS.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={active === t.key ? "page" : undefined}
          className={cn(
            "inline-flex h-8 items-center rounded-full border px-3 text-xs font-medium transition-colors",
            active === t.key ? "bg-brand-gradient border-transparent text-white" : "bg-card hover:bg-muted",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
