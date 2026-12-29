/**
 * Optional Google Meet link generation through the Google Calendar API
 * (plan "Additional features" §3.3). Server-side only; credentials come from
 * environment variables and never reach the browser.
 *
 * Requires a Google Workspace service account with domain-wide delegation
 * for the scope https://www.googleapis.com/auth/calendar.events, acting as
 * GOOGLE_IMPERSONATE_EMAIL (a real Workspace user who "owns" the events).
 * Without these settings MG-OCC falls back to manual Meet link entry.
 *
 * No `import "server-only"` so it can be tested with a fake fetch; only
 * server code imports it.
 */
import { createSign } from "node:crypto";

export type GoogleConfig = {
  clientEmail: string;
  privateKey: string;
  impersonate: string;
  calendarId: string;
  timezone: string;
};

export function loadGoogleConfig(env: Record<string, string | undefined> = process.env, timezone = "Asia/Kolkata"): GoogleConfig | null {
  const v = (k: string) => env[k]?.trim() || undefined;
  const clientEmail = v("GOOGLE_SERVICE_ACCOUNT_EMAIL");
  const privateKey = v("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY")?.replace(/\\n/g, "\n");
  const impersonate = v("GOOGLE_IMPERSONATE_EMAIL");
  if (!clientEmail || !privateKey || !impersonate) return null;
  return { clientEmail, privateKey, impersonate, calendarId: v("GOOGLE_CALENDAR_ID") ?? "primary", timezone };
}

const b64url = (input: string | Buffer) => Buffer.from(input).toString("base64url");

/** Signed JWT assertion for Google's OAuth token endpoint (RS256). */
export function serviceAccountAssertion(cfg: GoogleConfig, now = Math.floor(Date.now() / 1000)) {
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({
      iss: cfg.clientEmail,
      sub: cfg.impersonate,
      scope: "https://www.googleapis.com/auth/calendar.events",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  return `${header}.${claims}.${signer.sign(cfg.privateKey).toString("base64url")}`;
}

export type MeetRequest = { title: string; description?: string | null; date: string; start: string; end: string; requestId: string };
export type MeetResult = { ok: true; meetLink: string; eventId: string } | { ok: false; error: string };

/** Creates a Google Calendar event with a Meet conference and returns its link. */
export async function createGoogleMeet(cfg: GoogleConfig, req: MeetRequest, fetchImpl: typeof fetch = fetch): Promise<MeetResult> {
  try {
    const tokenRes = await fetchImpl("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: serviceAccountAssertion(cfg) }),
      signal: AbortSignal.timeout(15000),
    });
    const token = (await tokenRes.json()) as { access_token?: string; error_description?: string; error?: string };
    if (!tokenRes.ok || !token.access_token) {
      return { ok: false, error: `Google sign-in failed: ${token.error_description ?? token.error ?? tokenRes.status}` };
    }
    const hhmm = (t: string) => (t.length === 5 ? `${t}:00` : t);
    const evRes = await fetchImpl(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(cfg.calendarId)}/events?conferenceDataVersion=1`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token.access_token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          summary: req.title,
          description: req.description ?? "Scheduled from MG-OCC",
          start: { dateTime: `${req.date}T${hhmm(req.start)}`, timeZone: cfg.timezone },
          end: { dateTime: `${req.date}T${hhmm(req.end)}`, timeZone: cfg.timezone },
          conferenceData: { createRequest: { requestId: req.requestId, conferenceSolutionKey: { type: "hangoutsMeet" } } },
        }),
        signal: AbortSignal.timeout(15000),
      },
    );
    const ev = (await evRes.json()) as { id?: string; hangoutLink?: string; error?: { message?: string } };
    if (!evRes.ok || !ev.id) return { ok: false, error: `Google Calendar error: ${ev.error?.message ?? evRes.status}` };
    if (!ev.hangoutLink) return { ok: false, error: "Google created the event but returned no Meet link (Meet may be disabled for this account)." };
    return { ok: true, meetLink: ev.hangoutLink, eventId: ev.id };
  } catch (e) {
    return { ok: false, error: `Could not reach Google: ${(e as Error).message}` };
  }
}
