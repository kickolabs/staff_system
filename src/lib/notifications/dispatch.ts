/**
 * Notification delivery engine (plan §15.14, 15.16):
 *   claim due deliveries → send via provider → record result
 *   → retry temporary failures with back-off → on permanent failure queue the
 *   next channel (fallback) → provider webhooks later move "sent" → delivered/read.
 *
 * Runs with the SERVICE-ROLE client from trusted server code only
 * (/api/notifications/dispatch, Settings "send test"). Dependencies are
 * injectable so the engine can be tested without real providers.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/types/database";
import {
  configuredChannels,
  sendEmail,
  sendPush,
  sendSms,
  sendWhatsApp,
  webPushSender,
  type ChannelConfig,
  type OutgoingMessage,
  type PushSender,
  type SendResult,
} from "./providers";

type Db = SupabaseClient<Database>;

/** Minutes to wait before retry n (1st, 2nd, …). */
export const BACKOFF_MINUTES = [1, 5, 15, 60, 180];

export type DispatchSummary = { claimed: number; sent: number; retried: number; failed: number; fallbacks: number; channels: string[] };

/** Never store secrets or full numbers in provider logs. */
function redact(value: unknown): Json {
  const json = JSON.stringify(value ?? null, (k, v) =>
    /token|authorization|secret|password|api_?key|auth$/i.test(k) ? "[redacted]" : typeof v === "string" && /^\+?\d{10,15}$/.test(v) ? `${v.slice(0, 3)}…${v.slice(-3)}` : v,
  );
  return JSON.parse(json) as Json;
}

export async function dispatchPending(opts: {
  db: Db;
  config: ChannelConfig;
  fetchImpl?: typeof fetch;
  pushSender?: PushSender;
  limit?: number;
  /** Process only this recipient's deliveries (tests / targeted runs). */
  onlyRecipient?: string;
}): Promise<DispatchSummary> {
  const { db, config } = opts;
  const fetchImpl = opts.fetchImpl ?? fetch;
  const pushSender = opts.pushSender ?? webPushSender;
  const channels = configuredChannels(config);
  const summary: DispatchSummary = { claimed: 0, sent: 0, retried: 0, failed: 0, fallbacks: 0, channels };
  if (!channels.length) return summary; // nothing configured: deliveries stay "pending"

  const { data: claimed, error } = await db.rpc("claim_notification_deliveries", {
    p_channels: channels,
    p_limit: opts.limit ?? 25,
    ...(opts.onlyRecipient ? { p_recipient: opts.onlyRecipient } : {}),
  });
  if (error) throw new Error(`Could not claim deliveries: ${error.message}`);
  if (!claimed?.length) return summary;
  summary.claimed = claimed.length;

  const { data: events } = await db
    .from("notification_events")
    .select("id, title, body, link")
    .in("id", [...new Set(claimed.map((d) => d.event_id))]);
  const eventById = new Map((events ?? []).map((e) => [e.id, e]));

  for (const d of claimed) {
    const ev = eventById.get(d.event_id);
    const msg: OutgoingMessage = {
      title: ev?.title ?? "MG-OCC notification",
      body: ev?.body ?? d.message,
      link: ev?.link ? `${config.portalUrl.replace(/\/$/, "")}${ev.link}` : null,
      text: d.message,
    };

    let result: SendResult;
    let provider: string = d.channel;
    let expiredSubs: string[] = [];
    if (d.channel === "whatsapp" && config.whatsapp) {
      provider = "whatsapp_cloud_api";
      result = d.recipient_address
        ? await sendWhatsApp(config.whatsapp, d.recipient_address, msg, fetchImpl)
        : { ok: false, retryable: false, error: "No WhatsApp number", response: null };
    } else if (d.channel === "sms" && config.sms) {
      provider = config.sms.provider;
      result = d.recipient_address ? await sendSms(config.sms, d.recipient_address, msg, fetchImpl) : { ok: false, retryable: false, error: "No mobile number", response: null };
    } else if (d.channel === "email" && config.email) {
      provider = config.email.provider;
      result = d.recipient_address ? await sendEmail(config.email, d.recipient_address, msg, fetchImpl) : { ok: false, retryable: false, error: "No email address", response: null };
    } else if (d.channel === "push" && config.push) {
      provider = "web_push";
      const { data: subs } = await db
        .from("push_subscriptions")
        .select("id, endpoint, p256dh, auth_secret")
        .eq("profile_id", d.recipient_profile_id ?? "00000000-0000-0000-0000-000000000000")
        .eq("platform", "web");
      const r = await sendPush(config.push, subs ?? [], msg, pushSender);
      expiredSubs = r.expired;
      result = r;
    } else {
      result = { ok: false, retryable: true, error: "Channel not configured", response: null };
    }

    if (expiredSubs.length) await db.from("push_subscriptions").delete().in("id", expiredSubs);
    await db.from("notification_provider_logs").insert({
      delivery_id: d.id,
      provider,
      direction: "response",
      status_code: result.ok ? 200 : null,
      payload: redact({ ok: result.ok, error: result.ok ? null : result.error, response: result.response }),
    });

    const now = new Date();
    if (result.ok) {
      // Accepted by the provider ≠ delivered: status stays "sent" until a webhook confirms.
      await db
        .from("notification_deliveries")
        .update({
          status: "sent",
          provider,
          provider_message_id: result.providerMessageId,
          provider_response: redact(result.response),
          sent_at: now.toISOString(),
          error_message: null,
        })
        .eq("id", d.id);
      summary.sent++;
      continue;
    }

    const attempt = d.retry_count + 1;
    if (result.retryable && attempt < d.max_retries) {
      const wait = BACKOFF_MINUTES[Math.min(attempt - 1, BACKOFF_MINUTES.length - 1)]!;
      await db
        .from("notification_deliveries")
        .update({
          status: "pending",
          provider,
          retry_count: attempt,
          next_attempt_at: new Date(now.getTime() + wait * 60000).toISOString(),
          error_message: result.error,
          provider_response: redact(result.response),
        })
        .eq("id", d.id);
      summary.retried++;
    } else {
      await db
        .from("notification_deliveries")
        .update({ status: "failed", provider, retry_count: attempt, error_message: result.error, provider_response: redact(result.response) })
        .eq("id", d.id);
      summary.failed++;
      const { data: fb } = await db.rpc("queue_fallback_delivery", { p_delivery_id: d.id });
      if (fb) summary.fallbacks++;
    }
  }
  return summary;
}

