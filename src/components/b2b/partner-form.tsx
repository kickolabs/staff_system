"use client";

import { submitWithoutReset } from "@/lib/form-submit";
import { useActionState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, NativeSelect } from "@/components/shared/form-fields";
import {
  BUSINESS_STATUSES,
  BUSINESS_STATUS_LABEL,
  MOU_STATUSES,
  MOU_STATUS_LABEL,
  PARTNER_TYPES,
} from "@/lib/validation/b2b";
import { createPartner, updatePartner } from "@/app/(app)/b2b/actions";
import type { ActionResult } from "@/lib/action-result";
import type { Tables } from "@/lib/types/database";

export function PartnerForm({
  mode,
  partner,
  employees,
  isSuperAdmin,
  currentUserName,
}: {
  mode: "create" | "edit";
  partner?: Tables<"b2b_partners">;
  employees: { id: string; full_name: string }[];
  isSuperAdmin: boolean;
  currentUserName: string;
}) {
  const router = useRouter();
  const action = mode === "create" ? createPartner : updatePartner.bind(null, partner!.id);
  const [state, formAction, pending] = useActionState<ActionResult<{ id: string }> | null, FormData>(action, null);

  useEffect(() => {
    if (!state) return;
    if (!state.ok) {
      toast.error(state.error);
      return;
    }
    toast.success(state.message ?? "Saved");
    router.push(`/b2b/${state.data?.id ?? partner?.id}`);
    router.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const fe = state && !state.ok ? state.fieldErrors ?? {} : {};
  const assignedName = partner?.assigned_to ? employees.find((e) => e.id === partner.assigned_to)?.full_name ?? currentUserName : currentUserName;

  return (
    <form onSubmit={submitWithoutReset(formAction)} className="space-y-6" noValidate>
      <section className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
        <h2 className="mb-4 text-sm font-semibold">Company</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Company Name" htmlFor="company_name" required error={fe.company_name} className="sm:col-span-2"
            hint={!isSuperAdmin && mode === "edit" ? "Only Management can rename a company." : undefined}>
            <Input id="company_name" name="company_name" maxLength={200} defaultValue={partner?.company_name} readOnly={!isSuperAdmin && mode === "edit"} required aria-invalid={!!fe.company_name} />
          </Field>
          <Field label="Partner Type" htmlFor="partner_type" error={fe.partner_type}>
            <Input id="partner_type" name="partner_type" list="partner-types" maxLength={100} defaultValue={partner?.partner_type ?? ""} />
            <datalist id="partner-types">{PARTNER_TYPES.map((t) => <option key={t} value={t} />)}</datalist>
          </Field>
          <Field label="Country" htmlFor="country" error={fe.country}>
            <Input id="country" name="country" maxLength={100} defaultValue={partner?.country ?? ""} />
          </Field>
          <Field label="Company Address" htmlFor="address" error={fe.address} className="sm:col-span-2">
            <Textarea id="address" name="address" rows={2} maxLength={1000} defaultValue={partner?.address ?? ""} />
          </Field>
        </div>
      </section>

      <section className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
        <h2 className="mb-4 text-sm font-semibold">Contact</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Contact Person" htmlFor="contact_person" error={fe.contact_person}>
            <Input id="contact_person" name="contact_person" maxLength={200} defaultValue={partner?.contact_person ?? ""} />
          </Field>
          <Field label="Contact Number" htmlFor="contact_number" error={fe.contact_number}>
            <Input id="contact_number" name="contact_number" type="tel" maxLength={20} defaultValue={partner?.contact_number ?? ""} placeholder="+91 98765 43210" aria-invalid={!!fe.contact_number} />
          </Field>
          <Field label="Email Address" htmlFor="email" error={fe.email}>
            <Input id="email" name="email" type="email" maxLength={200} defaultValue={partner?.email ?? ""} aria-invalid={!!fe.email} />
          </Field>
        </div>
      </section>

      <section className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
        <h2 className="mb-4 text-sm font-semibold">Relationship</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Assigned Employee" htmlFor="assigned_to" error={fe.assigned_to}>
            {isSuperAdmin ? (
              <NativeSelect id="assigned_to" name="assigned_to" defaultValue={partner?.assigned_to ?? ""}>
                <option value="">Unassigned</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
              </NativeSelect>
            ) : (
              <>
                <Input id="assigned_to" value={assignedName} disabled readOnly />
                <input type="hidden" name="assigned_to" value={partner?.assigned_to ?? ""} />
              </>
            )}
          </Field>
          <Field label="Follow-up Date" htmlFor="follow_up_date" error={fe.follow_up_date}>
            <Input id="follow_up_date" name="follow_up_date" type="date" defaultValue={partner?.follow_up_date ?? ""} />
          </Field>
          <Field label="Business Status" htmlFor="business_status" error={fe.business_status}>
            <NativeSelect id="business_status" name="business_status" defaultValue={partner?.business_status ?? "new_lead"}>
              {BUSINESS_STATUSES.map((s) => <option key={s} value={s}>{BUSINESS_STATUS_LABEL[s]}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Agreement / MOU Status" htmlFor="mou_status" error={fe.mou_status}>
            <NativeSelect id="mou_status" name="mou_status" defaultValue={partner?.mou_status ?? "not_started"}>
              {MOU_STATUSES.map((s) => <option key={s} value={s}>{MOU_STATUS_LABEL[s]}</option>)}
            </NativeSelect>
          </Field>
          {mode === "create" && (
            <Field label="Notes" htmlFor="notes" className="sm:col-span-2" hint="Saved as the first dated note. Add more notes later from the partner page.">
              <Textarea id="notes" name="notes" rows={3} maxLength={5000} />
            </Field>
          )}
        </div>
      </section>

      {state && !state.ok && (
        <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">{state.error}</p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="outline" render={<Link href={partner ? `/b2b/${partner.id}` : "/b2b"} />} nativeButton={false}>Cancel</Button>
        <Button type="submit" disabled={pending} className="bg-brand-gradient text-white hover:opacity-95">
          {pending ? <Loader2 className="animate-spin" /> : <Save />} {mode === "create" ? "Add partner" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}
