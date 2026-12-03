import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type StatCardProps = {
  href: string;
  label: string;
  value: number | string;
  icon: LucideIcon;
  /** Tailwind classes for the icon chip, e.g. status colour. Defaults to brand. */
  tone?: string;
  hint?: string;
};

/** Clickable dashboard card (plan §6: every card navigates to its module). */
export function StatCard({ href, label, value, icon: Icon, tone, hint }: StatCardProps) {
  return (
    <Link
      href={href}
      className="group relative flex items-center gap-3 rounded-2xl border bg-card p-3 shadow-soft transition-all hover:-translate-y-0.5 hover:border-ring/60 hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:gap-4 sm:p-4"
    >
      <span
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-xl sm:size-10",
          tone ?? "bg-accent text-accent-foreground",
        )}
      >
        <Icon className="size-[18px] sm:size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xl leading-tight font-semibold text-heading tabular-nums sm:text-2xl">{value}</span>
        <span className="line-clamp-2 block text-xs leading-snug text-muted-foreground">{label}</span>
        {hint && <span className="mt-0.5 block truncate text-[11px] text-muted-foreground/80">{hint}</span>}
      </span>
      <ChevronRight className="hidden size-4 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-accent-foreground sm:block" />
    </Link>
  );
}
