import { Construction } from "lucide-react";

/**
 * Honest placeholder for modules scheduled in a later implementation phase.
 * Shows no sample data (plan §23 rule 2/3).
 */
export function ModulePending({ title, phase, items }: { title: string; phase: number; items: string[] }) {
  return (
    <section className="mx-auto max-w-3xl rounded-2xl border bg-card p-6 shadow-soft sm:p-8">
      <div className="flex items-start gap-4">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
          <Construction className="size-5" />
        </div>
        <div>
          <h2 className="text-lg font-semibold">{title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            This module is scheduled for <span className="font-medium text-heading">Phase {phase}</span>. The
            database tables and security rules are already in place.
          </p>
          <ul className="mt-4 grid gap-1.5 text-sm sm:grid-cols-2">
            {items.map((i) => (
              <li key={i} className="flex items-center gap-2">
                <span className="bg-brand-gradient size-1.5 rounded-full" aria-hidden />
                {i}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
