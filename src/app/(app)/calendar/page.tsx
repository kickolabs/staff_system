import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { calendarItems } from "@/lib/data/calendar";
import { getOrgTimezone } from "@/lib/data/tasks";
import { MonthView, TimeGridView } from "@/components/calendar/calendar-views";
import { Button } from "@/components/ui/button";
import { addDays, startOfWeek, stepDate, viewRange, type CalendarView } from "@/lib/calendar";
import { formatDay, todayIn } from "@/lib/format";
import { MONTHS } from "@/lib/validation/event";
import { cn } from "@/lib/utils";

export const metadata = { title: "Calendar" };

const VIEWS: { key: CalendarView; label: string }[] = [
  { key: "month", label: "Month" },
  { key: "week", label: "Week" },
  { key: "day", label: "Day" },
];

function heading(view: CalendarView, date: string) {
  if (view === "month") return `${MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;
  if (view === "week") {
    const s = startOfWeek(date);
    return `${formatDay(s)} – ${formatDay(addDays(s, 6))}`;
  }
  const name = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
  return `${name}, ${formatDay(date)}`;
}

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ view?: string; date?: string }> }) {
  await requireSession();
  const sp = await searchParams;
  const timezone = await getOrgTimezone(); // Asia/Kolkata by default
  const today = todayIn(timezone);
  const view = (VIEWS.some((v) => v.key === sp.view) ? sp.view : "month") as CalendarView;
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today;
  const { from, to } = viewRange(view, date);
  const items = await calendarItems(from, to);
  const href = (v: CalendarView, d: string) => `/calendar?view=${v}&date=${d}`;
  const week = Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(date), i));

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="icon-sm" variant="outline" aria-label="Previous" render={<Link href={href(view, stepDate(view, date, -1))} />} nativeButton={false}>
            <ChevronLeft />
          </Button>
          <Button size="sm" variant="outline" render={<Link href={href(view, today)} />} nativeButton={false}>Today</Button>
          <Button size="icon-sm" variant="outline" aria-label="Next" render={<Link href={href(view, stepDate(view, date, 1))} />} nativeButton={false}>
            <ChevronRight />
          </Button>
          <h2 className="ml-1 text-lg font-semibold">{heading(view, date)}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <nav aria-label="Calendar view" className="flex rounded-full border bg-card p-0.5">
            {VIEWS.map((v) => (
              <Link
                key={v.key}
                href={href(v.key, date)}
                aria-current={view === v.key ? "page" : undefined}
                className={cn("rounded-full px-3 py-1 text-xs font-medium", view === v.key ? "bg-brand-gradient text-white" : "text-muted-foreground hover:text-heading")}
              >
                {v.label}
              </Link>
            ))}
          </nav>
          <Button render={<Link href={`/meetings/new?date=${date}&from=calendar`} />} nativeButton={false} className="bg-brand-gradient text-white hover:opacity-95">
            <Plus /> New meeting
          </Button>
        </div>
      </div>

      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-status-progress/60" /> Meetings</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-chart-1/60" /> Events</span>
        <span>Times in {timezone}. Click a day&apos;s + or an empty time slot to schedule a meeting.</span>
      </p>

      {view === "month" ? (
        <MonthView date={date} today={today} items={items} />
      ) : (
        <TimeGridView days={view === "week" ? week : [date]} today={today} items={items} />
      )}
    </div>
  );
}
