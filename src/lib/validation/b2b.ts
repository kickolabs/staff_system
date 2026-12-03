import { z } from "zod";

export const BUSINESS_STATUSES = [
  "new_lead", "contacted", "discussion", "mou_pending", "mou_in_review", "active", "on_hold", "closed",
] as const;
export type BusinessStatus = (typeof BUSINESS_STATUSES)[number];
export const BUSINESS_STATUS_LABEL: Record<BusinessStatus, string> = {
  new_lead: "New Lead",
  contacted: "Contacted",
  discussion: "Discussion",
  mou_pending: "MOU Pending",
  mou_in_review: "MOU in Review",
  active: "Active",
  on_hold: "On Hold",
  closed: "Closed",
};

export const MOU_STATUSES = ["not_started", "draft", "sent", "under_review", "signed", "expired", "not_required"] as const;
export type MouStatus = (typeof MOU_STATUSES)[number];
export const MOU_STATUS_LABEL: Record<MouStatus, string> = {
  not_started: "Not Started",
  draft: "Draft",
  sent: "Sent to Partner",
  under_review: "Under Review",
  signed: "Signed",
  expired: "Expired",
  not_required: "Not Required",
};

export const PARTNER_TYPES = [
  "University", "College", "School", "Recruitment Agency", "Education Agent",
  "Immigration Consultant", "Legal Firm", "Corporate", "Government Body", "Other",
];

const text = (max: number, label: string) =>
  z.string().trim().max(max, `${label} must be ${max.toLocaleString()} characters or fewer`).transform((v) => (v === "" ? null : v));
const optionalDate = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Enter a valid date");

export const partnerFormSchema = z.object({
  company_name: z.string().trim().min(2, "Company name must be at least 2 characters").max(200),
  contact_person: text(200, "Contact person"),
  contact_number: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .refine((v) => v === null || /^\+?[0-9 ()-]{7,20}$/.test(v), "Enter a valid phone number, e.g. +91 98765 43210"),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .transform((v) => (v === "" ? null : v))
    .refine((v) => v === null || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "Enter a valid email address"),
  address: text(1000, "Address"),
  country: text(100, "Country"),
  partner_type: text(100, "Partner type"),
  assigned_to: z
    .string()
    .transform((v) => (v === "" ? null : v))
    .refine((v) => v === null || z.uuid().safeParse(v).success, "Select an employee"),
  mou_status: z.enum(MOU_STATUSES),
  business_status: z.enum(BUSINESS_STATUSES),
  follow_up_date: optionalDate,
});

export const followUpSchema = z.object({
  id: z.uuid(),
  follow_up_date: optionalDate,
  business_status: z.enum(BUSINESS_STATUSES),
  mou_status: z.enum(MOU_STATUSES),
  note: text(5000, "Note"),
});

// ---------------------------------------------------------------------------
// List filters
// ---------------------------------------------------------------------------
export const B2B_PAGE_SIZE = 20;

export type PartnerFilters = {
  status: BusinessStatus | "all";
  employee: string | null;
  mou: MouStatus | null;
  country: string | null;
  type: string | null;
  followUp: "overdue" | "week" | null;
  q: string | null;
  page: number;
};

export function parsePartnerFilters(sp: Record<string, string | string[] | undefined>): PartnerFilters {
  const one = (k: string) => {
    const v = sp[k];
    const s = (Array.isArray(v) ? v[0] : v)?.trim();
    return s ? s.slice(0, 200) : null;
  };
  const status = one("status");
  const mou = one("mou");
  const employee = one("employee");
  const followUp = one("followup");
  const page = Number.parseInt(one("page") ?? "1", 10);
  return {
    status: (BUSINESS_STATUSES as readonly string[]).includes(status ?? "") ? (status as BusinessStatus) : "all",
    employee: employee && z.uuid().safeParse(employee).success ? employee : null,
    mou: (MOU_STATUSES as readonly string[]).includes(mou ?? "") ? (mou as MouStatus) : null,
    country: one("country"),
    type: one("type"),
    followUp: followUp === "overdue" || followUp === "week" ? followUp : null,
    q: one("q"),
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 10000) : 1,
  };
}
