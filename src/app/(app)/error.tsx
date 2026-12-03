"use client";

import { useEffect } from "react";
import { AlertCircle, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Error boundary for the authenticated area: shows a readable message, never a blank page. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto max-w-lg rounded-2xl border bg-card p-8 text-center shadow-soft">
      <AlertCircle className="mx-auto size-9 text-destructive" />
      <h2 className="mt-3 text-base font-semibold">Something went wrong loading this page</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Please try again. If the problem continues, contact Management
        {error.digest ? ` and mention reference ${error.digest}` : ""}.
      </p>
      <Button onClick={reset} className="bg-brand-gradient mt-5 text-white">
        <RotateCw /> Try again
      </Button>
    </div>
  );
}
