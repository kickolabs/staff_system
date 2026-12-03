import Link from "next/link";
import { SearchX } from "lucide-react";

/** Same message whether a record is missing or hidden by permissions. */
export function RecordNotFound({ what, backHref, backLabel }: { what: string; backHref: string; backLabel: string }) {
  return (
    <div className="mx-auto max-w-md rounded-2xl border bg-card p-8 text-center shadow-soft">
      <SearchX className="mx-auto size-9 text-muted-foreground" />
      <h2 className="mt-3 text-base font-semibold">{what} not found</h2>
      <p className="mt-1 text-sm text-muted-foreground">It does not exist or you don&apos;t have access to it.</p>
      <Link href={backHref} className="bg-brand-gradient mt-5 inline-flex h-9 items-center rounded-lg px-4 text-sm font-medium text-white">
        {backLabel}
      </Link>
    </div>
  );
}
