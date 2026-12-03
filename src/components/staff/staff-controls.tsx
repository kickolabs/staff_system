"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy, KeyRound, Loader2, UserCheck, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { resetStaffPassword, setStaffStatus } from "@/app/(app)/staff/actions";
import { generatePassword } from "./staff-form";

export function StatusToggle({ id, name, status }: { id: string; name: string; status: "active" | "inactive" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const next = status === "active" ? "inactive" : "active";
  const run = () =>
    start(async () => {
      const res = await setStaffStatus(id, next);
      if (res.ok) {
        toast.success(res.message ?? "Saved");
        router.refresh();
      } else toast.error(res.error);
    });

  if (next === "active") {
    return (
      <Button size="sm" variant="outline" disabled={pending} onClick={run}>
        {pending ? <Loader2 className="animate-spin" /> : <UserCheck />} Activate account
      </Button>
    );
  }
  return (
    <Dialog>
      <DialogTrigger render={<Button size="sm" variant="destructive" />}>
        <UserX /> Deactivate
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Deactivate {name}?</DialogTitle>
          <DialogDescription>
            {name} will be signed out and unable to sign in or access any records. Their history is kept and you can
            reactivate the account at any time.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          <Button variant="destructive" disabled={pending} onClick={run}>
            {pending ? <Loader2 className="animate-spin" /> : <UserX />} Deactivate account
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ResetPasswordButton({ id, name }: { id: string; name: string }) {
  const [password, setPassword] = useState("");
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setPassword(generatePassword());
      }}
    >
      <DialogTrigger render={<Button size="sm" variant="outline" />}>
        <KeyRound /> Reset password
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Set a temporary password for {name}</DialogTitle>
          <DialogDescription>Share it privately. {name} must change it at the next sign-in.</DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <Input value={password} onChange={(e) => setPassword(e.target.value)} className="font-mono" aria-label="Temporary password" />
          <Button type="button" variant="outline" size="icon" aria-label="Copy password" onClick={() => navigator.clipboard.writeText(password).then(() => toast.success("Copied"))}>
            <Copy />
          </Button>
        </div>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          <Button
            disabled={pending}
            className="bg-brand-gradient text-white"
            onClick={() =>
              start(async () => {
                const res = await resetStaffPassword(id, password);
                if (res.ok) {
                  toast.success(res.message ?? "Saved");
                  setOpen(false);
                } else toast.error(res.error);
              })
            }
          >
            {pending ? <Loader2 className="animate-spin" /> : <KeyRound />} Set password
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
