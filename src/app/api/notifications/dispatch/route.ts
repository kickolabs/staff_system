import "server-only";

import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { dispatchPending } from "@/lib/notifications/dispatch";
import { loadChannelConfig } from "@/lib/notifications/providers";

export const dynamic = "force-dynamic";

/**
 * Notification delivery worker endpoint. Called every minute by the scheduler
 * (pg_cron → pg_net, or Vercel Cron) with  Authorization: Bearer <CRON_SECRET>.
 * Never callable from the browser: no secret ⇒ 401, no CRON_SECRET set ⇒ 503.
 */
function authorised(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return null;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function handle(request: Request) {
  const ok = authorised(request);
  if (ok === null) return Response.json({ error: "Delivery worker not configured (CRON_SECRET missing)" }, { status: 503 });
  if (!ok) return Response.json({ error: "Unauthorised" }, { status: 401 });
  try {
    const summary = await dispatchPending({ db: createAdminClient(), config: loadChannelConfig() });
    return Response.json(summary, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[dispatch]", e);
    return Response.json({ error: "Dispatch failed" }, { status: 500 });
  }
}

export const GET = handle; // Vercel Cron uses GET
export const POST = handle;
