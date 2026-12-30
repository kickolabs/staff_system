import { CalendarHeart, PartyPopper } from "lucide-react";
import { weeklyHolidayLabel } from "@/lib/salary";

/** "Sunday – Weekly Holiday" / "Company Holiday – Christmas" banner for attendance views. */
export function DayTypeBanner({ date, kind, name, today }: { date: string; kind: "weekly_holiday" | "company_holiday" | "working"; name: string | null; today: boolean }) {
  if (kind === "working") return null;
  const weekly = kind === "weekly_holiday";
  const Icon = weekly ? CalendarHeart : PartyPopper;
  return (
    <div
      role="status"
      className={
        weekly
          ? "flex items-center gap-3 rounded-2xl border border-sky-500/25 bg-sky-500/10 px-4 py-3 text-sm text-sky-800"
          : "flex items-center gap-3 rounded-2xl border border-violet-500/25 bg-violet-500/10 px-4 py-3 text-sm text-violet-800"
      }
    >
      <Icon className="size-5 shrink-0" />
      <p>
        <span className="font-semibold">{weekly ? weeklyHolidayLabel(date) : `Company Holiday – ${name}`}</span>
        <span className="block text-xs opacity-90">
          Paid holiday – attendance is not required{today ? " today" : ""} and no salary is deducted.
        </span>
      </p>
    </div>
  );
}
