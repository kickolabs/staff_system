// =============================================================================
// MG-OCC · Phase 11 delivery-engine tests (plan §15.2–15.17).
// Runs the REAL engine against the REAL database with FAKE providers (no
// message ever leaves the machine). A temporary Management test account is
// the only recipient processed (onlyRecipient), so real queued messages are
// never touched. Everything is removed at the end.
//   pnpm test:delivery   (dev server must be running for the route checks)
// =============================================================================
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/lib/types/database";
import { applyWhatsAppWebhook, dispatchPending } from "../src/lib/notifications/dispatch";
import { verifyMetaSignature, type ChannelConfig, type PushSender } from "../src/lib/notifications/providers";
import { createHmac } from "node:crypto";

const db = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const BASE = process.env.SMOKE_BASE_URL ?? "http://localhost:3000";
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) passed++;
  else failed++;
  console.log(`  ${ok ? "✔" : "✖"} ${name}${!ok && detail ? `  → ${detail}` : ""}`);
};

const stamp = Date.now();
const FAKE_TOKEN = `FAKE-WA-TOKEN-${stamp}`;
const config: ChannelConfig = {
  portalUrl: "https://staff.maverickghouse.com",
  whatsapp: { token: FAKE_TOKEN, phoneNumberId: "1234567890", apiVersion: "v21.0", baseUrl: "https://wa.mock", templateName: "mgocc_alert", templateLang: "en" },
  push: { publicKey: "test-public", privateKey: "test-private", subject: "mailto:test@example.com" },
  sms: { provider: "twilio", accountSid: "ACtest", authToken: "sms-secret", from: "+10000000000", baseUrl: "https://sms.mock" },
  email: { provider: "resend", apiKey: "email-secret", from: "MG-OCC <alerts@example.com>", baseUrl: "https://email.mock" },
};

// ----------------------------------------------------------- fake providers
type Mode = "ok" | "503" | "500" | "400" | "slow";
let waMode: Mode = "ok";
const calls: { url: string; body: string; auth: string | null }[] = [];
let waCounter = 0;
const fakeFetch: typeof fetch = async (input, init) => {
  const url = String(input);
  const body = String(init?.body ?? "");
  calls.push({ url, body, auth: new Headers(init?.headers).get("authorization") });
  if (url.startsWith("https://wa.mock")) {
    if (waMode === "slow") await new Promise((r) => setTimeout(r, 150));
    if (waMode === "503") return new Response(JSON.stringify({ error: { message: "Service unavailable", code: 131016 } }), { status: 503 });
    if (waMode === "500") return new Response(JSON.stringify({ error: { message: "Internal error" } }), { status: 500 });
    if (waMode === "400") return new Response(JSON.stringify({ error: { message: "Recipient not on WhatsApp", code: 131026 } }), { status: 400 });
    return new Response(JSON.stringify({ messages: [{ id: `wamid.TEST.${++waCounter}.${stamp}` }] }), { status: 200 });
  }
  if (url.startsWith("https://sms.mock")) return new Response(JSON.stringify({ sid: `SM${stamp}` }), { status: 201 });
  if (url.startsWith("https://email.mock")) return new Response(JSON.stringify({ id: `em_${stamp}` }), { status: 200 });
  throw new TypeError("fetch failed");
};
let pushMode: "ok" | "410" = "ok";
const fakePush: PushSender = async () => {
  if (pushMode === "410") throw Object.assign(new Error("Gone"), { statusCode: 410 });
  return { statusCode: 201 };
};

let adminId = "";
const emit = async (key: string, title = "MG-OCC – TASK UPDATE") => {
  const { data, error } = await db.rpc("emit_notification_event", {
    p_event_type: "task.created",
    p_dedupe_key: `delivery-test:${stamp}:${key}`,
    p_category: "task",
    p_actor_id: null as unknown as string,
    p_title: title,
    p_body: `Employee: Test\nActivity: Task Created\nTask: Delivery ${key}`,
    p_link: "/tasks",
    p_recipients: [adminId],
  });
  if (error) throw new Error(error.message);
  return data as string | null;
};
const deliveriesFor = async (eventId: string) =>
  (await db.from("notification_deliveries").select("*").eq("event_id", eventId).order("created_at")).data ?? [];
