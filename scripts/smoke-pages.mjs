// =============================================================================
// MG-OCC · Rendered-page smoke test (signed in as each real role)
// Requires the app running (pnpm dev) at SMOKE_BASE_URL (default localhost:3000).
//
// Sessions are created with the service-role key via a one-time magic-link
// token (no email is sent, no password needed) and signed out afterwards.
// A "[SMOKE-TEST]" task is created for Ajay and removed at the end.
// =============================================================================
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";

const base = process.env.SMOKE_BASE_URL ?? "http://localhost:3000";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const service = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

let passed = 0;
let failed = 0;
const check = (name, ok, detail = "") => {
  if (ok) passed++;
  else failed++;
  console.log(`  ${ok ? "✔" : "✖"} ${name}${!ok && detail ? `  → ${detail}` : ""}`);
};

async function sessionFor(email) {
  const jar = new Map();
  const client = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => (value ? jar.set(name, value) : jar.delete(name))),
    },
  });
  const { data: link, error } = await service.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw new Error(`generateLink failed: ${error.message}`);
  const { error: vErr } = await client.auth.verifyOtp({ type: "magiclink", token_hash: link.properties.hashed_token });
  if (vErr) throw new Error(`verifyOtp failed: ${vErr.message}`);
  const cookie = () => [...jar].map(([n, v]) => `${n}=${v}`).join("; ");
  return { client, cookie };
}

async function get(path, cookie) {
  const res = await fetch(base + path, { headers: { cookie }, redirect: "manual" });
  return { status: res.status, location: res.headers.get("location"), html: res.status === 200 ? await res.text() : "" };
}

const { data: people, error } = await service
  .from("profiles")
  .select("id, email, role, employee_id, full_name")
  .in("employee_id", ["MG-MGT-001", "MG-EMP-001", "MG-EMP-002"]);
if (error || people.length !== 3) {
  console.error("✖ Could not find the three initial accounts", error?.message ?? "");
  process.exit(1);
}
const admin = people.find((p) => p.employee_id === "MG-MGT-001");
const ajay = people.find((p) => p.employee_id === "MG-EMP-001");
const bibin = people.find((p) => p.employee_id === "MG-EMP-002");

const title = `[SMOKE-TEST] Dashboard check ${Date.now()}`;
const { data: task, error: tErr } = await service
  .from("tasks")
  .insert({ title, assigned_to: ajay.id, created_by: ajay.id, status: "bidding", customer_name: "Smoke Customer" })
  .select("id")
  .single();
if (tErr) {
  console.error("✖ Could not create test task:", tErr.message);
  process.exit(1);
}

const sessions = [];
try {
  const sAdmin = await sessionFor(admin.email);
  const sAjay = await sessionFor(ajay.email);
  const sBibin = await sessionFor(bibin.email);
  sessions.push(sAdmin, sAjay, sBibin);

  console.log("Signed out");
  {
    const r = await get("/overview", "");
    check("Signed-out visitor is redirected to /login", r.status === 307 && r.location?.includes("/login"), `${r.status} ${r.location}`);
  }

  console.log("\nManagement dashboard");
  {
    const r = await get("/overview", sAdmin.cookie());
    check("Renders (200)", r.status === 200, String(r.status));
    check("No error boundary", !r.html.includes("Something went wrong"));
    for (const label of ["Total Staff", "Total Tasks", "Pending Tasks", "In Progress Tasks", "Bidding Tasks", "Completed Tasks", "Blocked Tasks", "Today&#x27;s Attendance", "Financial Records", "Upcoming Meetings", "Active B2B Partners"]) {
      check(`Card: ${label.replace("&#x27;", "'")}`, r.html.includes(label));
    }
    check("Card links: Completed → /tasks?status=completed", r.html.includes('href="/tasks?status=completed"'));
    check(`Shows ${ajay.full_name}'s task summary`, r.html.includes(`${ajay.full_name} — task summary`));
    check(`Shows ${bibin.full_name}'s task summary`, r.html.includes(`${bibin.full_name} — task summary`));
    check("Recent task updates include Ajay's new task", r.html.includes(title));
    check("Attendance exceptions section present", r.html.includes("Attendance exceptions"));
    check("Sidebar shows Staff Management", r.html.includes('href="/staff"'));
  }

  console.log(`\n${ajay.full_name}'s dashboard`);
  {
    const r = await get("/overview", sAjay.cookie());
    check("Renders (200)", r.status === 200, String(r.status));
    check("No error boundary", !r.html.includes("Something went wrong"));
    check("Employee cards (My Tasks, Bidding Tasks)", r.html.includes("My Tasks") && r.html.includes("Bidding Tasks"));
    check("Sees his own task", r.html.includes(title));
    check("No organisation-wide cards", !r.html.includes("Total Staff"));
    check(`No ${bibin.full_name} data`, !r.html.includes(`${bibin.full_name} — task summary`));
    check("Sidebar hides Staff Management & Settings", !r.html.includes('href="/staff"') && !r.html.includes('href="/settings"'));
    const staff = await get("/staff", sAjay.cookie());
    check("Opening /staff directly is blocked", staff.status === 307 && staff.location?.includes("/forbidden"), `${staff.status} ${staff.location}`);
  }

  console.log(`\n${bibin.full_name}'s dashboard`);
  {
    const r = await get("/overview", sBibin.cookie());
    check("Renders (200)", r.status === 200, String(r.status));
    check("No error boundary", !r.html.includes("Something went wrong"));
    check("Does NOT see Ajay's task", !r.html.includes(title));
    check(`No ${ajay.full_name} data`, !r.html.includes(`${ajay.full_name} — task summary`));
  }
} catch (e) {
  failed++;
  console.error(`\n✖ ${e.message}`);
} finally {
  await service.from("notification_events").delete().eq("task_id", task.id);
  await service.from("tasks").delete().eq("id", task.id);
  await Promise.all(sessions.map((s) => s.client.auth.signOut({ scope: "local" })));
  console.log(`\nTest task removed, sessions signed out.\nResult: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
