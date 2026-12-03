"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { motion } from "framer-motion";
import { Coffee, LogIn, LogOut, Loader2, Lock, UtensilsCrossed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ATTENDANCE_EVENT_LABEL, type AttendanceEventType } from "@/lib/constants";
import { ATTENDANCE_STEPS, isActionAllowed, lunchDuration, workedDuration, type DayTimes } from "@/lib/attendance";
import { formatDate, formatTime } from "@/lib/format";
import { recordAttendance } from "@/app/(app)/attendance/actions";
import { AttendanceStatusBadge } from "./attendance-status-badge";
import { cn } from "@/lib/utils";

const ICONS: Record<AttendanceEventType, typeof LogIn> = {
  check_in: LogIn,
  lunch_out: UtensilsCrossed,
  lunch_in: Coffee,
  check_out: LogOut,
};

type Props = {
  today: string;
  timezone: string;
  initial: (DayTimes & { status: string }) | null;
  expected: Partial<Record<AttendanceEventType, string | null>>;
};

function LiveClock({ timezone }: { timezone: string }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <p className="text-3xl font-semibold tracking-tight text-heading tabular-nums" aria-live="off">
      {now ? formatTime(now, timezone, true) : "--:--:-- --"}
    </p>
  );
}

function wallClock(t: string | null | undefined) {
  if (!t) return null;
  const [h, m] = t.split(":").map(Number);
  return `${String(((h! + 11) % 12) + 1).padStart(2, "0")}:${String(m).padStart(2, "0")} ${h! < 12 ? "AM" : "PM"}`;
}

/** Employee attendance panel: four actions + today's timeline. */
export function AttendancePanel({ today, timezone, initial, expected }: Props) {
  const router = useRouter();
  const [times, setTimes] = useState<DayTimes | null>(initial);
  const [pendingEvent, setPendingEvent] = useState<AttendanceEventType | null>(null);
  const [, startTransition] = useTransition();
  const locked = initial?.status === "verified";

  useEffect(() => setTimes(initial), [initial]);

  function act(event: AttendanceEventType) {
    setPendingEvent(event);
    startTransition(async () => {
      const res = await recordAttendance(event);
      setPendingEvent(null);
      if (!res.ok) {
        toast.error(res.error);
        router.refresh(); // resync if the state changed elsewhere
        return;
      }
      const at = res.data!.occurredAt;
      // Update the timeline immediately with the SERVER timestamp.
      setTimes((prev) => ({
        check_in_at: prev?.check_in_at ?? null,
        lunch_out_at: prev?.lunch_out_at ?? null,
        lunch_in_at: prev?.lunch_in_at ?? null,
        check_out_at: prev?.check_out_at ?? null,
        [`${event}_at`]: at,
      }));
      toast.success(`${ATTENDANCE_EVENT_LABEL[event]} recorded`, {
        description: `${formatDate(at, timezone)} at ${formatTime(at, timezone, true)}`,
      });
      router.refresh();
    });
  }

  const worked = workedDuration(times);
  const lunch = lunchDuration(times);

  return (
    <section className="overflow-hidden rounded-2xl border bg-card shadow-soft">
      <div className="bg-brand-gradient h-1" aria-hidden />
      <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[1fr_1.2fr]">
        {/* Clock + actions */}
        <div>
          <p className="text-xs text-muted-foreground">
            {formatDate(`${today}T12:00:00Z`, "UTC")} · {timezone}
          </p>
          <LiveClock timezone={timezone} />
          <div className="mt-1 flex items-center gap-2">
            <AttendanceStatusBadge status={times?.check_in_at ? initial?.status ?? "in_progress" : null} />
            {locked && (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <Lock className="size-3" /> Verified by Management – locked
              </span>
            )}
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2.5">
            {ATTENDANCE_STEPS.map(({ event }) => {
              const Icon = ICONS[event];
              const allowed = isActionAllowed(event, times, locked);
              const busy = pendingEvent === event;
              const isNext = allowed && ATTENDANCE_STEPS.find((s) => isActionAllowed(s.event, times, locked))?.event === event;
              return (
                <Button
                  key={event}
                  type="button"
                  size="lg"
                  disabled={!allowed || pendingEvent !== null}
                  onClick={() => act(event)}
                  className={cn(
                    "h-14 flex-col gap-0.5 rounded-xl text-sm",
                    isNext ? "bg-brand-gradient text-white shadow-soft hover:opacity-95" : "border border-border bg-card text-heading hover:bg-muted",
                  )}
                >
                  <span className="flex items-center gap-1.5">
                    {busy ? <Loader2 className="animate-spin" /> : <Icon />}
                    {ATTENDANCE_EVENT_LABEL[event]}
                  </span>
                  {expected[event] && (
                    <span className={cn("text-[10px] font-normal", isNext ? "text-white/85" : "text-muted-foreground")}>
                      Expected {wallClock(expected[event])}
                    </span>
                  )}
                </Button>
              );
            })}
          </div>
          <p className="mt-3 text-[11px] text-muted-foreground">
            Times are recorded by the server clock. Actions must follow the order Check-in → Lunch Out → Lunch In → Check-out.
          </p>
        </div>

        {/* Timeline */}
        <div>
          <h2 className="mb-3 text-sm font-semibold">Today&apos;s timeline</h2>
          <ol className="relative space-y-1 before:absolute before:top-4 before:bottom-4 before:left-[15px] before:w-px before:bg-border">
            {ATTENDANCE_STEPS.map(({ event, key }) => {
              const value = times?.[key];
              const Icon = ICONS[event];
              return (
                <li key={event} className="relative flex items-center gap-3 rounded-xl px-0 py-2">
                  <span
                    className={cn(
                      "relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full ring-4 ring-card",
                      value ? "bg-brand-gradient text-white" : "border bg-muted text-muted-foreground",
                    )}
                  >
                    <Icon className="size-4" />
                  </span>
                  <span className="flex-1 text-sm text-heading">{ATTENDANCE_EVENT_LABEL[event]}</span>
                  {value ? (
                    <motion.span
                      key={value}
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="text-sm font-medium text-heading tabular-nums"
                    >
                      {formatTime(value, timezone, true)}
                    </motion.span>
                  ) : (
                    <span className="text-sm text-muted-foreground/70">Not recorded</span>
                  )}
                </li>
              );
            })}
          </ol>
          <dl className="mt-4 grid grid-cols-2 gap-2 border-t pt-4 text-center">
            <div className="rounded-lg bg-muted/60 py-2">
              <dt className="text-[11px] text-muted-foreground">Lunch break</dt>
              <dd className="text-sm font-medium text-heading tabular-nums">{lunch ?? "—"}</dd>
            </div>
            <div className="rounded-lg bg-muted/60 py-2">
              <dt className="text-[11px] text-muted-foreground">Time worked</dt>
              <dd className="text-sm font-medium text-heading tabular-nums">{worked ?? "—"}</dd>
            </div>
          </dl>
        </div>
      </div>
    </section>
  );
}
