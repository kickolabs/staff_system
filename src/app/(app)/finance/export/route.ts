import { getSession } from "@/lib/auth";
import { exportFinance } from "@/lib/data/finance";
import { getOrgTimezone, getStaffDirectory } from "@/lib/data/tasks";
import { parseFinanceFilters, PAYMENT_METHOD_LABEL } from "@/lib/validation/finance";
import { FINANCE_STATUS_META } from "@/lib/constants";
import { csvResponse, toCsv } from "@/lib/csv";
import { formatDateTime, formatDay, todayIn } from "@/lib/format";

/**
 * CSV download of financial records using the same filters as the list.
 * Runs as the signed-in user: employees can only ever export their own records.
 */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return new Response("Not signed in", { status: 401 });

  const sp = Object.fromEntries(new URL(request.url).searchParams);
  const f = parseFinanceFilters(sp);
  if (!session.isSuperAdmin) f.employee = null;

  const [rows, directory, timezone] = await Promise.all([exportFinance(f), getStaffDirectory(), getOrgTimezone()]);
  const names = new Map(directory.map((d) => [d.id, d.full_name]));

  const csv = toCsv(
    [
      "Employee Name", "Transaction Date", "Description", "Category", "Amount", "Currency",
      "Payment Method", "Reference Number", "Status", "Employee Remarks", "Management Remarks",
      "Reviewed By", "Reviewed At", "Submitted At",
    ],
    rows.map((r) => [
      names.get(r.employee_id) ?? "Former staff",
      formatDay(r.transaction_date),
      r.description,
      r.category,
      Number(r.amount).toFixed(2),
      r.currency,
      PAYMENT_METHOD_LABEL[r.payment_method],
      r.reference_number,
      FINANCE_STATUS_META[r.status].label,
      r.employee_remarks,
      r.admin_remarks,
      r.reviewed_by ? names.get(r.reviewed_by) ?? "Management" : "",
      r.reviewed_at ? formatDateTime(r.reviewed_at, timezone) : "",
      formatDateTime(r.created_at, timezone),
    ]),
  );
  return csvResponse(csv, `mg-occ-financial-records-${todayIn(timezone)}.csv`);
}
