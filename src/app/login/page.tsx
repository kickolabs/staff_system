import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

const NOTICES: Record<string, string> = {
  inactive: "Your session has ended or your account is not active. Please sign in again.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <Logo />
        </div>

        <div className="rounded-2xl border bg-card p-6 shadow-soft sm:p-8">
          <div className="bg-brand-gradient -mx-6 -mt-6 mb-6 h-1 rounded-t-2xl sm:-mx-8 sm:-mt-8" />
          <h1 className="text-lg font-semibold">Staff sign in</h1>
          <p className="mt-1 mb-6 text-sm text-muted-foreground">
            Maverick Ghouse Operations Control Centre
          </p>
          <LoginForm next={next} notice={error ? NOTICES[error] : undefined} />
        </div>

        <p className="mt-6 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
          <ShieldCheck className="size-3.5" />
          Authorised Maverick Ghouse staff only
        </p>
      </div>
    </main>
  );
}
