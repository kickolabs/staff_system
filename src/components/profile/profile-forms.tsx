"use client";

import { submitWithoutReset } from "@/lib/form-submit";
import { useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { KeyRound, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/shared/password-input";
import { Field } from "@/components/shared/form-fields";
import { changePassword, updateOwnProfile } from "@/app/(app)/profile/actions";
import type { ActionResult } from "@/lib/action-result";

export function PhoneForm({ phone }: { phone: string | null }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(updateOwnProfile, null);
  useEffect(() => {
    if (!state) return;
    if (state.ok) toast.success(state.message ?? "Saved");
    else toast.error(state.error);
  }, [state]);
  const fe = state && !state.ok ? state.fieldErrors ?? {} : {};
  return (
    <form onSubmit={submitWithoutReset(action)} className="flex flex-wrap items-end gap-2">
      <Field label="Phone Number" htmlFor="phone" error={fe.phone} className="min-w-56 flex-1">
        <Input id="phone" name="phone" type="tel" maxLength={20} defaultValue={phone ?? ""} placeholder="+91 98765 43210" />
      </Field>
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : <Save />} Save
      </Button>
    </form>
  );
}

export function ChangePasswordForm() {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(changePassword, null);
  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      toast.success(state.message ?? "Password changed");
      form.current?.reset();
      router.refresh();
    } else toast.error(state.error);
  }, [state, router]);
  const fe = state && !state.ok ? state.fieldErrors ?? {} : {};
  return (
    <form ref={form} onSubmit={submitWithoutReset(action)} className="grid gap-3 sm:grid-cols-3" noValidate>
      <Field label="Current password" htmlFor="current" error={fe.current}>
        <PasswordInput id="current" name="current" autoComplete="current-password" required />
      </Field>
      <Field label="New password" htmlFor="next" error={fe.next} hint="12+ characters, letters and a number">
        <PasswordInput id="next" name="next" autoComplete="new-password" required />
      </Field>
      <Field label="Confirm new password" htmlFor="confirm" error={fe.confirm}>
        <PasswordInput id="confirm" name="confirm" autoComplete="new-password" required />
      </Field>
      <div className="sm:col-span-3">
        <Button type="submit" disabled={pending} className="bg-brand-gradient text-white hover:opacity-95">
          {pending ? <Loader2 className="animate-spin" /> : <KeyRound />} Change password
        </Button>
      </div>
    </form>
  );
}
