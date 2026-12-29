import "server-only";

import { createClient } from "@/lib/supabase/server";

/** RLS: Management sees every bill; employees only bills assigned to them. */
export async function listBills() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("bill_records")
    .select("id, bill_name, provider_name, category, account_number, amount, currency, due_date, frequency, custom_interval_months, assigned_to, cycle_status, is_active")
    .order("due_date")
    .limit(500);
  if (error) throw new Error(`Could not load bills: ${error.message}`);
  return data ?? [];
}

export async function recentPayments(limit = 100) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("bill_payment_history")
    .select("id, bill_id, cycle_due_date, amount_paid, paid_on, status, payment_method, reference_number, recorded_by, created_at, bill_records(bill_name, provider_name, currency)")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not load payments: ${error.message}`);
  return data ?? [];
}

export async function getBill(id: string) {
  const supabase = await createClient();
  const { data: bill, error } = await supabase.from("bill_records").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load bill: ${error.message}`);
  if (!bill) return null;
  const [payments, attachments] = await Promise.all([
    supabase.from("bill_payment_history").select("*").eq("bill_id", id).order("created_at", { ascending: false }),
    supabase.from("bill_attachments").select("id, file_name, mime_type, size_bytes, uploaded_by, created_at").eq("bill_id", id).order("created_at", { ascending: false }),
  ]);
  return { bill, payments: payments.data ?? [], attachments: attachments.data ?? [] };
}
