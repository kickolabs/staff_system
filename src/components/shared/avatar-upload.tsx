"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Camera, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { setAvatar } from "@/app/(app)/profile/actions";
import { UserAvatar } from "./user-avatar";

const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const MAX = 2 * 1024 * 1024;

/** Upload a profile photo to the private avatars bucket (JPEG/PNG/WebP, ≤ 2 MB). */
export function AvatarUpload({ profileId, name, url }: { profileId: string; name: string; url: string | null }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (!(file.type in TYPES)) return void toast.error("Use a JPEG, PNG or WebP image.");
    if (file.size > MAX) return void toast.error("Photos must be 2 MB or smaller.");
    setBusy(true);
    const path = `${profileId}/${crypto.randomUUID()}.${TYPES[file.type]}`;
    const { error } = await createClient().storage.from("avatars").upload(path, file, { contentType: file.type });
    if (error) {
      setBusy(false);
      return void toast.error(`Upload failed: ${error.message}`);
    }
    const res = await setAvatar(profileId, path);
    setBusy(false);
    if (input.current) input.current.value = "";
    if (res.ok) {
      toast.success(res.message ?? "Photo updated");
      router.refresh();
    } else toast.error(res.error);
  }

  return (
    <div className="flex items-center gap-4">
      <UserAvatar name={name} url={url} size={72} />
      <div className="space-y-1">
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} />
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? <Loader2 className="animate-spin" /> : <Camera />} {url ? "Change photo" : "Upload photo"}
        </Button>
        <p className="text-[11px] text-muted-foreground">JPEG, PNG or WebP · up to 2 MB</p>
      </div>
    </div>
  );
}
