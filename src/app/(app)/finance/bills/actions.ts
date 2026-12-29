"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireSession, requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fieldErrorsFrom, friendlyDbError, type ActionResult } from "@/lib/action-result";
import { attachmentDownloadUrl, registerAttachment } from "@/lib/attachments";
import { billFormSchema, paymentSchema } from "@/lib/validation/bill";

/*
 * Bill & recurring payment tracking. Tracking only – no payment is ever
 * initiated and no bank account is accessed. Bills are created/edited by
 * Management (RLS); payments go through record_bill_payment (Management →
 * Paid; assigned employee → Pending Verification) and verify_bill_payment.
 */

function refresh(id?: string) {
  revalidatePath("/finance/bills");
  if (id) revalidatePath(`/finance/bills/${id}`);
}

function read(fd: FormData) {
  const g = (k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");
  return {
    bill_name: g("bill_name"),
    provider_name: g("provider_name"),
    category: g("category") || "other",
    account_number: g("account_number"),
    amount: g("amount"),
    billing_date: g("billing_date"),
    due_date: g("due_date"),
    frequency: g("frequency") || "monthly",
    custom_interval_months: g("custom_interval_months"),
    payment_method: g("payment_method"),
    reference_number: g("reference_number"),
    assigned_to: g("assigned_to"),
    remarks: g("remarks"),
    reminder_days_before: g("reminder_days_before") || "3",
  };
}

export async function saveBill(id: string | null, _prev: ActionResult<{ id: string }> | null, fd: FormData): Promise<ActionResult<{ id: string }>> {
  const { profile } = await requireSuperAdmin();
  if (id && !z.uuid().safeParse(id).success) return { ok: false, error: "Invalid bill." };
  const parsed = billFormSchema.safeParse(read(fd));
  if (!parsed.success) return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fieldErrorsFrom(parsed.error) };
  const row = { ...parsed.data, custom_interval_months: parsed.data.frequency === "custom" ? parsed.data.custom_interval_months : null } as typeof parsed.data & {
    payment_method: "cash" | "upi" | "bank_transfer" | "card" | "cheque" | "other" | null;
  };
  const supabase = await createClient();
  if (!id) {
    const { data, error } = await supabase.from("bill_records").insert({ ...row, anchor_due_date: row.due_date, created_by: profile.id }).select("id").single();
    if (error || !data) return { ok: false, error: friendlyDbError(error, "The bill could not be saved.") };
    refresh(data.id);
    return { ok: true, data: { id: data.id }, message: "Bill added" };
  }
  const { data, error } = await supabase.from("bill_records").update(row).eq("id", id).select("id");
  if (error) return { ok: false, error: friendlyDbError(error, "The bill could not be saved.") };
  if (!data?.length) return { ok: false, error: "Bill not found." };
  refresh(id);
  return { ok: true, data: { id }, message: "Bill updated" };
}

export async function recordPayment(input: Record<string, string>): Promise<ActionResult> {
  const { isSuperAdmin } = await requireSession();
  const parsed = paymentSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  const p = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("record_bill_payment", {
    p_bill: p.bill_id,
    p_amount: p.amount,
    p_paid_on: p.paid_on,
    p_method: (p.payment_method ?? null) as unknown as "cash",
    p_reference: p.reference_number,
    p_remarks: p.remarks,
  });
  if (error) return { ok: false, error: friendlyDbError(error, "The payment could not be recorded.") };
  refresh(p.bill_id);
  return { ok: true, message: isSuperAdmin ? "Marked as paid – next payment scheduled" : "Payment recorded – waiting for Management verification" };
}

export async function verifyPayment(paymentId: string, billId: string, approve: boolean, remarks: string): Promise<ActionResult> {
  await requireSuperAdmin();
  if (!z.uuid().safeParse(paymentId).success) return { ok: false, error: "Invalid payment." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("verify_bill_payment", { p_payment: paymentId, p_approve: approve, p_remarks: remarks });
  if (error) return { ok: false, error: friendlyDbError(error, "The payment could not be reviewed.") };
  refresh(billId);
  return { ok: true, message: approve ? "Payment verified – bill marked paid" : "Payment rejected – bill is unpaid again" };
}

export async function setBillActive(id: string, active: boolean): Promise<ActionResult> {
  await requireSuperAdmin();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid bill." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("bill_records").update({ is_active: active }).eq("id", id).select("id");
  if (error || !data?.length) return { ok: false, error: friendlyDbError(error, "The bill could not be updated.") };
  refresh(id);
  return { ok: true, message: active ? "Bill re-activated" : "Bill stopped – no more reminders" };
}

export async function deleteBill(id: string): Promise<ActionResult> {
  await requireSuperAdmin();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid bill." };
  const supabase = await createClient();
  const { data: files } = await supabase.from("bill_attachments").select("storage_path").eq("bill_id", id);
  const { error } = await supabase.from("bill_records").delete().eq("id", id);
  if (error) return { ok: false, error: friendlyDbError(error, "The bill could not be deleted.") };
  if (files?.length) await supabase.storage.from("bill-invoices").remove(files.map((f) => f.storage_path));
  refresh();
  redirect("/finance/bills");
}

export async function registerBillAttachment(input: unknown): Promise<ActionResult> {
  await requireSession();
  const res = await registerAttachment("bill", input);
  if (res.ok) refresh((input as { parentId?: string })?.parentId);
  return res.ok ? { ok: true, message: "Invoice uploaded" } : res;
}

export async function getBillAttachmentUrl(attachmentId: string): Promise<ActionResult<{ url: string }>> {
  await requireSession();
  return attachmentDownloadUrl("bill", attachmentId);
}
