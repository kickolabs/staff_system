import { cn } from "@/lib/utils";
import { BUSINESS_STATUS_LABEL, MOU_STATUS_LABEL, type BusinessStatus, type MouStatus } from "@/lib/validation/b2b";

const BUSINESS_CLS: Record<BusinessStatus, string> = {
  new_lead: "bg-muted text-muted-foreground border-border",
  contacted: "bg-status-progress/10 text-status-progress border-status-progress/20",
  discussion: "bg-status-progress/10 text-status-progress border-status-progress/20",
  mou_pending: "bg-status-pending/10 text-status-pending border-status-pending/20",
  mou_in_review: "bg-status-bidding/10 text-status-bidding border-status-bidding/20",
  active: "bg-status-completed/10 text-status-completed border-status-completed/20",
  on_hold: "bg-status-blocked/10 text-status-blocked border-status-blocked/20",
  closed: "bg-muted text-muted-foreground border-border",
};

const base = "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap";

export function BusinessStatusBadge({ status }: { status: BusinessStatus }) {
  return <span className={cn(base, BUSINESS_CLS[status])}>{BUSINESS_STATUS_LABEL[status]}</span>;
}

export function MouStatusBadge({ status }: { status: MouStatus }) {
  const cls =
    status === "signed"
      ? "bg-status-completed/10 text-status-completed border-status-completed/20"
      : status === "expired"
        ? "bg-status-blocked/10 text-status-blocked border-status-blocked/20"
        : "bg-card text-foreground border-border";
  return <span className={cn(base, cls)}>MOU: {MOU_STATUS_LABEL[status]}</span>;
}
