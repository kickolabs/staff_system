import { z } from "zod";

const text = (max: number, label: string) =>
  z.string().trim().max(max, `${label} must be ${max} characters or fewer`).transform((v) => (v === "" ? null : v));

export const passwordSchema = z
  .string()
  .min(12, "Password must be at least 12 characters")
  .max(128, "Password is too long")
  .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), "Use letters and at least one number");

const profileFields = {
  full_name: z.string().trim().min(2, "Enter the full name").max(120),
  employee_id: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{2,32}$/, "Use letters, numbers and dashes, e.g. MG-EMP-003"),
  email: z.email("Enter a valid email address").trim().toLowerCase(),
  phone: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .refine((v) => v === null || /^\+?[0-9 ()-]{7,20}$/.test(v), "Enter a valid phone number"),
  designation: text(120, "Designation"),
  department: text(120, "Department"),
  company_name: text(120, "Company Name"),
  joining_date: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Enter a valid date"),
  date_of_birth: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .refine((v) => v === null || (/^\d{4}-\d{2}-\d{2}$/.test(v) && v > "1900-01-01" && v < new Date().toISOString().slice(0, 10)), "Enter a valid date of birth"),
  role: z.enum(["employee", "super_admin"]),
};

export const createStaffSchema = z.object({ ...profileFields, password: passwordSchema });
export const updateStaffSchema = z.object(profileFields);

export const ownProfileSchema = z.object({
  phone: profileFields.phone,
});

export const changePasswordSchema = z
  .object({
    current: z.string().min(1, "Enter your current password"),
    next: passwordSchema,
    confirm: z.string(),
  })
  .refine((v) => v.next === v.confirm, { message: "Passwords do not match", path: ["confirm"] })
  .refine((v) => v.next !== v.current, { message: "Choose a different password", path: ["next"] });
