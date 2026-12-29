import "server-only";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { friendlyDbError, type ActionResult } from "@/lib/action-result";

/**
 * Shared server logic for files in PRIVATE Storage buckets.
 * The browser uploads directly (Storage RLS checks access to the parent
 * record); these helpers then record the file and create short-lived
 * download links – always as the signed-in user, so RLS applies.
 */

export type AttachmentKind = "task" | "receipt" | "meeting" | "b2b" | "bill";

const MB10 = 10 * 1024 * 1024;
const DOCS = [
  "application/pdf", "image/jpeg", "image/png", "image/webp",
  "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];

export const ATTACHMENT_RULES: Record<AttachmentKind, { bucket: string; types: string[]; maxBytes: number }> = {
  task: {
    bucket: "task-attachments",
    types: [...DOCS, "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "text/plain", "text/csv"],
    maxBytes: MB10,
  },
  receipt: { bucket: "financial-receipts", types: ["application/pdf", "image/jpeg", "image/png", "image/webp"], maxBytes: MB10 },
  meeting: {
    bucket: "meeting-documents",
    types: [...DOCS, "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation", "text/plain"],
    maxBytes: MB10,
  },
  b2b: { bucket: "b2b-documents", types: DOCS, maxBytes: MB10 },
  bill: { bucket: "bill-invoices", types: ["application/pdf", "image/jpeg", "image/png", "image/webp"], maxBytes: MB10 },
};

const inputSchema = z.object({
  parentId: z.uuid(),
  path: z.string().min(40).max(400),
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string(),
  size: z.number().int().positive(),
});

export async function registerAttachment(kind: AttachmentKind, input: unknown): Promise<ActionResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid upload." };
  const { parentId, path, fileName, mimeType, size } = parsed.data;
  const rules = ATTACHMENT_RULES[kind];
  if (!rules.types.includes(mimeType)) return { ok: false, error: "This file type is not allowed." };
  if (size > rules.maxBytes) return { ok: false, error: "Files must be 10 MB or smaller." };
  if (!path.startsWith(`${parentId}/`)) return { ok: false, error: "Invalid file location." };

  const supabase = await createClient();
  const name = path.slice(path.lastIndexOf("/") + 1);
  const { data: found } = await supabase.storage.from(rules.bucket).list(parentId, { search: name, limit: 1 });
  if (!found?.some((f) => f.name === name)) return { ok: false, error: "Upload not found. Please try again." };

  const file = { storage_path: path, file_name: fileName, mime_type: mimeType, size_bytes: size };
  const { error } =
    kind === "task"
      ? await supabase.from("task_attachments").insert({ ...file, task_id: parentId })
      : kind === "receipt"
        ? await supabase.from("financial_attachments").insert({ ...file, record_id: parentId })
        : kind === "meeting"
          ? await supabase.from("meeting_attachments").insert({ ...file, meeting_id: parentId })
          : kind === "bill"
            ? await supabase.from("bill_attachments").insert({ ...file, bill_id: parentId })
            : await supabase.from("b2b_attachments").insert({ ...file, partner_id: parentId });
  if (error) return { ok: false, error: friendlyDbError(error, "The file could not be saved.") };
  return { ok: true, message: "File uploaded" };
}

export async function attachmentDownloadUrl(kind: AttachmentKind, attachmentId: string): Promise<ActionResult<{ url: string }>> {
  if (!z.uuid().safeParse(attachmentId).success) return { ok: false, error: "Invalid file." };
  const supabase = await createClient();
  const table = { task: "task_attachments", receipt: "financial_attachments", meeting: "meeting_attachments", b2b: "b2b_attachments", bill: "bill_attachments" } as const;
  const { data: att } = await supabase.from(table[kind]).select("storage_path, file_name").eq("id", attachmentId).maybeSingle();
  if (!att) return { ok: false, error: "File not found." };
  const { data, error } = await supabase.storage
    .from(ATTACHMENT_RULES[kind].bucket)
    .createSignedUrl(att.storage_path, 60, { download: att.file_name });
  if (error || !data) return { ok: false, error: "Could not create a download link." };
  return { ok: true, data: { url: data.signedUrl } };
}
