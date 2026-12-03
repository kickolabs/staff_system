"use client";

import { MessageSquareText } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { formatDateTime } from "@/lib/format";

type Props = {
  customerName: string | null;
  taskTitle: string;
  employeeName: string;
  message: string | null;
  messageAt: string | null;
  timezone: string;
};

/** "View Customer Message" – shows the COMPLETE message (plan §7: never truncated). */
export function CustomerMessageDialog({ customerName, taskTitle, employeeName, message, messageAt, timezone }: Props) {
  if (!message) {
    return <span className="text-xs text-muted-foreground/70">No message</span>;
  }
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" size="xs" />}>
        <MessageSquareText /> View Customer Message
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-hidden sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Customer message</DialogTitle>
          <DialogDescription>Full message as entered by staff.</DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 rounded-xl border bg-muted/40 p-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-muted-foreground">Customer Name</dt>
            <dd className="font-medium text-heading">{customerName ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Task Name</dt>
            <dd className="font-medium text-heading">{taskTitle}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Assigned Employee</dt>
            <dd className="font-medium text-heading">{employeeName}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Message Date</dt>
            <dd className="font-medium text-heading">{messageAt ? formatDateTime(messageAt, timezone) : "—"}</dd>
          </div>
        </dl>
        <div className="max-h-[45dvh] overflow-y-auto rounded-xl border bg-card p-4">
          <p className="text-sm leading-relaxed break-words whitespace-pre-wrap text-foreground">{message}</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
