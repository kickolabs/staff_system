import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Building2, CalendarCheck, History, NotebookPen, Paperclip, Pencil } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getPartner } from "@/lib/data/b2b";
import { getOrgTimezone, staffNameMap } from "@/lib/data/tasks";
import { SectionCard } from "@/components/dashboard/section-card";
import { BusinessStatusBadge, MouStatusBadge } from "@/components/b2b/partner-badges";
import { DeletePartnerButton, FollowUpForm } from "@/components/b2b/partner-actions";
import { AttachmentManager } from "@/components/shared/attachment-manager";
import { Button } from "@/components/ui/button";
import { BUSINESS_STATUS_LABEL, MOU_STATUS_LABEL, type BusinessStatus, type MouStatus } from "@/lib/validation/b2b";
import { formatDateTime, formatDay } from "@/lib/format";
import { getPartnerAttachmentUrl } from "../actions";
import type { Json } from "@/lib/types/database";

export const metadata = { title: "B2B partner" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function describe(action: string, details: Json, name: (id: string | null) => string): string {
  const d = (details ?? {}) as Record<string, string | null>;
  switch (action) {
    case "created": return "added this partner";
    case "mou_status_changed": return `changed MOU status: ${MOU_STATUS_LABEL[d.from as MouStatus] ?? d.from} → ${MOU_STATUS_LABEL[d.to as MouStatus] ?? d.to}`;
    case "business_status_changed": return `changed business status: ${BUSINESS_STATUS_LABEL[d.from as BusinessStatus] ?? d.from} → ${BUSINESS_STATUS_LABEL[d.to as BusinessStatus] ?? d.to}`;
    case "follow_up_recorded": return d.follow_up_date ? `set the next follow-up to ${formatDay(d.follow_up_date)}` : "cleared the follow-up date";
    case "notes_added": return "added notes";
    case "reassigned": return `reassigned the partner to ${d.to ? name(d.to) : "nobody"}`;
    default: return "updated partner details";
  }
}

export default async function PartnerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { profile, isSuperAdmin } = await requireSession();
  const supabase = await createClient();
  const [result, names, timezone, todayRes] = await Promise.all([getPartner(id), staffNameMap(), getOrgTimezone(), supabase.rpc("org_today")]);
  if (!result) notFound();
  const { partner: p, activity, attachments } = result;
  const name = (uid: string | null) => (uid ? names.get(uid) ?? "Staff member" : "System");
  const canUpdate = isSuperAdmin || p.assigned_to === profile.id;
  const overdue = p.follow_up_date && p.follow_up_date < (todayRes.data as string) && p.business_status !== "closed";

  return (
    <div className="mx-auto max-w-[1200px] space-y-4">
      <Link href="/b2b" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
        <ArrowLeft className="size-4" /> Back to B2B partners
      </Link>

      <header className="flex flex-wrap items-start gap-3 rounded-2xl border bg-card p-5 shadow-soft">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold break-words">{p.company_name}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <BusinessStatusBadge status={p.business_status} />
            <MouStatusBadge status={p.mou_status} />
            <span>Assigned to {p.assigned_to ? name(p.assigned_to) : "nobody"}</span>
            {p.follow_up_date && (
              <span className={overdue ? "font-medium text-destructive" : ""}>
                · Follow-up {formatDay(p.follow_up_date)}{overdue ? " (overdue)" : ""}
              </span>
            )}
          </div>
        </div>
        {canUpdate && (
          <div className="flex gap-2">
            <Button size="sm" variant="outline" render={<Link href={`/b2b/${p.id}/edit`} />} nativeButton={false}>
              <Pencil /> Edit
            </Button>
            {isSuperAdmin && <DeletePartnerButton id={p.id} name={p.company_name} />}
          </div>
        )}
      </header>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <SectionCard title="Partner details" icon={Building2}>
            <dl className="grid gap-x-6 gap-y-3 px-5 py-4 text-sm sm:grid-cols-2">
              {[
                ["Contact Person", p.contact_person],
                ["Contact Number", p.contact_number],
                ["Email Address", p.email],
                ["Country", p.country],
                ["Partner Type", p.partner_type],
                ["Added By", name(p.created_by)],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-muted-foreground">{k}</dt>
                  <dd className="font-medium break-words text-heading">{v ?? "—"}</dd>
                </div>
              ))}
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted-foreground">Company Address</dt>
                <dd className="whitespace-pre-wrap">{p.address ?? "—"}</dd>
              </div>
            </dl>
          </SectionCard>

          <SectionCard title="Notes" icon={NotebookPen}>
            <p className="px-5 py-4 text-sm leading-relaxed whitespace-pre-wrap">
              {p.notes || <span className="text-muted-foreground">No notes yet. Add one with a follow-up.</span>}
            </p>
          </SectionCard>

          <SectionCard title="Attachments (MOU & documents)" icon={Paperclip}>
            <div className="px-5 py-4">
              <AttachmentManager
                kind="b2b"
                parentId={p.id}
                attachments={attachments}
                names={Object.fromEntries(names)}
                timezone={timezone}
                canUpload={canUpdate}
                getUrl={getPartnerAttachmentUrl}
                uploadLabel="Upload document"
                emptyText="No documents."
              />
            </div>
          </SectionCard>
        </div>

        <aside className="space-y-4">
          {canUpdate && (
            <SectionCard title="Record a follow-up" icon={CalendarCheck}>
              <div className="p-5">
                <FollowUpForm id={p.id} followUpDate={p.follow_up_date} businessStatus={p.business_status} mouStatus={p.mou_status} />
              </div>
            </SectionCard>
          )}
          <SectionCard title="History of changes" icon={History}>
            {activity.length === 0 ? (
              <p className="px-5 py-6 text-sm text-muted-foreground">No changes yet.</p>
            ) : (
              <ol className="divide-y">
                {activity.map((a) => (
                  <li key={a.id} className="px-5 py-2.5 text-sm">
                    <p>
                      <span className="font-medium text-heading">{name(a.actor_id)}</span> {describe(a.action, a.details, name)}
                    </p>
                    <p className="text-[11px] text-muted-foreground">{formatDateTime(a.created_at, timezone)}</p>
                  </li>
                ))}
              </ol>
            )}
          </SectionCard>
        </aside>
      </div>
    </div>
  );
}
