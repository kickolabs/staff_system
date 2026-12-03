"use server";

import { revalidatePath } from "next/cache";
import { createClient as createPlainClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { publicEnv } from "@/lib/env";
import { fieldErrorsFrom, friendlyDbError, type ActionResult } from "@/lib/action-result";
import { changePasswordSchema, ownProfileSchema } from "@/lib/validation/staff";

/** Staff may change only their phone number and photo; HR fields are Management-only (DB guard). */
export async function updateOwnProfile(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { profile } = await requireSession();
  const parsed = ownProfileSchema.safeParse({ phone: typeof fd.get("phone") === "string" ? fd.get("phone") : "" });
  if (!parsed.success) return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fieldErrorsFrom(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update(parsed.data).eq("id", profile.id);
  if (error) return { ok: false, error: friendlyDbError(error, "Your profile could not be saved.") };
  revalidatePath("/profile");
  return { ok: true, message: "Profile saved" };
}

export async function changePassword(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { profile } = await requireSession();
  const get = (k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");
  const parsed = changePasswordSchema.safeParse({ current: get("current"), next: get("next"), confirm: get("confirm") });
  if (!parsed.success) return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fieldErrorsFrom(parsed.error) };

  // Re-verify the current password with a throwaway client (does not touch the browser session).
  const verifier = createPlainClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: wrong } = await verifier.auth.signInWithPassword({ email: profile.email, password: parsed.data.current });
  if (wrong) return { ok: false, error: "Your current password is incorrect.", fieldErrors: { current: "Incorrect password" } };
  await verifier.auth.signOut({ scope: "local" });

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.next });
  if (error) return { ok: false, error: "The password could not be changed. Please try again." };

  await createAdminClient().auth.admin.updateUserById(profile.id, { app_metadata: { must_change_password: false } });
  revalidatePath("/", "layout");
  return { ok: true, message: "Password changed" };
}

/**
 * Saves a profile photo uploaded to the private "avatars" bucket.
 * Staff can set their own; Management can set anyone's (Storage RLS agrees).
 */
export async function setAvatar(profileId: string, path: string): Promise<ActionResult> {
  const { profile, isSuperAdmin } = await requireSession();
  if (!z.uuid().safeParse(profileId).success) return { ok: false, error: "Invalid profile." };
  if (profileId !== profile.id && !isSuperAdmin) return { ok: false, error: "You can only change your own photo." };
  if (!path.startsWith(`${profileId}/`) || path.length > 300) return { ok: false, error: "Invalid file location." };

  const supabase = await createClient();
  const { data: old } = await supabase.from("profiles").select("avatar_path").eq("id", profileId).maybeSingle();
  const { data, error } = await supabase.from("profiles").update({ avatar_path: path }).eq("id", profileId).select("id");
  if (error || !data?.length) return { ok: false, error: friendlyDbError(error, "The photo could not be saved.") };
  if (old?.avatar_path && old.avatar_path !== path) await supabase.storage.from("avatars").remove([old.avatar_path]);
  revalidatePath("/profile");
  revalidatePath(`/staff/${profileId}`);
  revalidatePath("/staff");
  return { ok: true, message: "Photo updated" };
}
