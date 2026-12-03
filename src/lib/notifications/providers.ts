/**
 * External notification providers (plan §15.2, 15.11, 15.12, 15.13).
 * Server-side only: credentials come from environment variables and are
 * never sent to the browser or stored in the database.
 *
 * NOTE: no `import "server-only"` here so the delivery engine can be tested
 * directly (scripts/test-delivery.ts). Only server code imports this module.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export type SendResult =
  | { ok: true; providerMessageId: string | null; response: unknown }
  | { ok: false; retryable: boolean; error: string; response: unknown };

export type ChannelConfig = {
  portalUrl: string;
  whatsapp?: {
    token: string;
    phoneNumberId: string;
    apiVersion: string;
    baseUrl: string;
    /** Approved Meta template (required for business-initiated messages). */
    templateName: string | null;
    templateLang: string;
  };
  push?: { publicKey: string; privateKey: string; subject: string };
  sms?: { provider: "twilio"; accountSid: string; authToken: string; from: string; baseUrl: string };
  email?: { provider: "resend"; apiKey: string; from: string; baseUrl: string };
};

/** Reads provider settings from the environment. Missing values ⇒ channel off. */
export function loadChannelConfig(env: Record<string, string | undefined> = process.env): ChannelConfig {
  const v = (k: string) => env[k]?.trim() || undefined;
  const cfg: ChannelConfig = { portalUrl: v("NEXT_PUBLIC_SITE_URL") ?? "https://staff.maverickghouse.com" };

  if (v("WHATSAPP_ACCESS_TOKEN") && v("WHATSAPP_PHONE_NUMBER_ID")) {
    cfg.whatsapp = {
      token: v("WHATSAPP_ACCESS_TOKEN")!,
      phoneNumberId: v("WHATSAPP_PHONE_NUMBER_ID")!,
      apiVersion: v("WHATSAPP_API_VERSION") ?? "v21.0",
      baseUrl: v("WHATSAPP_API_BASE") ?? "https://graph.facebook.com",
      templateName: v("WHATSAPP_TEMPLATE_NAME") ?? null,
      templateLang: v("WHATSAPP_TEMPLATE_LANG") ?? "en",
    };
  }
  if (v("NEXT_PUBLIC_VAPID_PUBLIC_KEY") && v("VAPID_PRIVATE_KEY")) {
    cfg.push = {
      publicKey: v("NEXT_PUBLIC_VAPID_PUBLIC_KEY")!,
      privateKey: v("VAPID_PRIVATE_KEY")!,
      subject: v("VAPID_SUBJECT") ?? "mailto:admin@maverickghouse.com",
    };
  }
  const smsKey = v("SMS_API_KEY");
  if (v("SMS_PROVIDER")?.toLowerCase() === "twilio" && smsKey?.includes(":") && v("SMS_SENDER_ID")) {
    const [accountSid, authToken] = smsKey.split(":", 2) as [string, string];
    cfg.sms = { provider: "twilio", accountSid, authToken, from: v("SMS_SENDER_ID")!, baseUrl: v("SMS_API_BASE") ?? "https://api.twilio.com" };
  }
  if (v("EMAIL_PROVIDER")?.toLowerCase() === "resend" && v("EMAIL_API_KEY") && v("EMAIL_FROM")) {
    cfg.email = { provider: "resend", apiKey: v("EMAIL_API_KEY")!, from: v("EMAIL_FROM")!, baseUrl: v("EMAIL_API_BASE") ?? "https://api.resend.com" };
  }
  return cfg;
}

export function configuredChannels(cfg: ChannelConfig): ("whatsapp" | "push" | "sms" | "email")[] {
  return (["whatsapp", "push", "sms", "email"] as const).filter((c) => Boolean(cfg[c]));
}

/** HTTP status → should we retry? (network/timeouts, 408, 429, 5xx) */
function retryableStatus(status: number) {
  return status === 408 || status === 429 || status >= 500;
}

async function readJson(res: Response) {
  const text = await res.text();
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { raw: text.slice(0, 500) };
  }
}

/** WhatsApp template parameters may not contain newlines/tabs or 4+ spaces. */
export function templateParam(text: string, max = 1000) {
  return text.replace(/[\r\n\t]+/g, " · ").replace(/ {4,}/g, "   ").trim().slice(0, max) || "-";
}

export type OutgoingMessage = { title: string; body: string; link: string | null; text: string };

// ---------------------------------------------------------------- WhatsApp
// WhatsApp error codes that are temporary (rate limit / service issues).
const WA_RETRYABLE = new Set([4, 80007, 130429, 131000, 131016, 131048, 131056, 133004]);

