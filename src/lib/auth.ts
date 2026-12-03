import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/lib/types/database";

export type Profile = Tables<"profiles">;

export type SessionContext = {
  profile: Profile;
  isSuperAdmin: boolean;
  /** Set (server-side only, app_metadata) for accounts created with a temporary password. */
  mustChangePassword: boolean;
};

/**
 * Loads the verified user and their profile once per request.
 * Returns null when signed out, or when the account has no profile / is inactive.
 */
export const getSession = cache(async (): Promise<SessionContext | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile || profile.status !== "active") return null;

  return {
    profile,
    isSuperAdmin: profile.role === "super_admin",
    mustChangePassword: user.app_metadata?.must_change_password === true,
  };
});

/** Require any signed-in, active staff member. */
export async function requireSession(): Promise<SessionContext> {
  const session = await getSession();
  if (!session) redirect("/auth/signout?reason=inactive");
  return session;
}

/**
 * Require Management (Super Admin). Use in Super Admin-only pages and server
 * actions. RLS enforces the same rule in the database regardless.
 */
export async function requireSuperAdmin(): Promise<SessionContext> {
  const session = await requireSession();
  if (!session.isSuperAdmin) redirect("/forbidden");
  return session;
}
