import "server-only";

import { createClient } from "@/lib/supabase/server";

export type CalendarItem = {
  kind: "meeting" | "event";
  id: string;
  title: string;
  date: string;
  start: string | null;
  end: string | null;
  status: string;
  platform: string | null;
  link: string | null;
  href: string;
};

/**
 * Meetings and company events between two dates. Both queries run as the
 * signed-in user, so RLS shows employees only meetings they organise or attend
 * and events meant for them; Management sees everything.
 */
export async function calendarItems(from: string, to: string): Promise<CalendarItem[]> {
  const supabase = await createClient();
  const [m, e] = await Promise.all([
    supabase
      .from("meetings")
      .select("id, title, meeting_date, start_time, end_time, status, platform, meeting_link")
      .gte("meeting_date", from)
      .lte("meeting_date", to)
      .order("meeting_date")
      .order("start_time"),
    supabase
      .from("company_events")
      .select("id, title, event_date, start_time, end_time, status")
      .gte("event_date", from)
      .lte("event_date", to)
      .order("event_date")
      .order("start_time", { nullsFirst: true }),
  ]);
  if (m.error) throw new Error(`Could not load meetings: ${m.error.message}`);
  if (e.error) throw new Error(`Could not load events: ${e.error.message}`);
  return [
    ...(m.data ?? []).map((x) => ({
      kind: "meeting" as const,
      id: x.id,
      title: x.title,
      date: x.meeting_date,
      start: x.start_time,
      end: x.end_time,
      status: x.status,
      platform: x.platform,
      link: x.meeting_link,
      href: `/meetings/${x.id}`,
    })),
    ...(e.data ?? []).map((x) => ({
      kind: "event" as const,
      id: x.id,
      title: x.title,
      date: x.event_date,
      start: x.start_time,
      end: x.end_time,
      status: x.status,
      platform: null,
      link: null,
      href: `/events/${x.id}`,
    })),
  ];
}
