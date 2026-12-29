"use client";

import { createClient } from "@/lib/supabase/client";
import { registerTaskAttachment } from "@/app/(app)/tasks/actions";
import { registerFinancialAttachment } from "@/app/(app)/finance/actions";
import { registerMeetingAttachment } from "@/app/(app)/meetings/actions";
import { registerPartnerAttachment } from "@/app/(app)/b2b/actions";
import { registerBillAttachment } from "@/app/(app)/finance/bills/actions";
import type { ActionResult } from "@/lib/action-result";

type RegisterInput = { parentId: string; path: string; fileName: string; mimeType: string; size: number };

const MB10 = 10 * 1024 * 1024;
const DOCS = [
  "application/pdf", "image/jpeg", "image/png", "image/webp",
  "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];

/** Client-side mirror of the server rules (the server and Storage re-check). */
const TARGETS: Record<
  "task" | "receipt" | "meeting" | "b2b" | "bill",
  { bucket: string; types: string[]; label: string; register: (i: RegisterInput) => Promise<ActionResult> }
> = {
  task: {
    bucket: "task-attachments",
    types: [...DOCS, "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "text/plain", "text/csv"],
    label: "PDF, images, Word, Excel, text, CSV",
    register: registerTaskAttachment,
  },
  receipt: {
    bucket: "financial-receipts",
    types: ["application/pdf", "image/jpeg", "image/png", "image/webp"],
    label: "PDF or images",
    register: registerFinancialAttachment,
  },
  meeting: {
    bucket: "meeting-documents",
    types: [...DOCS, "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation", "text/plain"],
    label: "PDF, images, Word, PowerPoint, text",
    register: registerMeetingAttachment,
  },
  b2b: {
    bucket: "b2b-documents",
    types: DOCS,
    label: "PDF, images, Word",
    register: registerPartnerAttachment,
  },
  bill: {
    bucket: "bill-invoices",
    types: ["application/pdf", "image/jpeg", "image/png", "image/webp"],
    label: "PDF or images",
    register: registerBillAttachment,
  },
};

export type UploadKind = keyof typeof TARGETS;

export function validateFile(kind: UploadKind, file: File): string | null {
  const t = TARGETS[kind];
  if (!t.types.includes(file.type)) return `${file.name}: file type not allowed (${t.label} only)`;
  if (file.size > MB10) return `${file.name}: larger than 10 MB`;
  if (file.size === 0) return `${file.name}: file is empty`;
  return null;
}

function safeName(name: string) {
  return name.normalize("NFKD").replace(/[^\w.\-]+/g, "_").replace(/_+/g, "_").slice(-120);
}

/**
 * Uploads to a PRIVATE bucket (Storage RLS checks the user can see the parent
 * record), then records the file via a server action. Returns an error
 * message, or null on success.
 */
export async function uploadFile(kind: UploadKind, parentId: string, file: File): Promise<string | null> {
  const invalid = validateFile(kind, file);
  if (invalid) return invalid;
  const t = TARGETS[kind];
  const path = `${parentId}/${crypto.randomUUID()}-${safeName(file.name)}`;
  const { error } = await createClient().storage.from(t.bucket).upload(path, file, { contentType: file.type, upsert: false });
  if (error) return `${file.name}: upload failed (${error.message})`;
  const res = await t.register({ parentId, path, fileName: file.name, mimeType: file.type, size: file.size });
  return res.ok ? null : `${file.name}: ${res.error}`;
}

export const validateTaskFile = (file: File) => validateFile("task", file);
export const uploadTaskFile = (taskId: string, file: File) => uploadFile("task", taskId, file);