export async function sendWhatsApp(cfg: NonNullable<ChannelConfig["whatsapp"]>, to: string, msg: OutgoingMessage, fetchImpl: typeof fetch = fetch): Promise<SendResult> {
  const digits = to.replace(/\D/g, "");
  if (!/^\d{8,15}$/.test(digits)) return { ok: false, retryable: false, error: "Invalid WhatsApp number", response: null };
  const payload = cfg.templateName
    ? {
        messaging_product: "whatsapp",
        to: digits,
        type: "template",
        template: {
          name: cfg.templateName,
          language: { code: cfg.templateLang },
          components: [
            {
              type: "body",
              parameters: [
                { type: "text", text: templateParam(msg.title, 200) },
                { type: "text", text: templateParam(msg.body) },
                { type: "text", text: templateParam(msg.link ?? "-", 300) },
              ],
            },
          ],
        },
      }
    : // Free-form text only reaches a number that messaged MG-OCC in the last 24 h.
      { messaging_product: "whatsapp", to: digits, type: "text", text: { body: msg.text.slice(0, 4000), preview_url: false } };

  try {
    const res = await fetchImpl(`${cfg.baseUrl}/${cfg.apiVersion}/${cfg.phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });
    const json = await readJson(res);
    if (res.ok) {
      const id = (json.messages as { id?: string }[] | undefined)?.[0]?.id ?? null;
      return { ok: true, providerMessageId: id, response: json };
    }
    const err = (json.error ?? {}) as { code?: number; message?: string };
    const retryable = retryableStatus(res.status) || WA_RETRYABLE.has(Number(err.code));
    return { ok: false, retryable, error: `WhatsApp ${res.status}${err.code ? ` (${err.code})` : ""}: ${err.message ?? "request failed"}`, response: json };
  } catch (e) {
    return { ok: false, retryable: true, error: `WhatsApp network error: ${(e as Error).message}`, response: null };
  }
}

/** Verifies Meta's X-Hub-Signature-256 header for webhook requests. */
export function verifyMetaSignature(rawBody: string, header: string | null, appSecret: string | undefined): boolean {
  if (!appSecret || !header?.startsWith("sha256=")) return false;
  const expected = Buffer.from(createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex"), "hex");
  const given = Buffer.from(header.slice(7), "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

// -------------------------------------------------------------------- SMS
export async function sendSms(cfg: NonNullable<ChannelConfig["sms"]>, to: string, msg: OutgoingMessage, fetchImpl: typeof fetch = fetch): Promise<SendResult> {
  const text = `${msg.title}: ${msg.body.replace(/\s*\n\s*/g, "; ")}`.slice(0, 300) + (msg.link ? ` ${msg.link}` : "");
  try {
    const res = await fetchImpl(`${cfg.baseUrl}/2010-04-01/Accounts/${cfg.accountSid}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${cfg.accountSid}:${cfg.authToken}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ To: to, From: cfg.from, Body: text }),
      signal: AbortSignal.timeout(15000),
    });
    const json = await readJson(res);
    if (res.ok) return { ok: true, providerMessageId: (json.sid as string) ?? null, response: json };
    return { ok: false, retryable: retryableStatus(res.status), error: `SMS ${res.status}: ${(json.message as string) ?? "request failed"}`, response: json };
  } catch (e) {
    return { ok: false, retryable: true, error: `SMS network error: ${(e as Error).message}`, response: null };
  }
}

// ------------------------------------------------------------------ Email
export async function sendEmail(cfg: NonNullable<ChannelConfig["email"]>, to: string, msg: OutgoingMessage, fetchImpl: typeof fetch = fetch): Promise<SendResult> {
  try {
    const res = await fetchImpl(`${cfg.baseUrl}/emails`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: cfg.from,
        to: [to],
        subject: msg.title.slice(0, 200),
        text: `${msg.body}\n\n${msg.link ? `Open in MG-OCC: ${msg.link}\n\n` : ""}— MG-OCC · Maverick Ghouse Operations Control Centre`,
      }),
      signal: AbortSignal.timeout(15000),
    });
    const json = await readJson(res);
    if (res.ok) return { ok: true, providerMessageId: (json.id as string) ?? null, response: json };
    return { ok: false, retryable: retryableStatus(res.status), error: `Email ${res.status}: ${(json.message as string) ?? "request failed"}`, response: json };
  } catch (e) {
    return { ok: false, retryable: true, error: `Email network error: ${(e as Error).message}`, response: null };
  }
}

// ------------------------------------------------------------------- Push
export type PushSubscriptionRow = { id: string; endpoint: string; p256dh: string | null; auth_secret: string | null };
export type PushSender = (
  sub: { endpoint: string; keys: { p256dh: string; auth: string } },
  payload: string,
  vapid: { subject: string; publicKey: string; privateKey: string },
) => Promise<{ statusCode: number; body?: string }>;

/** Default sender: the `web-push` library (loaded lazily). */
export const webPushSender: PushSender = async (sub, payload, vapid) => {
  const webpush = (await import("web-push")).default;
  const res = await webpush.sendNotification(sub, payload, {
    vapidDetails: { subject: vapid.subject, publicKey: vapid.publicKey, privateKey: vapid.privateKey },
    TTL: 6 * 3600,
    urgency: "high",
  });
  return { statusCode: res.statusCode, body: res.body };
};

/**
 * Sends to every browser the person has enabled. Expired subscriptions
 * (404/410) are reported for removal. Success if at least one accepted it.
 */
export async function sendPush(
  cfg: NonNullable<ChannelConfig["push"]>,
  subs: PushSubscriptionRow[],
  msg: OutgoingMessage,
  sender: PushSender = webPushSender,
): Promise<SendResult & { expired: string[] }> {
  if (!subs.length) return { ok: false, retryable: false, error: "No browser has push notifications enabled", response: null, expired: [] };
  const payload = JSON.stringify({ title: msg.title, body: msg.body.slice(0, 500), url: msg.link ?? "/notifications" });
  const expired: string[] = [];
  const results: { id: string; status: number | string }[] = [];
  let accepted = 0;
  let retryable = false;
  for (const s of subs) {
    if (!s.p256dh || !s.auth_secret) continue;
    try {
      const r = await sender({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth_secret } }, payload, cfg);
      results.push({ id: s.id, status: r.statusCode });
      if (r.statusCode >= 200 && r.statusCode < 300) accepted++;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode ?? 0;
      results.push({ id: s.id, status: status || (e as Error).message });
      if (status === 404 || status === 410) expired.push(s.id);
      else if (!status || retryableStatus(status)) retryable = true;
    }
  }
  if (accepted > 0) return { ok: true, providerMessageId: null, response: { accepted, results }, expired };
  return { ok: false, retryable, error: expired.length === subs.length ? "All push subscriptions have expired" : "Push service did not accept the message", response: { results }, expired };
}
