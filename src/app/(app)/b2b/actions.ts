"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireSession, requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fieldErrorsFrom, friendlyDbError, type ActionResult } from "@/lib/action-result";
import { followUpSchema, partnerFormSchema } from "@/lib/validation/b2b";
import { attachmentDownloadUrl, registerAttachment } from "@/lib/attachments";
import { formatDateTime } from "@/lib/format";
import { getOrgTimezone } from "@/lib/data/tasks";

/*
 * B2B partner actions. Management adds, edits and assigns partners. Employees
 * can add partners (auto-assigned to themselves) and update follow-up
 * information and notes on partners assigned to them; the database refuses
 * reassignment or company renames by employees. Every change is logged.
 */

function readForm(fd: FormData) {
  const get = (k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");
  return {
    company_name: get("company_name"),
    contact_person: get("contact_person"),
    contact_number: get("contact_number"),
    email: get("email"),
    address: get("address"),
    country: get("country"),
    partner_type: get("partner_type"),
    assigned_to: get("assigned_to"),
    mou_status: get("mou_status") || "not_started",
    business_status: get("business_status") || "new_lead",
    follow_up_date: get("follow_up_date"),
  };
}

function refresh(id?: string) {
  revalidatePath("/b2b");
  revalidatePath("/overview");
  if (id) revalidatePath(`/b2b/${id}`);
}

/** Dated, signed note entry; newest first. */
async function noteEntry(author: string, body: string) {
  const tz = await getOrgTimezone();
  return `— ${formatDateTime(new Date(), tz)} · ${author}\n${body.trim()}`;
}

export async function createPartner(
  _prev: ActionResult<{ id: string }> | null,
  fd: FormData,
): Promise<ActionResult<{ id: string }>> {
  const { profile, isSuperAdmin } = await requireSession();
  const parsed = partnerFormSchema.safeParse(readForm(fd));
  if (!parsed.success) return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fieldErrorsFrom(parsed.error) };
  const note = typeof fd.get("notes") === "string" ? (fd.get("notes") as string).trim().slice(0, 5000) : "";

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("b2b_partners")
    .insert({
      ...parsed.data,
      assigned_to: isSuperAdmin ? parsed.data.assigned_to : profile.id,
      created_by: profile.id,
      notes: note ? await noteEntry(profile.full_name, note) : null,
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: friendlyDbError(error, "The partner could not be added.") };
  refresh(data.id);
  return { ok: true, data: { id: data.id }, message: "Partner added" };
}

export async function updatePartner(
  id: string,
  _prev: ActionResult<{ id: string }> | null,
  fd: FormData,
): Promise<ActionResult<{ id: string }>> {
  const { isSuperAdmin } = await requireSession();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid partner." };
  const parsed = partnerFormSchema.safeParse(readForm(fd));
  if (!parsed.success) return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fieldErrorsFrom(parsed.error) };

  const supabase = await createClient();
  const { data: current } = await supabase.from("b2b_partners").select("company_name, assigned_to").eq("id", id).maybeSingle();
  if (!current) return { ok: false, error: "Partner not found." };

  const values = isSuperAdmin
    ? parsed.data
    : { ...parsed.data, company_name: current.company_name, assigned_to: current.assigned_to }; // Management-only fields

  const { data, error } = await supabase.from("b2b_partners").update(values).eq("id", id).select("id");
  if (error) return { ok: false, error: friendlyDbError(error, "The partner could not be saved.") };
  if (!data?.length) return { ok: false, error: "You can only edit partners assigned to you." };
  refresh(id);
  return { ok: true, data: { id }, message: "Partner updated" };
}

/** Follow-up update: next date, status changes and an optional note. */
export async function recordFollowUp(input: {
  id: string;
  follow_up_date: string;
  business_status: string;
  mou_status: string;
  note: string;
}): Promise<ActionResult> {
  const { profile } = await requireSession();
  const parsed = followUpSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  const { id, note, ...fields } = parsed.data;

  const supabase = await createClient();
  const { data: current } = await supabase.from("b2b_partners").select("notes").eq("id", id).maybeSingle();
  if (!current) return { ok: false, error: "Partner not found." };
  const notes = note ? [await noteEntry(profile.full_name, note), current.notes].filter(Boolean).join("\n\n") : current.notes;

  const { data, error } = await supabase.from("b2b_partners").update({ ...fields, notes }).eq("id", id).select("id");
  if (error) return { ok: false, error: friendlyDbError(error, "The follow-up could not be saved.") };
  if (!data?.length) return { ok: false, error: "You can only update partners assigned to you." };
  refresh(id);
  return { ok: true, message: "Follow-up saved" };
}

export async function deletePartner(id: string): Promise<ActionResult> {
  await requireSuperAdmin();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid partner." };
  const supabase = await createClient();
  const { data: files } = await supabase.from("b2b_attachments").select("storage_path").eq("partner_id", id);
  const { error } = await supabase.from("b2b_partners").delete().eq("id", id);
  if (error) return { ok: false, error: friendlyDbError(error, "The partner could not be deleted.") };
  if (files?.length) await supabase.storage.from("b2b-documents").remove(files.map((f) => f.storage_path));
  refresh();
  redirect("/b2b");
}

export async function registerPartnerAttachment(input: unknown): Promise<ActionResult> {
  await requireSession();
  const res = await registerAttachment("b2b", input);
  if (res.ok) refresh((input as { parentId?: string })?.parentId);
  return res;
}

export async function getPartnerAttachmentUrl(attachmentId: string): Promise<ActionResult<{ url: string }>> {
  await requireSession();
  return attachmentDownloadUrl("b2b", attachmentId);
}