const run = (cfg: ChannelConfig = config) => dispatchPending({ db, config: cfg, fetchImpl: fakeFetch, pushSender: fakePush, onlyRecipient: adminId });
const makeDue = (id: string) => db.from("notification_deliveries").update({ next_attempt_at: new Date(Date.now() - 1000).toISOString() }).eq("id", id);

try {
  // --------------------------------------------------------------- setup
  const email = `mgocc-delivery-${stamp}@example.com`;
  const { data: u, error: uErr } = await db.auth.admin.createUser({ email, password: `Tmp-${stamp}-x9`, email_confirm: true });
  if (uErr || !u.user) throw new Error(`Could not create test admin: ${uErr?.message}`);
  adminId = u.user.id;
  await db.from("profiles").insert({ id: adminId, full_name: `[DLV-TEST ${stamp}] Admin`, employee_id: `MG-DLV-${String(stamp).slice(-6)}`, email, role: "super_admin", status: "active" });
  await db.from("notification_preferences").insert({
    profile_id: adminId, display_name: "Delivery Test", whatsapp_number: "+919800000001", mobile_number: "+919800000002", email,
    preferred_channel: "whatsapp", whatsapp_enabled: true, website_enabled: true, push_enabled: true, sms_enabled: true, email_enabled: false,
  });

  console.log("Queueing (§15.13, §15.17 tests 1 & 10)");
  const e1 = (await emit("one"))!;
  const { data: inApp } = await db.from("notifications").select("id").eq("event_id", e1).eq("recipient_id", adminId);
  check("In-app notification created", inApp?.length === 1);
  let d1 = await deliveriesFor(e1);
  check("Exactly one external delivery queued (preferred channel only)", d1.length === 1 && d1[0]!.channel === "whatsapp", JSON.stringify(d1.map((d) => d.channel)));
  check("Recipient is the registered WhatsApp number", d1[0]?.recipient_address === "+919800000001");
  const dup = await emit("one");
  check("Same event again → ignored, no second delivery (test 10)", dup === null && (await deliveriesFor(e1)).length === 1);

  console.log("\nNot configured → stays pending (§15B)");
  const none = await run({ portalUrl: config.portalUrl });
  d1 = await deliveriesFor(e1);
  check("No channels configured: nothing claimed, still Pending", none.claimed === 0 && d1[0]!.status === "pending");

  console.log("\nSuccessful WhatsApp send (§15.2, §15.14)");
  calls.length = 0;
  const s1 = await run();
  d1 = await deliveriesFor(e1);
  check("Accepted by provider → status Sent (not Delivered)", s1.sent === 1 && d1[0]!.status === "sent" && !d1[0]!.delivered_at, `${d1[0]!.status}`);
  check("Provider message id recorded", Boolean(d1[0]!.provider_message_id?.startsWith("wamid.TEST")));
  const req = JSON.parse(calls[0]!.body);
  check("Uses the approved template", req.type === "template" && req.template.name === "mgocc_alert");
  check("Template parameters contain no newlines", req.template.components[0].parameters.every((p: { text: string }) => !/[\n\t]/.test(p.text)));
  check("Sent to the number digits only", req.to === "919800000001");
  check("Includes a secure portal link", req.template.components[0].parameters[2].text === "https://staff.maverickghouse.com/tasks");
  check("Authorised with the server-side token", calls[0]!.auth === `Bearer ${FAKE_TOKEN}`);
  const { data: logs } = await db.from("notification_provider_logs").select("payload").eq("delivery_id", d1[0]!.id);
  check("Provider response logged", (logs?.length ?? 0) >= 1);
  check("Secrets never written to logs", !JSON.stringify(logs).includes(FAKE_TOKEN) && !JSON.stringify(d1).includes(FAKE_TOKEN));

  console.log("\nDelivery-status webhook");
  const wamid = d1[0]!.provider_message_id!;
  const hook = (status: string, ts = Math.floor(Date.now() / 1000)) => ({ entry: [{ changes: [{ value: { statuses: [{ id: wamid, status, timestamp: String(ts), recipient_id: "919800000001" }] } }] }] });
  await applyWhatsAppWebhook(db, hook("delivered"));
  d1 = await deliveriesFor(e1);
  check("Webhook 'delivered' → Delivered with time", d1[0]!.status === "delivered" && Boolean(d1[0]!.delivered_at));
  const { data: pv } = await db.from("notification_preferences").select("whatsapp_verified_at").eq("profile_id", adminId).single();
  check("Delivered message verifies the WhatsApp number", Boolean(pv?.whatsapp_verified_at));
  await applyWhatsAppWebhook(db, hook("read"));
  await applyWhatsAppWebhook(db, hook("sent"));
  d1 = await deliveriesFor(e1);
  check("'read' recorded; late 'sent' callback does not move status backwards", d1[0]!.status === "read" && Boolean(d1[0]!.read_at));

  console.log("\nTemporary failure → retry with back-off (§15.14)");
  const e2 = (await emit("two"))!;
  waMode = "503";
  await run();
  let d2 = await deliveriesFor(e2);
  const waitMin = (new Date(d2[0]!.next_attempt_at).getTime() - Date.now()) / 60000;
  check("503 → kept Pending, retry 1, next attempt ≈ 1 min", d2[0]!.status === "pending" && d2[0]!.retry_count === 1 && waitMin > 0.5 && waitMin < 1.5, `${d2[0]!.status} r=${d2[0]!.retry_count} wait=${waitMin.toFixed(2)}`);
  check("Error message recorded", Boolean(d2[0]!.error_message?.includes("503")));
  const notDue = await run();
  check("Not retried before it is due", notDue.claimed === 0);
  waMode = "ok";
  await makeDue(d2[0]!.id);
  await run();
  d2 = await deliveriesFor(e2);
  check("Retry succeeds → Sent", d2[0]!.status === "sent" && d2[0]!.retry_count === 1);

  console.log("\nProvider down → failure logged, fallback applied (§15.17 test 9)");
  const e3 = (await emit("three"))!;
  await db.from("notification_deliveries").update({ max_retries: 2 }).eq("event_id", e3);
  waMode = "500";
  await run();
  let d3 = await deliveriesFor(e3);
  await makeDue(d3[0]!.id);
  const sFail = await run();
  d3 = await deliveriesFor(e3);
  const wa3 = d3.find((d) => d.channel === "whatsapp")!;
  check("Retries exhausted → WhatsApp marked Failed", wa3.status === "failed" && wa3.retry_count === 2, `${wa3.status} r=${wa3.retry_count}`);
  check("Fallback queued to Push (next priority)", sFail.fallbacks === 1 && d3.some((d) => d.channel === "push" && d.status === "pending"));
  const { data: keep } = await db.from("notifications").select("id").eq("event_id", e3);
  check("In-app notification still retained", keep?.length === 1);
  await run(); // push: no browser subscribed → permanent → fallback to SMS
  d3 = await deliveriesFor(e3);
  check("Push with no subscribed browser fails → falls back to SMS", d3.find((d) => d.channel === "push")?.status === "failed" && d3.some((d) => d.channel === "sms"));
  await run();
  d3 = await deliveriesFor(e3);
  check("SMS backup sent", d3.find((d) => d.channel === "sms")?.status === "sent", JSON.stringify(d3.map((d) => `${d.channel}:${d.status}`)));
  const { count: logCount } = await db.from("notification_provider_logs").select("id", { count: "exact", head: true }).in("delivery_id", d3.map((d) => d.id));
  check("Every attempt logged", (logCount ?? 0) >= 4, String(logCount));

  console.log("\nPermanent provider error → immediate fallback");
  const e4 = (await emit("four"))!;
  waMode = "400";
  await run();
  const d4 = await deliveriesFor(e4);
  check("Non-retryable error fails at once (no retries)", d4.find((d) => d.channel === "whatsapp")?.status === "failed" && d4.find((d) => d.channel === "whatsapp")?.retry_count === 1);
  check("…and the next channel is queued", d4.some((d) => d.channel === "push"));
  waMode = "ok";

  console.log("\nChanging the WhatsApp number (§15.17 test 11)");
  await db.from("notification_preferences").update({ whatsapp_number: "+919811111111" }).eq("profile_id", adminId);
  const { data: pv2 } = await db.from("notification_preferences").select("whatsapp_verified_at").eq("profile_id", adminId).single();
  check("New number is marked unverified", pv2?.whatsapp_verified_at === null);
  const e5 = (await emit("five"))!;
  calls.length = 0;
  await run();
  check("Future notifications go to the new number", (await deliveriesFor(e5))[0]?.recipient_address === "+919811111111" && JSON.parse(calls[0]!.body).to === "919811111111");

  console.log("\nWeb Push (§15.11)");
  await db.from("notification_preferences").update({ preferred_channel: "push" }).eq("profile_id", adminId);
  const { data: sub } = await db
    .from("push_subscriptions")
    .insert({ profile_id: adminId, endpoint: `https://push.mock/${stamp}`, p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth_secret: "tBHItJI5svbpez7KI4CCXg" })
    .select("id")
    .single();
  const e6 = (await emit("six"))!;
  await run();
  check("Push to a subscribed browser → Sent", (await deliveriesFor(e6)).find((d) => d.channel === "push")?.status === "sent");
  pushMode = "410";
  const e7 = (await emit("seven"))!;
  await run();
  const { data: gone } = await db.from("push_subscriptions").select("id").eq("id", sub!.id);
  check("Expired subscription (410) is removed", gone?.length === 0);
  check("…and the message falls back to the next channel", (await deliveriesFor(e7)).some((d) => d.channel !== "push"));
  pushMode = "ok";
  await db.from("notification_preferences").update({ preferred_channel: "whatsapp" }).eq("profile_id", adminId);

  console.log("\nTwo workers at once → every message sent once");
  // Drain anything still queued from earlier steps (e.g. fallbacks) first.
  for (let i = 0; i < 5 && (await run()).claimed > 0; i++);
  waMode = "slow";
  const many = await Promise.all([1, 2, 3, 4, 5].map((n) => emit(`many-${n}`)));
  calls.length = 0;
  await Promise.all([run(), run()]);
  const all = (await Promise.all(many.map((id) => deliveriesFor(id!)))).flat().filter((d) => d.channel === "whatsapp");
  const waCalls = calls.filter((c) => c.url.startsWith("https://wa.mock"));
  const perMessage = [1, 2, 3, 4, 5].map((n) => waCalls.filter((c) => c.body.includes(`Delivery many-${n}`)).length);
  check("Each of 5 messages sent exactly once (no double send)", perMessage.every((c) => c === 1), `per message=${perMessage.join(",")} total calls=${waCalls.length}`);
  check("…all 5 marked Sent", all.length === 5 && all.every((d) => d.status === "sent"));
  waMode = "ok";

  console.log("\nSecurity of the endpoints (§15.16, test 12)");
  const body = JSON.stringify({ entry: [] });
  check("Valid Meta signature accepted", verifyMetaSignature(body, `sha256=${createHmac("sha256", "s3cret").update(body).digest("hex")}`, "s3cret"));
  check("Wrong signature rejected", !verifyMetaSignature(body, `sha256=${"0".repeat(64)}`, "s3cret"));
  check("Missing app secret rejects everything", !verifyMetaSignature(body, "sha256=abc", undefined));
  const w1 = await fetch(`${BASE}/api/webhooks/whatsapp`, { method: "POST", body, headers: { "content-type": "application/json" }, redirect: "manual" });
  check("Webhook without signature → 401", w1.status === 401, String(w1.status));
  const w2 = await fetch(`${BASE}/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=123`, { redirect: "manual" });
  check("Webhook verification with wrong token → 403", w2.status === 403, String(w2.status));
  const w3 = await fetch(`${BASE}/api/notifications/dispatch`, { method: "POST", redirect: "manual" });
  check("Dispatch endpoint refuses callers without the secret", w3.status === 401 || w3.status === 503, String(w3.status));
  const w4 = await fetch(`${BASE}/api/notifications/dispatch`, { method: "POST", headers: { authorization: "Bearer guess" }, redirect: "manual" });
  check("Dispatch endpoint refuses a wrong secret", w4.status === 401 || w4.status === 503, String(w4.status));
} catch (e) {
  failed++;
  console.error(`\n✖ ${(e as Error).message}`);
} finally {
  if (adminId) {
    const { data: evs } = await db.from("notification_events").select("id").like("dedupe_key", `delivery-test:${stamp}:%`);
    if (evs?.length) await db.from("notification_events").delete().in("id", evs.map((e) => e.id)); // cascades deliveries/notifications/logs
    await db.from("notification_deliveries").delete().eq("recipient_profile_id", adminId);
    await db.from("push_subscriptions").delete().eq("profile_id", adminId);
    await db.from("notification_preferences").delete().eq("profile_id", adminId);
    await db.from("notification_events").delete().eq("subject_profile_id", adminId);
    await db.auth.admin.deleteUser(adminId);
  }
  console.log(`\nTest data removed.\nResult: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
