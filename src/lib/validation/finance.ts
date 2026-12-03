import { z } from "zod";

export const FINANCE_STATUSES = ["pending", "submitted", "approved", "rejected"] as const;
export type FinanceStatusValue = (typeof FINANCE_STATUSES)[number];

export const PAYMENT_METHODS = ["cash", "upi", "bank_transfer", "card", "cheque", "other"] as const;
export const PAYMENT_METHOD_LABEL: Record<(typeof PAYMENT_METHODS)[number], string> = {
  cash: "Cash",
  upi: "UPI",
  bank_transfer: "Bank Transfer",
  card: "Card",
  cheque: "Cheque",
  other: "Other",
};

/** Suggested categories (free text is still allowed). */
export const FINANCE_CATEGORIES = [
  "Travel",
  "Software",
  "Office Supplies",
  "Marketing",
  "Utilities",
  "Communication",
  "Courier",
  "Visa & Application Fees",
  "Client Entertainment",
  "Training",
  "Other",
];

const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be ${max.toLocaleString()} characters or fewer`)
    .transform((v) => (v === "" ? null : v));

export const financeFormSchema = z.object({
  transaction_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the transaction date")
    .refine((d) => d <= new Date(Date.now() + 86400000).toISOString().slice(0, 10), "Transaction date cannot be in the future"),
  description: z.string().trim().min(3, "Description must be at least 3 characters").max(500, "Description must be 500 characters or fewer"),
  category: z.string().trim().min(2, "Enter a category").max(80, "Category must be 80 characters or fewer"),
  amount: z
    .string()
    .trim()
    .regex(/^\d{1,10}(\.\d{1,2})?$/, "Enter an amount like 2499 or 2499.50")
    .transform(Number)
    .refine((n) => n > 0, "Amount must be greater than zero"),
  payment_method: z.enum(PAYMENT_METHODS, "Select a payment method"),
  reference_number: optionalText(100, "Reference number"),
  employee_remarks: optionalText(2000, "Remarks"),
  /** "pending" = save as draft, "submitted" = send to Management. */
  status: z.enum(["pending", "submitted"]),
});

export const reviewSchema = z
  .object({
    id: z.uuid(),
    decision: z.enum(["approved", "rejected"]),
    remarks: optionalText(2000, "Remarks"),
  })
  .refine((v) => v.decision === "approved" || Boolean(v.remarks), {
    message: "Please give a reason when rejecting a record",
    path: ["remarks"],
  });

// ---------------------------------------------------------------------------
// List filters
// ---------------------------------------------------------------------------
export const FINANCE_PAGE_SIZE = 20;

export type FinanceFilters = {
  status: FinanceStatusValue | "all";
  employee: string | null;
  category: string | null;
  from: string | null;
  to: string | null;
  q: string | null;
  page: number;
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseFinanceFilters(sp: Record<string, string | string[] | undefined>): FinanceFilters {
  const one = (k: string) => {
    const v = sp[k];
    const s = (Array.isArray(v) ? v[0] : v)?.trim();
    return s ? s.slice(0, 200) : null;
  };
  const status = one("status");
  const employee = one("employee");
  const from = one("from");
  const to = one("to");
  const page = Number.parseInt(one("page") ?? "1", 10);
  return {
    status: (FINANCE_STATUSES as readonly string[]).includes(status ?? "") ? (status as FinanceStatusValue) : "all",
    employee: employee && UUID.test(employee) ? employee : null,
    category: one("category"),
    from: from && ISO.test(from) ? from : null,
    to: to && ISO.test(to) ? to : null,
    q: one("q"),
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 10000) : 1,
  };
}
