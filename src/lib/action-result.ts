import type { ZodError } from "zod";

export type ActionResult<T = undefined> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

export function fieldErrorsFrom(error: ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) out[String(issue.path[0] ?? "form")] ??= issue.message;
  return out;
}

/**
 * Turn a database error into a message staff can understand. Guard triggers
 * raise readable messages (SQLSTATE 42501 / P0001), which are passed through.
 */
export function friendlyDbError(error: { code?: string; message: string } | null, fallback: string): string {
  if (!error) return fallback;
  if (error.code === "42501") {
    return error.message.includes("row-level security")
      ? "You don't have permission to do that."
      : error.message;
  }
  if (error.code === "P0001" || error.code === "23503" || error.code === "22023") return error.message;
  if (error.code === "23514") return "Some values are not valid. Please check the form.";
  console.error("[db]", error);
  return fallback;
}
