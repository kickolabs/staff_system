import Link from "next/link";
import { CakeSlice, CalendarHeart, ChevronLeft, ChevronRight, Clock, MapPin, Plus } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { getBirthdays, listEvents } from "@/lib/data/events";
import { getOrgTimezone } from "@/lib/data/tasks";
import { EventCategoryBadge, EventStatusBadge } from "@/components/events/event-badges";
import { SectionCard } from "@/components/dashboard/section-card";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Button } from "@/components/ui/button";
import { EVENT_CATEGORIES, EVENT_CATEGORY_META, MONTHS, type EventCategory } from "@/lib/validation/event";
import { formatClock, formatDay, todayIn } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Events" };

function daysLabel(n: number) {
  return n === 0 ? "Today" : n === 1 ? "Tomorrow" : `in ${n} days`;
}

export default async function EventsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { isSuperAdmin } = await requireSession();
  const sp = await searchParams;
  const today = todayIn(await getOrgTimezone());
  const year = sp.year && /^\d{4}$/.test(sp.year) ? Number(sp.year) : Number(today.slice(0, 4));
  const month = sp.month && /^(1[0-2]|[1-9])$/.test(sp.month) ? Number(sp.month) : Number(today.slice(5, 7));
  const category = EVENT_CATEGORIES.includes(sp.category as EventCategory) ? (sp.category as EventCategory) : null;

  const [events, birthdays] = await Promise.all([listEvents(year, month, category), getBirthdays()]);
  const showBirthdays = !category || category === "birthday";
  const monthBirthdays = showBirthdays ? birthdays.filter((b) => b.birth_month === month) : [];

  // Merge events + birthdays into day groups for the selected month
  type Item =
    | { kind: "event"; date: string; sort: string; e: (typeof events)[number] }
    | { kind: "birthday"; date: string; sort: string; b: (typeof birthdays)[number] };
  const items: Item[] = [
    ...events.map((e) => ({ kind: "event" as const, date: e.event_date, sort: `${e.event_date} ${e.start_time ?? "00:00"}`, e })),
    ...monthBirthdays.map((b) => {
      const date = `${year}-${String(month).padStart(2, "0")}-${String(b.birth_day).padStart(2, "0")}`;
      return { kind: "birthday" as const, date, sort: `${date} 00:00:00`, b };
    }),
  ].sort((a, b) => a.sort.localeCompare(b.sort));
  const byDay = new Map<string, Item[]>();
  for (const it of items) byDay.set(it.date, [...(byDay.get(it.date) ?? []), it]);

  const href = (patch: Record<string, string | number | null>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ year, month, category, ...patch })) if (v !== null && v !== undefined) p.set(k, String(v));
    return `/events?${p}`;
  };
  const chip = (active: boolean) =>
    cn("inline-flex h-8 shrink-0 items-center rounded-full border px-3 text-xs font-medium", active ? "bg-brand-gradient border-transparent text-white" : "bg-card hover:bg-muted");
  const upcoming = birthdays.filter((b) => b.days_remaining <= 60).slice(0, 8);

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Events</h2>
          <p className="text-sm text-muted-foreground">Company programs, interviews, guest visits, birthdays and special occasions – month by month.</p>
        </div>
        {isSuperAdmin && (
          <Button render={<Link href={`/events/new?date=${year}-${String(month).padStart(2, "0")}-${today.slice(5, 7) === String(month).padStart(2, "0") && today.startsWith(String(year)) ? today.slice(8, 10) : "01"}`} />} nativeButton={false} className="bg-brand-gradient text-white hover:opacity-95">
            <Plus /> New event
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="icon-sm" variant="outline" aria-label="Previous year" render={<Link href={href({ year: year - 1 })} />} nativeButton={false}>
          <ChevronLeft />
        </Button>
        <span className="w-12 text-center text-sm font-semibold text-heading tabular-nums">{year}</span>
        <Button size="icon-sm" variant="outline" aria-label="Next year" render={<Link href={href({ year: year + 1 })} />} nativeButton={false}>
          <ChevronRight />
        </Button>
        <nav aria-label="Month" className="-mx-1 flex flex-1 gap-1 overflow-x-auto px-1 pb-1">
          {MONTHS.map((name, i) => (
            <Link key={name} href={href({ month: i + 1 })} aria-current={month === i + 1 ? "page" : undefined} className={chip(month === i + 1)}>
              {name}
            </Link>
          ))}
        </nav>
      </div>

      <nav aria-label="Category" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        <Link href={href({ category: null })} className={chip(!category)}>All categories</Link>
        {EVENT_CATEGORIES.map((c) => (
          <Link key={c} href={href({ category: c })} className={chip(category === c)}>{EVENT_CATEGORY_META[c].label}</Link>
        ))}
      </nav>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <section aria-label={`${MONTHS[month - 1]} ${year}`} className="space-y-3">
          <h3 className="text-sm font-semibold text-heading">
            {MONTHS[month - 1]} {year} · {items.length} {items.length === 1 ? "item" : "items"}
          </h3>
          {items.length === 0 ? (
            <div className="rounded-2xl border bg-card px-6 py-14 text-center shadow-soft">
              <CalendarHeart className="mx-auto size-8 text-muted-foreground/60" />
              <p className="mt-3 text-sm text-muted-foreground">No events in {MONTHS[month - 1]}.</p>
            </div>
          ) : (
            [...byDay.entries()].map(([date, list]) => (
              <div key={date} className="flex gap-3">
                <div className={cn("flex w-14 shrink-0 flex-col items-center rounded-xl border bg-card py-2 shadow-soft", date === today && "border-ring bg-accent/40")}>
                  <span className="text-lg leading-none font-semibold text-heading">{date.slice(8, 10)}</span>
                  <span className="text-[10px] text-muted-foreground uppercase">{formatDay(date).slice(3, 6)}</span>
                  {date === today && <span className="mt-1 text-[9px] font-semibold text-accent-foreground">TODAY</span>}
                </div>
                <ul className="min-w-0 flex-1 space-y-2">
                  {list.map((it) =>
                    it.kind === "birthday" ? (
                      <li key={`b-${it.b.profile_id}`} className="flex items-center gap-3 rounded-2xl border border-chart-1/20 bg-chart-1/5 p-3">
                        <UserAvatar name={it.b.full_name} url={it.b.avatarUrl} size={36} />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-heading">{it.b.full_name}&apos;s birthday</p>
                          <p className="text-xs text-muted-foreground">{formatDay(it.date).slice(0, 6)}</p>
                        </div>
                        <CakeSlice className="size-5 text-chart-1" />
                      </li>
                    ) : (
                      <li key={it.e.id}>
                        <Link href={`/events/${it.e.id}`} className={cn("block rounded-2xl border bg-card p-3 shadow-soft transition-colors hover:border-ring/60", it.e.status === "cancelled" && "opacity-60")}>
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <span className="font-medium text-heading">{it.e.title}</span>
                            <span className="flex gap-1.5">
                              <EventCategoryBadge category={it.e.category} />
                              {it.e.status !== "scheduled" && <EventStatusBadge status={it.e.status} />}
                            </span>
                          </div>
                          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="size-3.5" />
                              {it.e.start_time ? `${formatClock(it.e.start_time)}${it.e.end_time ? ` – ${formatClock(it.e.end_time)}` : ""}` : "All day"}
                            </span>
                            {it.e.location && <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" /> {it.e.location}</span>}
                          </p>
                        </Link>
                      </li>
                    ),
                  )}
                </ul>
              </div>
            ))
          )}
        </section>

        <aside className="space-y-4">
          <SectionCard title="Upcoming birthdays" icon={CakeSlice}>
            {upcoming.length === 0 ? (
              <p className="px-5 py-6 text-sm text-muted-foreground">
                No birthdays in the next 60 days.{isSuperAdmin && " Add dates of birth in Staff Management."}
              </p>
            ) : (
              <ul className="divide-y">
                {upcoming.map((b) => (
                  <li key={b.profile_id} className="flex items-center gap-3 px-5 py-2.5">
                    <UserAvatar name={b.full_name} url={b.avatarUrl} size={34} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-heading">{b.full_name}</span>
                      <span className="text-xs text-muted-foreground">{formatDay(b.next_birthday).slice(0, 6)}</span>
                    </span>
                    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", b.days_remaining === 0 ? "bg-brand-gradient text-white" : "bg-muted text-muted-foreground")}>
                      {daysLabel(b.days_remaining)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </aside>
      </div>
    </div>
  );
}
