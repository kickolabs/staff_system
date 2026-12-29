import Link from "next/link";
import { Plus, Video } from "lucide-react";
import { assignLanes, monthGrid, toMinutes, weekday } from "@/lib/calendar";
import { formatClock } from "@/lib/format";
import type { CalendarItem } from "@/lib/data/calendar";
import { cn } from "@/lib/utils";

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const GRID_START = 7 * 60; // 07:00
const GRID_END = 21 * 60; // 21:00
const HOUR_PX = 48;

function itemClasses(it: CalendarItem) {
  const off = it.status === "cancelled";
  return cn(
    "block truncate rounded-md border px-1.5 py-0.5 text-[11px] leading-tight transition-colors",
    it.kind === "meeting"
      ? "border-status-progress/25 bg-status-progress/10 text-status-progress hover:bg-status-progress/15"
      : "border-chart-1/25 bg-chart-1/10 text-chart-1 hover:bg-chart-1/15",
    off && "line-through opacity-60",
  );
}

const newHref = (date: string, start?: string) => `/meetings/new?date=${date}${start ? `&start=${start}` : ""}&from=calendar`;

// ------------------------------------------------------------------- Month
export function MonthView({ date, today, items }: { date: string; today: string; items: CalendarItem[] }) {
  const month = date.slice(0, 7);
  const byDay = new Map<string, CalendarItem[]>();
  for (const it of items) byDay.set(it.date, [...(byDay.get(it.date) ?? []), it]);

  return (
    <div className="overflow-x-auto rounded-2xl border bg-card shadow-soft">
      <div className="grid min-w-[700px] grid-cols-7">
        {DAY_NAMES.map((d) => (
          <div key={d} className="border-b bg-muted/40 px-2 py-2 text-center text-xs font-medium text-muted-foreground">{d}</div>
        ))}
        {monthGrid(date).map((d) => {
          const list = (byDay.get(d) ?? []).sort((a, b) => (a.start ?? "").localeCompare(b.start ?? ""));
          const inMonth = d.startsWith(month);
          return (
            <div key={d} data-date={d} className={cn("group relative min-h-28 border-r border-b p-1.5 [&:nth-child(7n)]:border-r-0", !inMonth && "bg-muted/30")}>
              <div className="mb-1 flex items-center justify-between">
                <Link
                  href={`/calendar?view=day&date=${d}`}
                  className={cn(
                    "flex size-6 items-center justify-center rounded-full text-xs tabular-nums hover:bg-muted",
                    d === today ? "bg-brand-gradient font-semibold text-white hover:bg-none" : inMonth ? "text-heading" : "text-muted-foreground/60",
                  )}
                  aria-label={`Open ${d}`}
                >
                  {Number(d.slice(8))}
                </Link>
                <Link
                  href={newHref(d)}
                  aria-label={`New meeting on ${d}`}
                  className="flex size-6 items-center justify-center rounded-md text-muted-foreground opacity-0 group-hover:opacity-100 hover:bg-accent hover:text-accent-foreground focus-visible:opacity-100 max-md:opacity-60"
                >
                  <Plus className="size-3.5" />
                </Link>
              </div>
              <ul className="space-y-0.5">
                {list.slice(0, 3).map((it) => (
                  <li key={`${it.kind}-${it.id}`}>
                    <Link href={it.href} className={itemClasses(it)} title={`${it.start ? `${formatClock(it.start)}${it.end ? ` – ${formatClock(it.end)}` : ""} · ` : ""}${it.title}`}>
                      {it.start && <span className="font-medium tabular-nums">{formatClock(it.start).replace(":00 ", " ")} </span>}
                      {it.title}
                    </Link>
                  </li>
                ))}
                {list.length > 3 && (
                  <li>
                    <Link href={`/calendar?view=day&date=${d}`} className="block px-1.5 text-[11px] font-medium text-muted-foreground hover:text-heading">
                      +{list.length - 3} more
                    </Link>
                  </li>
                )}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// -------------------------------------------------------------- Week / Day
export function TimeGridView({ days, today, items }: { days: string[]; today: string; items: CalendarItem[] }) {
  const hours = Array.from({ length: (GRID_END - GRID_START) / 60 }, (_, i) => GRID_START / 60 + i);
  const height = ((GRID_END - GRID_START) / 60) * HOUR_PX;
  const single = days.length === 1;

  return (
    <div className="overflow-x-auto rounded-2xl border bg-card shadow-soft">
      <div className={cn(!single && "min-w-[760px]")}>
        {/* header */}
        <div className="grid border-b" style={{ gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))` }}>
          <div />
          {days.map((d) => (
            <Link key={d} href={`/calendar?view=day&date=${d}`} className={cn("border-l px-2 py-2 text-center hover:bg-muted/50", d === today && "bg-accent/40")}>
              <span className="block text-[11px] text-muted-foreground">{DAY_NAMES[weekday(d) - 1]}</span>
              <span className={cn("text-sm font-semibold tabular-nums", d === today ? "text-accent-foreground" : "text-heading")}>{Number(d.slice(8))}</span>
            </Link>
          ))}
        </div>
        {/* all-day row */}
        <div className="grid border-b" style={{ gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))` }}>
          <div className="px-1 py-1.5 text-right text-[10px] text-muted-foreground">All day</div>
          {days.map((d) => (
            <div key={d} className="min-h-8 space-y-0.5 border-l p-1">
              {items.filter((it) => it.date === d && !it.start).map((it) => (
                <Link key={`${it.kind}-${it.id}`} href={it.href} className={itemClasses(it)}>{it.title}</Link>
              ))}
            </div>
          ))}
        </div>
        {/* timed grid */}
        <div className="grid" style={{ gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))` }}>
          <div className="relative" style={{ height }}>
            {hours.map((h, i) => (
              <span key={h} className="absolute right-1.5 -translate-y-1/2 text-[10px] text-muted-foreground tabular-nums" style={{ top: i * HOUR_PX }}>
                {i === 0 ? "" : formatClock(`${String(h).padStart(2, "0")}:00`).replace(":00 ", " ")}
              </span>
            ))}
          </div>
          {days.map((d) => {
            // Minutes from midnight, clamped to the visible 07:00–21:00 grid.
            const timed = assignLanes(
              items
                .filter((it) => it.date === d && it.start)
                .map((item) => {
                  const start = Math.max(GRID_START, Math.min(GRID_END - 15, toMinutes(item.start!)));
                  const rawEnd = item.end ? toMinutes(item.end) : start + 30;
                  const end = Math.max(start + 20, Math.min(GRID_END, rawEnd));
                  return { item, start, end };
                }),
            );
            return (
              <div key={d} className={cn("relative border-l", d === today && "bg-accent/15")} style={{ height }} data-date={d}>
                {hours.map((h, i) => (
                  <Link
                    key={h}
                    href={newHref(d, `${String(h).padStart(2, "0")}:00`)}
                    aria-label={`New meeting on ${d} at ${String(h).padStart(2, "0")}:00`}
                    className="absolute inset-x-0 border-t border-dashed border-border/70 hover:bg-accent/30"
                    style={{ top: i * HOUR_PX, height: HOUR_PX }}
                  />
                ))}
                {timed.map(({ item, start, end, lane, lanes }) => (
                  <Link
                    key={`${item.kind}-${item.id}`}
                    href={item.href}
                    className={cn(itemClasses(item), "absolute overflow-hidden whitespace-normal shadow-soft")}
                    style={{
                      top: ((start - GRID_START) / 60) * HOUR_PX + 1,
                      height: Math.max(20, ((end - start) / 60) * HOUR_PX - 2),
                      left: `calc(${(lane / lanes) * 100}% + 2px)`,
                      width: `calc(${100 / lanes}% - 4px)`,
                    }}
                    title={item.title}
                  >
                    <span className="block font-medium tabular-nums">
                      {formatClock(item.start!)}
                      {item.end ? ` – ${formatClock(item.end)}` : ""}
                    </span>
                    <span className="block">{item.title}</span>
                    {item.kind === "meeting" && item.platform === "google_meet" && (
                      <span className="mt-0.5 inline-flex items-center gap-0.5 text-[10px]"><Video className="size-3" /> Google Meet</span>
                    )}
                  </Link>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
