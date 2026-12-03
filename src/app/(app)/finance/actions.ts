"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession, requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fieldErrorsFrom, friendlyDbError, type ActionResult } from "@/lib/action-result";
import { financeFormSchema, reviewSchema } from "@/lib/validation/finance";
import { attachmentDownloadUrl, registerAttachment } from "@/lib/attachments";

/*
 * Financial record actions. There is deliberately NO delete action: records
 * are never deleted (plan §9). Guard triggers in the database additionally
 * stop employees approving/rejecting, editing approved records, changing the
 * owner or touching Management's review fields.
 */

function readForm(fd: FormData) {
  const get = (k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");
  return {
    transaction_date: get("transaction_date"),
    description: get("description"),
    category: get("category"),
    amount: get("amount"),
    payment_method: get("payment_method"),
    reference_number: get("reference_number"),
    employee_remarks: get("employee_remarks"),
    status: get("intent") === "draft" ? "pending" : "submitted",
  };
}

function refresh(id?: string) {
  revalidatePath("/finance");
  revalidatePath("/overview");
  if (id) revalidatePath(`/finance/${id}`);
}

export async function createFinancialRecord(
  _prev: ActionResult<{ id: string }> | null,
  fd: FormData,
): Promise<ActionResult<{ id: string }>> {
  const { profile } = await requireSession();
  const parsed = financeFormSchema.safeParse(readForm(fd));
  if (!parsed.success) return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fieldErrorsFrom(parsed.error) };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("financial_records")
    .insert({ ...parsed.data, employee_id: profile.id })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: friendlyDbError(error, "The record could not be saved.") };
  refresh(data.id);
  return {
    ok: true,
    data: { id: data.id },
    message: parsed.data.status === "submitted" ? "Submitted to Management for review" : "Saved as pending",
  };
}

export async function updateFinancialRecord(
  id: string,
  _prev: ActionResult<{ id: string }> | null,
  fd: FormData,
): Promise<ActionResult<{ id: string }>> {
  await requireSession();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid record." };
  const parsed = financeFormSchema.safeParse(readForm(fd));
  if (!parsed.success) return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fieldErrorsFrom(parsed.error) };

  const supabase = await createClient();
  const { data, error } = await supabase.from("financial_records").update(parsed.data).eq("id", id).select("id");
  if (error) return { ok: false, error: friendlyDbError(error, "The record could not be saved.") };
  if (!data?.length) return { ok: false, error: "This record can no longer be edited (it may already be approved)." };
  refresh(id);
  return { ok: true, data: { id }, message: parsed.data.status === "submitted" ? "Updated and submitted for review" : "Changes saved" };
}

export async function submitFinancialRecord(id: string): Promise<ActionResult> {
  await requireSession();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid record." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("financial_records").update({ status: "submitted" }).eq("id", id).select("id");
  if (error) return { ok: false, error: friendlyDbError(error, "The record could not be submitted.") };
  if (!data?.length) return { ok: false, error: "This record can no longer be submitted." };
  refresh(id);
  return { ok: true, message: "Submitted to Management for review" };
}

export async function reviewFinancialRecord(input: { id: string; decision: string; remarks: string }): Promise<ActionResult> {
  await requireSuperAdmin();
  const parsed = reviewSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("financial_records")
    .update({ status: parsed.data.decision, admin_remarks: parsed.data.remarks })
    .eq("id", parsed.data.id)
    .select("id");
  if (error) return { ok: false, error: friendlyDbError(error, "The review could not be saved.") };
  if (!data?.length) return { ok: false, error: "Record not found." };
  refresh(parsed.data.id);
  return { ok: true, message: parsed.data.decision === "approved" ? "Record approved" : "Record rejected" };
}

/** Records a receipt after the browser uploaded it to the private bucket. */
export async function registerFinancialAttachment(input: unknown): Promise<ActionResult> {
  await requireSession();
  const res = await registerAttachment("receipt", input);
  if (res.ok) refresh((input as { parentId?: string })?.parentId);
  return res.ok ? { ok: true, message: "Receipt uploaded" } : res;
}

export async function getFinancialAttachmentUrl(attachmentId: string): Promise<ActionResult<{ url: string }>> {
  await requireSession();
  return attachmentDownloadUrl("receipt", attachmentId);
}
