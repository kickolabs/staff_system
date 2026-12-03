import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Clears the session and returns to /login. Used when an account is
 * deactivated or has no profile, which would otherwise loop between
 * /login (middleware: "signed in") and the app ("not allowed").
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = request.nextUrl.searchParams.get("reason") === "inactive" ? "?error=inactive" : "";
  return NextResponse.redirect(url);
}
