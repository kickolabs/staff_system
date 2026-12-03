import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

type PaginationProps = {
  page: number;
  pageSize: number;
  total: number;
  /** Current search params; "page" is replaced. */
  params: Record<string, string>;
  basePath: string;
};

export function Pagination({ page, pageSize, total, params, basePath }: PaginationProps) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;
  const href = (p: number) => {
    const sp = new URLSearchParams(params);
    if (p > 1) sp.set("page", String(p));
    else sp.delete("page");
    const s = sp.toString();
    return s ? `${basePath}?${s}` : basePath;
  };
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);
  const linkCls = "inline-flex h-8 items-center gap-1 rounded-lg border bg-card px-2.5 text-xs font-medium hover:bg-muted";

  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-3 px-1 text-xs text-muted-foreground">
      <span>
        Showing <span className="font-medium text-heading">{first}–{last}</span> of{" "}
        <span className="font-medium text-heading">{total}</span>
      </span>
      <span className="flex items-center gap-2">
        {page > 1 ? (
          <Link href={href(page - 1)} className={linkCls}>
            <ChevronLeft className="size-3.5" /> Previous
          </Link>
        ) : (
          <span className={cn(linkCls, "pointer-events-none opacity-40")}>
            <ChevronLeft className="size-3.5" /> Previous
          </span>
        )}
        <span>
          Page {page} of {pages}
        </span>
        {page < pages ? (
          <Link href={href(page + 1)} className={linkCls}>
            Next <ChevronRight className="size-3.5" />
          </Link>
        ) : (
          <span className={cn(linkCls, "pointer-events-none opacity-40")}>
            Next <ChevronRight className="size-3.5" />
          </span>
        )}
      </span>
    </nav>
  );
}
