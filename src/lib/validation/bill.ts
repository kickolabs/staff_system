import { z } from "zod";
import { PAYMENT_METHODS } from "@/lib/validation/finance";

export const BILL_CATEGORIES = [
  "airtel_mobile", "airtel_internet", "wifi", "broadband", "software_subscription", "domain_renewal", "hosting", "office_expense", "other",
] as const;
export type BillCategory = (typeof BILL_CATEGORIES)[number];
export const BILL_CATEGORY_LABEL: Record<BillCategory, string> = {
  airtel_mobile: "Airtel Mobile Bill",
  airtel_internet: "Airtel Internet Bill",
  wifi: "Wi-Fi Bill",
  broadband: "Broadband Bill",
  software_subscription: "Software Subscription",
  domain_renewal: "Domain Renewal",
  hosting: "Hosting Payment",
  office_expense: "Office Expense",
  other: "Other Recurring Payment",
};

export const BILL_FREQUENCIES = ["once", "monthly", "quarterly", "half_yearly", "yearly", "custom"] as const;
export type BillFrequency = (typeof BILL_FREQUENCIES)[number];
export const BILL_FREQUENCY_LABEL: Record<BillFrequency, string> = {
  once: "One-time",
  monthly: "Monthly",
  quarterly: "Quarterly",
  half_yearly: "Half-Yearly",
  yearly: "Yearly",
  custom: "Custom (every N months)",
};

/** Payment status shown to people (plan "Additional features" §5.2). */
export type BillDisplayStatus = "upcoming" | "due" | "overdue" | "paid" | "pending_verification";
export const BILL_STATUS_META: Record<BillDisplayStatus, { label: string; cls: string }> = {
  upcoming: { label: "Upcoming", cls: "bg-status-progress/10 text-status-progress border-status-progress/20" },
  due: { label: "Due", cls: "bg-status-pending/10 text-status-pending border-status-pending/25" },
  overdue: { label: "Overdue", cls: "bg-status-blocked/10 text-status-blocked border-status-blocked/25" },
  paid: { label: "Paid", cls: "bg-status-completed/10 text-status-completed border-status-completed/20" },
  pending_verification: { label: "Pending Verification", cls: "bg-status-bidding/10 text-status-bidding border-status-bidding/20" },
};

export function billDisplayStatus(b: { cycle_status: string; due_date: string; is_active: boolean }, today: string): BillDisplayStatus {
  if (b.cycle_status === "paid" || !b.is_active) return "paid";
  if (b.cycle_status === "pending_verification") return "pending_verification";
  if (b.due_date < today) return "overdue";
  if (b.due_date === today) return "due";
  return "upcoming";
}

const text = (max: number) => z.string().trim().max(max).transform((v) => (v === "" ? null : v));
const money = z
  .string()
  .trim()
  .regex(/^\d{1,10}(\.\d{1,2})?$/, "Enter an amount like 999 or 999.50")
  .transform(Number)
  .refine((n) => n > 0, "Amount must be greater than zero");

export const billFormSchema = z
  .object({
    bill_name: z.string().trim().min(2, "Enter the bill name").max(200),
    provider_name: text(200),
    category: z.enum(BILL_CATEGORIES),
    account_number: text(100),
    amount: money,
    billing_date: z.string().trim().transform((v) => (v === "" ? null : v)).refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Enter a valid date"),
    due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the due date"),
    frequency: z.enum(BILL_FREQUENCIES),
    custom_interval_months: z.string().trim().transform((v) => (v === "" ? null : Number(v))).refine((v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 36), "Between 1 and 36 months"),
    payment_method: z.string().transform((v) => (v === "" ? null : v)).refine((v) => v === null || (PAYMENT_METHODS as readonly string[]).includes(v), "Choose a payment method"),
    reference_number: text(100),
    assigned_to: z.string().transform((v) => (v === "" ? null : v)).refine((v) => v === null || z.uuid().safeParse(v).success, "Choose an employee"),
    remarks: text(2000),
    reminder_days_before: z.coerce.number().int().min(0, "0 or more").max(60, "At most 60 days"),
  })
  .refine((v) => v.frequency !== "custom" || v.custom_interval_months !== null, { message: "Enter the number of months", path: ["custom_interval_months"] })
  .refine((v) => !v.billing_date || v.billing_date <= v.due_date, { message: "Billing date must be on or before the due date", path: ["billing_date"] });

export const paymentSchema = z.object({
  bill_id: z.uuid(),
  amount: money,
  paid_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the payment date"),
  payment_method: z.string().transform((v) => (v === "" ? null : v)).refine((v) => v === null || (PAYMENT_METHODS as readonly string[]).includes(v), "Choose a payment method"),
  reference_number: z.string().trim().max(100),
  remarks: z.string().trim().max(2000),
});
