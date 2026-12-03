import Link from "next/link";
import { ShieldAlert } from "lucide-react";

export const metadata = { title: "Access restricted" };

export default function ForbiddenPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <div className="max-w-md rounded-2xl border bg-card p-8 text-center shadow-soft">
        <ShieldAlert className="mx-auto size-10 text-accent-foreground" />
        <h1 className="mt-4 text-lg font-semibold">Access restricted</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This area is available to Management only. If you believe you need access, please contact Management.
        </p>
        <Link
          href="/overview"
          className="bg-brand-gradient mt-6 inline-flex h-9 items-center rounded-lg px-4 text-sm font-medium text-white"
        >
          Back to my dashboard
        </Link>
      </div>
    </main>
  );
}
