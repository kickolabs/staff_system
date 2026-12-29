"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, FileText, Loader2, Paperclip, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { uploadFile, type UploadKind } from "@/lib/upload";
import { formatDateTime } from "@/lib/format";
import type { ActionResult } from "@/lib/action-result";

type Attachment = { id: string; file_name: string; size_bytes: number; created_at: string; uploaded_by: string | null };

const ACCEPT: Record<UploadKind, string> = {
  task: ".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.txt,.csv",
  receipt: ".pdf,.jpg,.jpeg,.png,.webp",
  meeting: ".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.ppt,.pptx,.txt",
  b2b: ".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx",
  bill: ".pdf,.jpg,.jpeg,.png,.webp",
};
const HINT: Record<UploadKind, string> = {
  task: "PDF, images, Word, Excel, text or CSV · up to 10 MB · stored privately",
  receipt: "PDF or image (JPEG, PNG, WebP) · up to 10 MB · stored privately",
  meeting: "PDF, images, Word, PowerPoint or text · up to 10 MB · stored privately",
  b2b: "PDF, images or Word (e.g. MOU documents) · up to 10 MB · stored privately",
  bill: "Invoice as PDF or image · up to 10 MB · stored privately",
};

/** List, upload and securely download files attached to a record. */
export function AttachmentManager({
  kind,
  parentId,
  attachments,
  names,
  timezone,
  canUpload,
  getUrl,
  uploadLabel = "Upload attachment",
  emptyText = "No attachments.",
}: {
  kind: UploadKind;
  parentId: string;
  attachments: Attachment[];
  names: Record<string, string>;
  timezone: string;
  canUpload: boolean;
  getUrl: (id: string) => Promise<ActionResult<{ url: string }>>;
  uploadLabel?: string;
  emptyText?: string;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);

  async function onFiles(list: FileList | null) {
    if (!list?.length) return;
    setUploading(true);
    const results = await Promise.all(Array.from(list).map((f) => uploadFile(kind, parentId, f)));
    setUploading(false);
    if (input.current) input.current.value = "";
    const errors = results.filter(Boolean) as string[];
    errors.forEach((e) => toast.error(e));
    const ok = results.length - errors.length;
    if (ok) toast.success(`${ok} file${ok > 1 ? "s" : ""} uploaded`);
    router.refresh();
  }

  async function download(id: string) {
    setDownloading(id);
    const res = await getUrl(id);
    setDownloading(null);
    if (res.ok && res.data) window.location.href = res.data.url;
    else if (!res.ok) toast.error(res.error);
  }

  return (
    <div className="space-y-3">
      {attachments.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {attachments.map((a) => (
            <li key={a.id} className="flex items-center gap-3 px-3 py-2">
              <FileText className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-heading">{a.file_name}</span>
                <span className="text-[11px] text-muted-foreground">
                  {(a.size_bytes / 1024).toFixed(0)} KB · {a.uploaded_by ? names[a.uploaded_by] ?? "Staff" : "Staff"} ·{" "}
                  {formatDateTime(a.created_at, timezone)}
                </span>
              </span>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={`Download ${a.file_name}`}
                disabled={downloading === a.id}
                onClick={() => download(a.id)}
              >
                {downloading === a.id ? <Loader2 className="animate-spin" /> : <Download />}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {canUpload && (
        <>
          <input
            ref={input}
            type="file"
            multiple
            className="sr-only"
            accept={ACCEPT[kind]}
            onChange={(e) => void onFiles(e.target.files)}
          />
          <Button size="sm" variant="outline" disabled={uploading} onClick={() => input.current?.click()}>
            {uploading ? <Loader2 className="animate-spin" /> : <Upload />}
            {uploading ? "Uploading…" : uploadLabel}
          </Button>
          <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <Paperclip className="size-3" /> {HINT[kind]}
          </p>
        </>
      )}
    </div>
  );
}
