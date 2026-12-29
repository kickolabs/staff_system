"use client";

import { submitWithoutReset } from "@/lib/form-submit";
import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy, Eye, EyeOff, KeyRound, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, NativeSelect } from "@/components/shared/form-fields";
import { createStaff, updateStaff } from "@/app/(app)/staff/actions";
import type { ActionResult } from "@/lib/action-result";
import type { Tables } from "@/lib/types/database";

/** Cryptographically random temporary password (letters + digits + symbols). */
export function generatePassword(length = 16) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#%*?";
  const bytes = crypto.getRandomValues(new Uint32Array(length));
  let p = Array.from(bytes, (b) => chars[b % chars.length]).join("");
  if (!/\d/.test(p)) p = `${p.slice(0, -1)}7`;
  return p;
}

export function StaffForm({
  mode,
  profile,
  isSelf,
  suggestedEmployeeId,
}: {
  mode: "create" | "edit";
  profile?: Tables<"profiles">;
  isSelf?: boolean;
  suggestedEmployeeId?: string;
}) {
  const router = useRouter();
  const action = mode === "create" ? createStaff : updateStaff.bind(null, profile!.id);
  const [state, formAction, pending] = useActionState<ActionResult<{ id: string }> | null, FormData>(action, null);
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!state) return;
    if (!state.ok) return void toast.error(state.error);
    toast.success(state.message ?? "Saved");
    router.push(`/staff/${state.data?.id ?? profile?.id}`);
    router.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const fe = state && !state.ok ? state.fieldErrors ?? {} : {};

  return (
    <form onSubmit={submitWithoutReset(formAction)} className="space-y-6" noValidate>
      <section className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
        <h2 className="mb-4 text-sm font-semibold">Staff profile</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full Name" htmlFor="full_name" required error={fe.full_name}>
            <Input id="full_name" name="full_name" maxLength={120} defaultValue={profile?.full_name} required aria-invalid={!!fe.full_name} />
          </Field>
          <Field label="Employee ID" htmlFor="employee_id" required error={fe.employee_id}>
            <Input id="employee_id" name="employee_id" maxLength={32} defaultValue={profile?.employee_id ?? suggestedEmployeeId} required aria-invalid={!!fe.employee_id} />
          </Field>
          <Field label="Email (login)" htmlFor="email" required error={fe.email}>
            <Input id="email" name="email" type="email" maxLength={200} defaultValue={profile?.email} required aria-invalid={!!fe.email} />
          </Field>
          <Field label="Phone Number" htmlFor="phone" error={fe.phone}>
            <Input id="phone" name="phone" type="tel" maxLength={20} defaultValue={profile?.phone ?? ""} placeholder="+91 98765 43210" />
          </Field>
          <Field label="Designation" htmlFor="designation" error={fe.designation}>
            <Input id="designation" name="designation" maxLength={120} defaultValue={profile?.designation ?? ""} />
          </Field>
          <Field label="Department" htmlFor="department" error={fe.department}>
            <Input id="department" name="department" maxLength={120} defaultValue={profile?.department ?? ""} />
          </Field>
          <Field label="Company Name" htmlFor="company_name" error={fe.company_name} hint="Shown next to the name in task allocation, e.g. Ajay (KickoTech)">
            <Input id="company_name" name="company_name" maxLength={120} defaultValue={profile?.company_name ?? ""} />
          </Field>
          <Field label="Joining Date" htmlFor="joining_date" error={fe.joining_date}>
            <Input id="joining_date" name="joining_date" type="date" defaultValue={profile?.joining_date ?? ""} />
          </Field>
          <Field label="Date of Birth" htmlFor="date_of_birth" error={fe.date_of_birth} hint="Used for birthday events (only day and month are shown to staff)">
            <Input id="date_of_birth" name="date_of_birth" type="date" defaultValue={profile?.date_of_birth ?? ""} />
          </Field>
          <Field
            label="Role"
            htmlFor="role"
            error={fe.role}
            hint={isSelf ? "You cannot change your own role." : "New staff are Employees unless you choose otherwise."}
          >
            <NativeSelect id="role" name="role" defaultValue={profile?.role ?? "employee"} disabled={isSelf}>
              <option value="employee">Employee</option>
              <option value="super_admin">Management – Super Admin</option>
            </NativeSelect>
            {isSelf && <input type="hidden" name="role" value={profile?.role} />}
          </Field>
        </div>
      </section>

      {mode === "create" && (
        <section className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
          <h2 className="text-sm font-semibold">Temporary password</h2>
          <p className="mb-4 text-xs text-muted-foreground">
            Share it with the employee privately (not by email). They will be asked to change it after their first sign-in. It is
            stored only as a secure hash by Supabase Auth.
          </p>
          <Field label="Password" htmlFor="password" required error={fe.password} hint="At least 12 characters with letters and a number.">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Input
                  id="password"
                  name="password"
                  type={show ? "text" : "password"}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  aria-invalid={!!fe.password}
                  className="pr-9 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShow((s) => !s)}
                  className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground"
                  aria-label={show ? "Hide password" : "Show password"}
                >
                  {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              <Button type="button" variant="outline" onClick={() => { setPassword(generatePassword()); setShow(true); }}>
                <KeyRound /> Generate
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Copy password"
                disabled={!password}
                onClick={() => navigator.clipboard.writeText(password).then(() => toast.success("Copied"))}
              >
                <Copy />
              </Button>
            </div>
          </Field>
        </section>
      )}

      {state && !state.ok && (
        <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">{state.error}</p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="outline" render={<Link href={profile ? `/staff/${profile.id}` : "/staff"} />} nativeButton={false}>Cancel</Button>
        <Button type="submit" disabled={pending} className="bg-brand-gradient text-white hover:opacity-95">
          {pending ? <Loader2 className="animate-spin" /> : <Save />} {mode === "create" ? "Create account" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}
