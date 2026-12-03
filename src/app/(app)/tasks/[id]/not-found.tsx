import Link from "next/link";
import { SearchX } from "lucide-react";

export default function TaskNotFound() {
  return (
    <div className="mx-auto max-w-md rounded-2xl border bg-card p-8 text-center shadow-soft">
      <SearchX className="mx-auto size-9 text-muted-foreground" />
      <h2 className="mt-3 text-base font-semibold">Task not found</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        This task does not exist or you don&apos;t have access to it.
      </p>
      <Link href="/tasks" className="bg-brand-gradient mt-5 inline-flex h-9 items-center rounded-lg px-4 text-sm font-medium text-white">
        Back to tasks
      </Link>
    </div>
  );
}
