import "server-only";

import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { applyWhatsAppWebhook } from "@/lib/notifications/dispatch";
import { verifyMetaSignature } from "@/lib/notifications/providers";

export const dynamic = "force-dynamic";

/**
 * WhatsApp Business Cloud API webhook (plan §15.14 delivery tracking).
 * GET  – Meta's one-time verification handshake (hub.verify_token).
 * POST – delivery status callbacks; rejected unless the X-Hub-Signature-256
 *        HMAC matches WHATSAPP_APP_SECRET.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const expected = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  const token = url.searchParams.get("hub.verify_token") ?? "";
  const match =
    Boolean(expected) &&
    token.length === expected!.length &&
    timingSafeEqual(Buffer.from(token), Buffer.from(expected!));
  if (url.searchParams.get("hub.mode") === "subscribe" && match) {
    return new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

export async function POST(request: Request) {
  const raw = await request.text();
  if (!verifyMetaSignature(raw, request.headers.get("x-hub-signature-256"), process.env.WHATSAPP_APP_SECRET)) {
    return new Response("Invalid signature", { status: 401 });
  }
  try {
    const result = await applyWhatsAppWebhook(createAdminClient(), JSON.parse(raw));
    return Response.json(result);
  } catch (e) {
    console.error("[whatsapp-webhook]", e);
    // 200 so Meta does not retry forever on a payload we cannot parse
    return Response.json({ updated: 0 });
  }
}
