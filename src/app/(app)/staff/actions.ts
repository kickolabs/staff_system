"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { fieldErrorsFrom, friendlyDbError, type ActionResult } from "@/lib/action-result";
import { createStaffSchema, passwordSchema, updateStaffSchema } from "@/lib/validation/staff";

/*
 * Staff management – Management (Super Admin) only.
 * Auth accounts are created/updated with the service-role key, which never
 * leaves the server and is used only after requireSuperAdmin(). Passwords go
 * straight to Supabase Auth (stored hashed) and are never logged or stored.
 * Profile rows are written with the Management user's own session so the
 * audit log records WHO made each change and RLS/guards still apply.
 */

const BAN_FOREVER = "876000h"; // ~100 years: blocks sign-in and token refresh

function read(fd: FormData) {
  const get = (k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");
  return {
    full_name: get("full_name"),
    employee_id: get("employee_id"),
    email: get("email"),
    phone: get("phone"),
    designation: get("designation"),
    department: get("department"),
    company_name: get("company_name"),
    joining_date: get("joining_date"),
    date_of_birth: get("date_of_birth"),
    role: get("role") || "employee",
    password: get("password"),
  };
}

function refresh(id?: string) {
  revalidatePath("/staff");
  revalidatePath("/overview");
  revalidatePath("/activity");
  if (id) revalidatePath(`/staff/${id}`);
}

export async function createStaff(
  _prev: ActionResult<{ id: string }> | null,
  fd: FormData,
): Promise<ActionResult<{ id: string }>> {
  await requireSuperAdmin();
  const parsed = createStaffSchema.safeParse(read(fd));
  if (!parsed.success) return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fieldErrorsFrom(parsed.error) };
  const { password, ...profile } = parsed.data;

  const supabase = await createClient();
  const { data: clash } = await supabase.from("profiles").select("id").eq("employee_id", profile.employee_id).maybeSingle();
  if (clash) return { ok: false, error: "That Employee ID is already in use.", fieldErrors: { employee_id: "Already in use" } };

  const admin = createAdminClient();
  const { data: created, error: authError } = await admin.auth.admin.createUser({
    email: profile.email,
    password,
    email_confirm: true,
    user_metadata: { full_name: profile.full_name },
    app_metadata: { must_change_password: true },
  });
  if (authError || !created.user) {
    const exists = /already/i.test(authError?.message ?? "");
    return {
      ok: false,
      error: exists ? "An account with this email already exists." : "The login account could not be created.",
      fieldErrors: exists ? { email: "Already registered" } : undefined,
    };
  }

  const { error } = await supabase.from("profiles").insert({ ...profile, id: created.user.id, status: "active" });
  if (error) {
    await admin.auth.admin.deleteUser(created.user.id); // never leave a login without a profile
    return { ok: false, error: friendlyDbError(error, "The staff profile could not be created.") };
  }
  refresh(created.user.id);
  return { ok: true, data: { id: created.user.id }, message: "Staff account created" };
}

export async function updateStaff(
  id: string,
  _prev: ActionResult<{ id: string }> | null,
  fd: FormData,
): Promise<ActionResult<{ id: string }>> {
  await requireSuperAdmin();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid staff member." };
  const parsed = updateStaffSchema.safeParse(read(fd));
  if (!parsed.success) return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fieldErrorsFrom(parsed.error) };

  const supabase = await createClient();
  const { data: current } = await supabase.from("profiles").select("email").eq("id", id).maybeSingle();
  if (!current) return { ok: false, error: "Staff member not found." };

  if (parsed.data.email !== current.email) {
    const { error: emailErr } = await createAdminClient().auth.admin.updateUserById(id, { email: parsed.data.email, email_confirm: true });
    if (emailErr) return { ok: false, error: "The login email could not be changed (it may already be in use).", fieldErrors: { email: "Could not change" } };
  }

  const { data, error } = await supabase.from("profiles").update(parsed.data).eq("id", id).select("id");
  if (error) return { ok: false, error: friendlyDbError(error, "The profile could not be saved.") };
  if (!data?.length) return { ok: false, error: "Staff member not found." };
  refresh(id);
  return { ok: true, data: { id }, message: "Profile saved" };
}

/** Activate / deactivate. Deactivation also blocks sign-in at the Auth level. */
export async function setStaffStatus(id: string, status: "active" | "inactive"): Promise<ActionResult> {
  const { profile } = await requireSuperAdmin();
  if (!z.uuid().safeParse(id).success || !["active", "inactive"].includes(status)) return { ok: false, error: "Invalid request." };
  if (id === profile.id) return { ok: false, error: "You cannot deactivate your own account." };

  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").update({ status }).eq("id", id).select("id");
  if (error) return { ok: false, error: friendlyDbError(error, "The account status could not be changed.") };
  if (!data?.length) return { ok: false, error: "Staff member not found." };

  const { error: banErr } = await createAdminClient().auth.admin.updateUserById(id, {
    ban_duration: status === "inactive" ? BAN_FOREVER : "none",
  });
  if (banErr) return { ok: false, error: "Profile updated, but sign-in access could not be changed. Please try again." };
  refresh(id);
  return { ok: true, message: status === "inactive" ? "Account deactivated – sign-in blocked" : "Account activated" };
}

/** Sets a new temporary password; the person must change it at next sign-in. */
export async function resetStaffPassword(id: string, password: string): Promise<ActionResult> {
  const { profile } = await requireSuperAdmin();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid staff member." };
  if (id === profile.id) return { ok: false, error: "Change your own password from My Profile." };
  const p = passwordSchema.safeParse(password);
  if (!p.success) return { ok: false, error: p.error.issues[0]!.message };
  const { error } = await createAdminClient().auth.admin.updateUserById(id, {
    password: p.data,
    app_metadata: { must_change_password: true },
  });
  if (error) return { ok: false, error: "The password could not be reset." };
  return { ok: true, message: "Temporary password set – share it securely" };
}
