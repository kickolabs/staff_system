import Link from "next/link";
import { ArrowRight, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type SectionCardProps = {
  title: string;
  icon?: LucideIcon;
  href?: string;
  linkLabel?: string;
  className?: string;
  children: React.ReactNode;
};

export function SectionCard({ title, icon: Icon, href, linkLabel = "View all", className, children }: SectionCardProps) {
  return (
    <section className={cn("flex flex-col rounded-2xl border bg-card shadow-soft", className)}>
      <header className="flex items-center gap-2 border-b px-5 py-3.5">
        {Icon && <Icon className="size-4 text-muted-foreground" />}
        <h2 className="text-sm font-semibold">{title}</h2>
        {href && (
          <Link
            href={href}
            className="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-accent-foreground hover:bg-accent"
          >
            {linkLabel} <ArrowRight className="size-3" />
          </Link>
        )}
      </header>
      <div className="flex-1">{children}</div>
    </section>
  );
}

export function EmptyRow({ children }: { children: React.ReactNode }) {
  return <p className="px-5 py-8 text-center text-sm text-muted-foreground">{children}</p>;
}
