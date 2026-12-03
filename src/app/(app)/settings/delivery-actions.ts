"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession, requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { dispatchPending } from "@/lib/notifications/dispatch";
import { loadChannelConfig } from "@/lib/notifications/providers";
import type { ActionResult } from "@/lib/action-result";

const subscriptionSchema = z.object({
  endpoint: z.url().startsWith("https://").max(1000),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
});

/** Saves this browser's push subscription for the signed-in user (RLS: own rows). */
export async function savePushSubscription(input: unknown, userAgent: string): Promise<ActionResult> {
  const { profile } = await requireSession();
  const parsed = subscriptionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "This browser returned an invalid push subscription." };
  const supabase = await createClient();
  // Endpoint is unique; replace any previous owner's row for this browser.
  await supabase.from("push_subscriptions").delete().eq("endpoint", parsed.data.endpoint);
  const { error } = await supabase.from("push_subscriptions").insert({
    profile_id: profile.id,
    platform: "web",
    endpoint: parsed.data.endpoint,
    p256dh: parsed.data.keys.p256dh,
    auth_secret: parsed.data.keys.auth,
    user_agent: userAgent.slice(0, 300),
  });
  if (error) return { ok: false, error: "Push notifications could not be enabled." };
  revalidatePath("/settings");
  return { ok: true, message: "Push notifications enabled on this device" };
}

export async function removePushSubscription(endpoint: string): Promise<ActionResult> {
  await requireSession();
  const supabase = await createClient();
  await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
  revalidatePath("/settings");
  return { ok: true, message: "Push notifications turned off on this device" };
}

/**
 * Sends a test notification to the signed-in Management user through every
 * channel they enabled, then runs the delivery worker immediately so the
 * result shows in Delivery history.
 */
export async function sendTestNotification(): Promise<ActionResult> {
  const { profile } = await requireSuperAdmin();
  const admin = createAdminClient();
  const { error } = await admin.rpc("emit_notification_event", {
    p_event_type: "system.test",
    p_dedupe_key: `test:${profile.id}:${Date.now()}`,
    p_category: "system",
    p_actor_id: null as unknown as string, // system event: SQL accepts NULL; generated type is over-strict
    p_title: "MG-OCC – TEST NOTIFICATION",
    p_body: `This is a test from MG-OCC for ${profile.full_name}. If you received it, this channel works.`,
    p_link: "/settings?tab=channels",
    p_recipients: [profile.id],
  });
  if (error) return { ok: false, error: "The test notification could not be created." };
  const summary = await dispatchPending({ db: admin, config: loadChannelConfig(), onlyRecipient: profile.id });
  revalidatePath("/settings");
  return {
    ok: true,
    message: summary.channels.length
      ? `Test queued – ${summary.sent} sent, ${summary.retried} will retry, ${summary.failed} failed. See Delivery history.`
      : "Test sent to the website notification centre. No external channel is connected yet.",
  };
}

/** Management can run the delivery worker on demand (also runs every minute in production). */
export async function runDeliveryNow(): Promise<ActionResult> {
  await requireSuperAdmin();
  const s = await dispatchPending({ db: createAdminClient(), config: loadChannelConfig() });
  revalidatePath("/settings");
  if (!s.channels.length) return { ok: true, message: "No external channel is connected – nothing to send." };
  return { ok: true, message: `Processed ${s.claimed}: ${s.sent} sent, ${s.retried} retrying, ${s.failed} failed, ${s.fallbacks} moved to a backup channel.` };
}
