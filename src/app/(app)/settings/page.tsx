import Link from "next/link";
import { Bell, Building2, CheckCircle2, Clock4, KeyRound, Radio, ScrollText, XCircle } from "lucide-react";
import { requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getOrgTimezone, staffNameMap } from "@/lib/data/tasks";
import { channelStatus, NOTIFICATION_EVENT_GROUPS } from "@/lib/notification-channels";
import { SectionCard } from "@/components/dashboard/section-card";
import { NotificationPrefsForm, OrgSettingsForm } from "@/components/settings/settings-forms";
import { DeliveryButtons, PushToggle } from "@/components/settings/delivery-controls";
import { Pagination } from "@/components/shared/pagination";
import { NativeSelect } from "@/components/shared/form-fields";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import { humanize } from "@/lib/constants";
import { cn } from "@/lib/utils";

export const metadata = { title: "Settings" };

const TABS = [
  { key: "organisation", label: "Organisation & attendance", icon: Building2 },
  { key: "notifications", label: "Notifications", icon: Bell },
  { key: "channels", label: "Channels & delivery", icon: Radio },
  { key: "audit", label: "Audit log", icon: ScrollText },
  { key: "roles", label: "Roles & permissions", icon: KeyRound },
] as const;
type Tab = (typeof TABS)[number]["key"];

