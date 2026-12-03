import { cn } from "@/lib/utils";

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

/** Profile photo (signed URL) or brand-gradient initials. */
export function UserAvatar({ name, url, size = 40, className }: { name: string; url?: string | null; size?: number; className?: string }) {
  return (
    <span
      className={cn("relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full", !url && "bg-brand-gradient", className)}
      style={{ width: size, height: size }}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from private storage
        <img src={url} alt={`${name} profile photo`} className="size-full object-cover" />
      ) : (
        <span className="font-semibold text-white" style={{ fontSize: Math.max(10, size * 0.36) }}>
          {initials(name)}
        </span>
      )}
    </span>
  );
}