// ----------------------------------------------------------- WhatsApp webhook
type WaStatus = { id?: string; status?: string; timestamp?: string; recipient_id?: string; errors?: { code?: number; title?: string; message?: string }[] };
const ORDER: Record<string, number> = { pending: 0, processing: 0, sent: 1, delivered: 2, read: 3, failed: 4 };

/**
 * Applies WhatsApp delivery-status callbacks (sent → delivered → read, or
 * failed). Status never moves backwards. A delivered/read message also marks
 * the recipient's WhatsApp number as verified (plan §15 test 11).
 */
export async function applyWhatsAppWebhook(db: Db, payload: unknown): Promise<{ updated: number }> {
  const statuses: WaStatus[] = [];
  for (const entry of ((payload as { entry?: unknown[] })?.entry ?? []) as { changes?: { value?: { statuses?: WaStatus[] } }[] }[]) {
    for (const change of entry.changes ?? []) statuses.push(...(change.value?.statuses ?? []));
  }
  let updated = 0;
  for (const s of statuses) {
    if (!s.id || !s.status || !(s.status in ORDER)) continue;
    const { data: d } = await db
      .from("notification_deliveries")
      .select("id, status, recipient_profile_id, recipient_address")
      .eq("provider", "whatsapp_cloud_api")
      .eq("provider_message_id", s.id)
      .maybeSingle();
    if (!d) continue;
    await db.from("notification_provider_logs").insert({ delivery_id: d.id, provider: "whatsapp_cloud_api", direction: "webhook", payload: redact(s) });
    if (s.status !== "failed" && ORDER[s.status]! <= ORDER[d.status]!) continue; // ignore out-of-order callbacks
    const at = s.timestamp ? new Date(Number(s.timestamp) * 1000).toISOString() : new Date().toISOString();
    const patch: Database["public"]["Tables"]["notification_deliveries"]["Update"] = { status: s.status as "sent" | "delivered" | "read" | "failed" };
    if (s.status === "delivered") patch.delivered_at = at;
    if (s.status === "read") patch.read_at = at;
    if (s.status === "failed") patch.error_message = s.errors?.map((e) => `${e.code ?? ""} ${e.title ?? e.message ?? ""}`.trim()).join("; ") || "Delivery failed";
    await db.from("notification_deliveries").update(patch).eq("id", d.id);
    updated++;
    if ((s.status === "delivered" || s.status === "read") && d.recipient_profile_id && d.recipient_address) {
      await db
        .from("notification_preferences")
        .update({ whatsapp_verified_at: at })
        .eq("profile_id", d.recipient_profile_id)
        .eq("whatsapp_number", d.recipient_address)
        .is("whatsapp_verified_at", null);
    }
    if (s.status === "failed") await db.rpc("queue_fallback_delivery", { p_delivery_id: d.id });
  }
  return { updated };
}
