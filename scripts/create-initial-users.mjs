// =============================================================================
// MG-OCC · Create the three initial accounts (plan §21 Phase 2)
//   Management – Super Admin · Ajay – Employee · Bibin – Employee
//
// Usage:  pnpm setup:users      (reads .env.local)
// Safe to re-run: existing accounts are left as they are (passwords unchanged).
// Passwords are sent only to Supabase Auth (stored hashed) and never printed.
// =============================================================================
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error("✖ NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env.local");
  process.exit(1);
}

const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

const ACCOUNTS = [
  {
    key: "ADMIN",
    employee_id: "MG-MGT-001",
    role: "super_admin",
    designation: "Management",
    department: "Management",
  },
  {
    key: "AJAY",
    employee_id: "MG-EMP-001",
    role: "employee",
    designation: "Technology, Finance & Digital Operations",
    department: "Technology & Finance",
  },
  {
    key: "BIBIN",
    employee_id: "MG-EMP-002",
    role: "employee",
    designation: "Academic & Business Operations",
    department: "Academic & Business Operations",
  },
];

async function findUserByEmail(email) {
  for (let page = 1; page < 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const hit = data.users.find((u) => u.email?.toLowerCase() === email);
    if (hit) return hit;
    if (data.users.length < 200) return null;
  }
  return null;
}

let failed = false;
const today = new Date().toISOString().slice(0, 10);

for (const acct of ACCOUNTS) {
  const name = process.env[`SEED_${acct.key}_NAME`]?.trim();
  const email = process.env[`SEED_${acct.key}_EMAIL`]?.trim().toLowerCase();
  const password = process.env[`SEED_${acct.key}_PASSWORD`];

  if (!name || !email) {
    console.error(`✖ ${acct.key}: SEED_${acct.key}_NAME and SEED_${acct.key}_EMAIL are required`);
    failed = true;
    continue;
  }

  let user = await findUserByEmail(email);
  if (user) {
    console.log(`• ${acct.key}: auth account already exists (${email}) – password left unchanged`);
  } else {
    if (!password || password.length < 12) {
      console.error(`✖ ${acct.key}: SEED_${acct.key}_PASSWORD must be at least 12 characters`);
      failed = true;
      continue;
    }
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: name },
    });
    if (error) {
      console.error(`✖ ${acct.key}: could not create auth account – ${error.message}`);
      failed = true;
      continue;
    }
    user = data.user;
    console.log(`✔ ${acct.key}: auth account created (${email})`);
  }

  const { data: existing } = await admin.from("profiles").select("id").eq("id", user.id).maybeSingle();
  if (existing) {
    console.log(`• ${acct.key}: profile already exists`);
  } else {
    const { error } = await admin.from("profiles").insert({
      id: user.id,
      full_name: name,
      employee_id: acct.employee_id,
      email,
      designation: acct.designation,
      department: acct.department,
      joining_date: today,
      role: acct.role,
      status: "active",
    });
    if (error) {
      console.error(`✖ ${acct.key}: could not create profile – ${error.message}`);
      failed = true;
      continue;
    }
    console.log(`✔ ${acct.key}: profile created as ${acct.role}`);
  }

  if (acct.role === "super_admin") {
    const { error } = await admin.from("notification_preferences").upsert(
      { profile_id: user.id, display_name: name, email, website_enabled: true },
      { onConflict: "profile_id", ignoreDuplicates: true },
    );
    if (error) {
      console.error(`✖ ${acct.key}: could not create notification preferences – ${error.message}`);
      failed = true;
    } else {
      console.log(`✔ ${acct.key}: notification preferences ready (website notifications on)`);
    }
  }
}

if (failed) {
  console.error("\nSome accounts were not set up. Fix the messages above and run again.");
  process.exit(1);
}
console.log("\nDone. Remove the SEED_*_PASSWORD lines from .env.local after running the RLS tests.");
