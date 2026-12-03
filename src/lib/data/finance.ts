import "server-only";

import { createClient } from "@/lib/supabase/server";
import { FINANCE_PAGE_SIZE, type FinanceFilters } from "@/lib/validation/finance";

/**
 * Financial record queries (run as the signed-in user → RLS: employees see
 * only their own records, Management sees all).
 */

const LIST_COLUMNS =
  "id, employee_id, transaction_date, description, category, amount, currency, payment_method, reference_number, status, employee_remarks, admin_remarks, reviewed_by, reviewed_at, created_at";

function sanitize(value: string) {
  return value.replace(/[%_*,()\\"'.:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Applies the shared filters to any financial_records query. */
function applyFilters<Q extends { eq: (c: string, v: string) => Q; gte: (c: string, v: string) => Q; lte: (c: string, v: string) => Q; ilike: (c: string, v: string) => Q; or: (f: string) => Q }>(
  q: Q,
  f: FinanceFilters,
  opts: { status?: boolean } = { status: true },
): Q {
  if (opts.status !== false && f.status !== "all") q = q.eq("status", f.status);
  if (f.employee) q = q.eq("employee_id", f.employee);
  if (f.from) q = q.gte("transaction_date", f.from);
  if (f.to) q = q.lte("transaction_date", f.to);
  const cat = f.category ? sanitize(f.category) : "";
  if (cat) q = q.ilike("category", `%${cat}%`);
  const s = f.q ? sanitize(f.q) : "";
  if (s) q = q.or(`description.ilike.%${s}%,reference_number.ilike.%${s}%,category.ilike.%${s}%`);
  return q;
}

export async function listFinance(f: FinanceFilters) {
  const supabase = await createClient();
  const start = (f.page - 1) * FINANCE_PAGE_SIZE;

  const pageQ = applyFilters(supabase.from("financial_records").select(LIST_COLUMNS, { count: "exact" }), f)
    .order("transaction_date", { ascending: false })
    .order("created_at", { ascending: false })
    .range(start, start + FINANCE_PAGE_SIZE - 1);

  // Totals per status for the tabs (same filters except status).
  const totalsQ = applyFilters(supabase.from("financial_records").select("status, amount"), f, { status: false }).limit(20000);

  const [pageRes, totalsRes] = await Promise.all([pageQ, totalsQ]);
  if (pageRes.error) throw new Error(`Could not load financial records: ${pageRes.error.message}`);
  if (totalsRes.error) throw new Error(`Could not load totals: ${totalsRes.error.message}`);

  const byStatus: Record<string, { count: number; amount: number }> = { all: { count: 0, amount: 0 } };
  for (const r of totalsRes.data ?? []) {
    const amt = Number(r.amount);
    byStatus[r.status] ??= { count: 0, amount: 0 };
    byStatus[r.status]!.count++;
    byStatus[r.status]!.amount += amt;
    byStatus.all!.count++;
    byStatus.all!.amount += amt;
  }

  return { records: pageRes.data ?? [], total: pageRes.count ?? 0, byStatus };
}

/** Every matching record (for CSV export), newest first. */
export async function exportFinance(f: FinanceFilters) {
  const supabase = await createClient();
  const { data, error } = await applyFilters(supabase.from("financial_records").select(LIST_COLUMNS), f)
    .order("transaction_date", { ascending: false })
    .limit(20000);
  if (error) throw new Error(`Could not export financial records: ${error.message}`);
  return data ?? [];
}

export async function getFinancialRecord(supabase: Supabase, id: string) {
  const { data: record, error } = await supabase.from("financial_records").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load financial record: ${error.message}`);
  if (!record) return null;
  const [attachmentsRes, auditRes] = await Promise.all([
    supabase
      .from("financial_attachments")
      .select("id, file_name, mime_type, size_bytes, uploaded_by, created_at")
      .eq("record_id", id)
      .order("created_at", { ascending: false }),
    // RLS: only Management can read audit_logs; employees get an empty list.
    supabase
      .from("audit_logs")
      .select("id, action, actor_id, old_data, new_data, created_at")
      .eq("table_name", "financial_records")
      .eq("record_id", id)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  return { record, attachments: attachmentsRes.data ?? [], audit: auditRes.data ?? [] };
}
