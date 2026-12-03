// Shared helpers for MG-OCC test scripts.
// Sessions are created with the service-role key via a one-time magic-link
// token: no email is sent and no password is needed. Always sign out after.
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";

export const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
export const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const baseUrl = process.env.SMOKE_BASE_URL ?? "http://localhost:3000";

if (!url || !anonKey || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error("✖ NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY must be set in .env.local");
  process.exit(1);
}

export const service = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

/** The three initial accounts, by employee ID. */
export async function initialAccounts() {
  const { data, error } = await service
    .from("profiles")
    .select("id, email, role, employee_id, full_name")
    .in("employee_id", ["MG-MGT-001", "MG-EMP-001", "MG-EMP-002"]);
  if (error || data.length !== 3) throw new Error(`Could not find the three initial accounts ${error?.message ?? ""}`);
  return {
    admin: data.find((p) => p.employee_id === "MG-MGT-001"),
    ajay: data.find((p) => p.employee_id === "MG-EMP-001"),
    bibin: data.find((p) => p.employee_id === "MG-EMP-002"),
  };
}

/**
 * Signed-in session for a user: `client` is a Supabase client acting as that
 * user (RLS applies) and `cookie()` returns the auth cookies for page requests.
 */
export async function userSession(person) {
  const jar = new Map();
  const client = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => (value ? jar.set(name, value) : jar.delete(name))),
    },
  });
  const { data: link, error } = await service.auth.admin.generateLink({ type: "magiclink", email: person.email });
  if (error) throw new Error(`generateLink failed for ${person.full_name}: ${error.message}`);
  const { error: vErr } = await client.auth.verifyOtp({ type: "magiclink", token_hash: link.properties.hashed_token });
  if (vErr) throw new Error(`verifyOtp failed for ${person.full_name}: ${vErr.message}`);
  return {
    id: person.id,
    client,
    cookie: () => [...jar].map(([n, v]) => `${n}=${v}`).join("; "),
  };
}

export async function getPage(path, cookie = "") {
  const res = await fetch(baseUrl + path, { headers: { cookie }, redirect: "manual" });
  return { status: res.status, location: res.headers.get("location"), html: res.status === 200 || res.status === 404 ? await res.text() : "" };
}

export function makeChecker() {
  const state = { passed: 0, failed: 0 };
  const check = (name, ok, detail = "") => {
    if (ok) state.passed++;
    else state.failed++;
    console.log(`  ${ok ? "✔" : "✖"} ${name}${!ok && detail ? `  → ${detail}` : ""}`);
  };
  return { check, state };
}