const AUDIT_TABLES = ["tasks", "attendance", "attendance_events", "financial_records", "financial_attachments", "meetings", "b2b_partners", "announcements", "profiles", "org_settings", "notification_preferences", "role_permissions"];
const AUDIT_PAGE = 30;

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { profile } = await requireSuperAdmin(); // Management only — enforced server-side
  const sp = await searchParams;
  const tab: Tab = TABS.some((t) => t.key === sp.tab) ? (sp.tab as Tab) : "organisation";
  const supabase = await createClient();
  const timezone = await getOrgTimezone();

  let body: React.ReactNode = null;

  if (tab === "organisation") {
    const { data: settings } = await supabase.from("org_settings").select("*").single();
    body = (
      <SectionCard title="Organisation & attendance" icon={Building2}>
        <div className="p-5">{settings && <OrgSettingsForm settings={settings} timezones={Intl.supportedValuesOf("timeZone")} />}</div>
      </SectionCard>
    );
  }

  if (tab === "notifications") {
    const { data: prefs } = await supabase.from("notification_preferences").select("*").eq("profile_id", profile.id).maybeSingle();
    body = (
      <SectionCard title="Super Admin notification settings" icon={Bell}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3">
          <p className="text-xs text-muted-foreground">Browser / mobile push for this device:</p>
          <PushToggle vapidPublicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || null} />
        </div>
        <div className="p-5">
          <NotificationPrefsForm
            prefs={prefs}
            defaultName={profile.full_name}
            defaultEmail={profile.email}
            configured={channelStatus()}
            groups={NOTIFICATION_EVENT_GROUPS}
          />
        </div>
      </SectionCard>
    );
  }

  if (tab === "channels") {
    const status = channelStatus();
    const [{ data: jobs }, { data: deliveries }] = await Promise.all([
      supabase.rpc("scheduled_jobs_status"),
      supabase
        .from("notification_deliveries")
        .select("id, channel, recipient_address, status, retry_count, error_message, created_at, sent_at, delivered_at, notification_events(event_type)")
        .order("created_at", { ascending: false })
        .limit(50),
    ]);
    const row = (ok: boolean, label: string, detail: string) => (
      <li className="flex items-center gap-3 px-5 py-3">
        {ok ? <CheckCircle2 className="size-4 text-status-completed" /> : <XCircle className="size-4 text-status-pending" />}
        <span className="flex-1 text-sm font-medium text-heading">{label}</span>
        <span className="text-xs text-muted-foreground">{detail}</span>
      </li>
    );
    body = (
      <div className="space-y-4">
        <SectionCard title="Notification channels" icon={Radio}>
          <ul className="divide-y">
            {row(true, "MG-OCC website notifications", "Live – real-time in-app notifications")}
            {row(status.whatsapp, "WhatsApp Business Cloud API", status.whatsapp ? "Credentials configured on the server" : "Not connected – set WhatsApp credentials (see README)")}
            {row(status.push, "Browser / mobile push (Web Push)", status.push ? "VAPID keys configured" : "Not connected – VAPID keys not set")}
            {row(status.sms, "SMS gateway (backup)", status.sms ? "Configured" : "Not connected")}
            {row(status.email, "Email (backup)", status.email ? "Configured" : "Not connected")}
          </ul>
          <p className="border-t px-5 py-3 text-xs text-muted-foreground">
            Credentials are stored only as server environment variables and are never shown here. Until a channel is connected,
            its messages wait in the delivery queue below with status “Pending” – nothing is reported as sent. “Sent” means the
            provider accepted the message; “Delivered” and “Read” are confirmed by the provider afterwards.
          </p>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-3">
            <p className="text-xs text-muted-foreground">
              Delivery worker: {process.env.CRON_SECRET ? "endpoint secured" : "CRON_SECRET not set – scheduled delivery disabled"}
            </p>
            <DeliveryButtons />
          </div>
        </SectionCard>

        <SectionCard title="Scheduled jobs" icon={Clock4}>
          <ul className="divide-y">
            {(jobs ?? []).length === 0 && <li className="px-5 py-4 text-sm text-muted-foreground">pg_cron is not enabled.</li>}
            {(jobs ?? []).map((j) => (
              <li key={j.jobname} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                {j.active ? <CheckCircle2 className="size-4 text-status-completed" /> : <XCircle className="size-4 text-status-blocked" />}
                <span className="flex-1 font-medium text-heading">{j.jobname.replace("mgocc-", "").replace(/-/g, " ")}</span>
                <span className="text-xs text-muted-foreground">
                  {j.schedule === "* * * * *" ? "every minute" : /^\*\/(\d+) /.test(j.schedule) ? `every ${/^\*\/(\d+) /.exec(j.schedule)![1]} min` : j.schedule} · last run {j.last_run_at ? `${formatDateTime(j.last_run_at, timezone)} (${j.last_status})` : "—"}
                </span>
              </li>
            ))}
          </ul>
        </SectionCard>

        <SectionCard title="Delivery history (latest 50)" icon={ScrollText}>
          {!deliveries?.length ? (
            <p className="px-5 py-6 text-sm text-muted-foreground">
              No external deliveries yet. Enable a channel in Notifications to queue WhatsApp / Push / SMS / Email messages.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableHead>Created</TableHead>
                  <TableHead>Event</TableHead>
                  <TableHead>Channel</TableHead>
                  <TableHead>Recipient</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Retries</TableHead>
                  <TableHead>Error</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {deliveries.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell className="text-xs tabular-nums">{formatDateTime(d.created_at, timezone)}</TableCell>
                    <TableCell className="text-xs">{(d.notification_events as { event_type: string } | null)?.event_type ?? "—"}</TableCell>
                    <TableCell className="text-xs">{humanize(d.channel)}</TableCell>
                    <TableCell className="text-xs">{d.recipient_address ?? "—"}</TableCell>
                    <TableCell className="text-xs font-medium">{humanize(d.status)}</TableCell>
                    <TableCell className="text-xs tabular-nums">{d.retry_count}</TableCell>
                    <TableCell className="max-w-56 truncate text-xs text-muted-foreground">{d.error_message ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </SectionCard>
      </div>
    );
  }

  if (tab === "audit") {
    const table = AUDIT_TABLES.includes(sp.table ?? "") ? sp.table! : null;
    const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
    let q = supabase.from("audit_logs").select("id, actor_id, action, table_name, record_id, old_data, new_data, created_at", { count: "exact" });
    if (table) q = q.eq("table_name", table);
    const [{ data: logs, count }, names] = await Promise.all([
      q.order("created_at", { ascending: false }).range((page - 1) * AUDIT_PAGE, page * AUDIT_PAGE - 1),
      staffNameMap(),
    ]);
    const changed = (o: unknown, n: unknown) => {
      const a = (o ?? {}) as Record<string, unknown>;
      const b = (n ?? {}) as Record<string, unknown>;
      return Object.keys({ ...a, ...b })
        .filter((k) => !["updated_at", "created_at"].includes(k) && JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null))
        .map(humanize)
        .join(", ");
    };
    body = (
      <SectionCard title={`Audit log (${count ?? 0} entries)`} icon={ScrollText}>
        <form method="get" action="/settings" className="flex items-center gap-2 border-b px-5 py-3">
          <input type="hidden" name="tab" value="audit" />
          <NativeSelect name="table" defaultValue={table ?? ""} className="w-60" aria-label="Area">
            <option value="">All areas</option>
            {AUDIT_TABLES.map((t) => <option key={t} value={t}>{humanize(t)}</option>)}
          </NativeSelect>
          <Button type="submit" size="sm" variant="outline">Filter</Button>
        </form>
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <TableHead>When</TableHead>
              <TableHead>Who</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Area</TableHead>
              <TableHead>Changed fields</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(logs ?? []).map((l) => (
              <TableRow key={l.id}>
                <TableCell className="text-xs whitespace-nowrap tabular-nums">{formatDateTime(l.created_at, timezone)}</TableCell>
                <TableCell className="text-sm">{l.actor_id ? names.get(l.actor_id) ?? "Staff" : "System"}</TableCell>
                <TableCell className="text-xs">{l.action === "INSERT" ? "Created" : l.action === "UPDATE" ? "Updated" : "Deleted"}</TableCell>
                <TableCell className="text-xs">{humanize(l.table_name)}</TableCell>
                <TableCell className="max-w-96 truncate text-xs text-muted-foreground">{l.action === "UPDATE" ? changed(l.old_data, l.new_data) || "—" : "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <div className="p-3">
          <Pagination page={page} pageSize={AUDIT_PAGE} total={count ?? 0} params={{ tab: "audit", ...(table ? { table } : {}) }} basePath="/settings" />
        </div>
      </SectionCard>
    );
  }

  if (tab === "roles") {
    const [{ data: roles }, { data: perms }, { data: links }] = await Promise.all([
      supabase.from("roles").select("id, key, name, description").order("key", { ascending: false }),
      supabase.from("permissions").select("id, key, description").order("key"),
      supabase.from("role_permissions").select("role_id, permission_id"),
    ]);
    const has = new Set((links ?? []).map((l) => `${l.role_id}:${l.permission_id}`));
    body = (
      <SectionCard title="Roles & permissions" icon={KeyRound}>
        <p className="border-b px-5 py-3 text-xs text-muted-foreground">
          Access is enforced in the database by role (Row Level Security), so it cannot be bypassed from the browser. Assign a
          person&apos;s role in <Link href="/staff" className="font-medium text-accent-foreground underline">Staff Management</Link>.
          Employees only ever see their own and assigned records.
        </p>
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <TableHead>Permission</TableHead>
              {(roles ?? []).map((r) => <TableHead key={r.id} className="text-center">{r.name}</TableHead>)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {(perms ?? []).map((p) => (
              <TableRow key={p.id}>
                <TableCell className="text-sm">{p.description}</TableCell>
                {(roles ?? []).map((r) => (
                  <TableCell key={r.id} className="text-center">
                    {has.has(`${r.id}:${p.id}`) ? <CheckCircle2 className="mx-auto size-4 text-status-completed" aria-label="Allowed" /> : <span className="text-muted-foreground/50" aria-label="Not allowed">—</span>}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </SectionCard>
    );
  }

  return (
    <div className="mx-auto max-w-[1200px] space-y-4">
      <h2 className="text-lg font-semibold">Settings</h2>
      <nav aria-label="Settings sections" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        {TABS.map(({ key, label, icon: Icon }) => (
          <Link
            key={key}
            href={`/settings?tab=${key}`}
            aria-current={tab === key ? "page" : undefined}
            className={cn("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium", tab === key ? "bg-brand-gradient border-transparent text-white" : "bg-card hover:bg-muted")}
          >
            <Icon className="size-3.5" /> {label}
          </Link>
        ))}
      </nav>
      {body}
    </div>
  );
}
