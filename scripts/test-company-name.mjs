// =============================================================================
// MG-OCC · Staff company name & task allocation display. Needs the dev server.
// Uses its own test staff (created through the Add Staff form and the Admin
// API); real staff profiles are not modified. All test accounts are deleted.
// =============================================================================
import { chromium } from "playwright";
import { baseUrl, getPage, initialAccounts, makeChecker, service, userSession } from "./lib/sessions.mjs";

const { check, state } = makeChecker();
const stamp = Date.now();
const TAG = `[CO-TEST ${stamp}]`;
const sessions = [];
const users = [];
let browser;

const cookiesFor = (s) => s.cookie().split("; ").map((c) => { const i = c.indexOf("="); return { name: c.slice(0, i), value: c.slice(i + 1), url: baseUrl }; });
const profile = async (id) => (await service.from("profiles").select("*").eq("id", id).single()).data;

try {
  const people = await initialAccounts();
  const admin = await userSession(people.admin);
  const ajay = await userSession(people.ajay);
  sessions.push(admin, ajay);
  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addCookies(cookiesFor(admin));
  const page = await ctx.newPage();

  console.log("Add Staff with a company name (browser, Management)");
  const name = `${TAG} Priya`;
  const email = `mgocc-co-${stamp}@example.com`;
  let newId;
  {
    await page.goto(`${baseUrl}/staff/new`, { waitUntil: "networkidle" });
    check("Add Staff form has Department and a new Company Name field", (await page.getByLabel("Department").count()) === 1 && (await page.getByLabel("Company Name").count()) === 1);
    await page.getByLabel("Full Name").fill(name);
    await page.getByLabel("Employee ID").fill(`MG-CO-${String(stamp).slice(-6)}`);
    await page.getByLabel("Email (login)").fill(email);
    await page.getByLabel("Department").fill("Operations");
    await page.getByLabel("Company Name").fill("KickoTech");
    await page.getByRole("button", { name: "Generate" }).click();
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForURL(/\/staff\/[0-9a-f-]{36}$/, { timeout: 30000 });
    newId = page.url().split("/").pop();
    users.push(newId);
    const p = await profile(newId);
    check("Company name saved on the staff profile (department unchanged)", p.company_name === "KickoTech" && p.department === "Operations", `${p.company_name} / ${p.department}`);
    const html = await page.content();
    check("Staff page shows Company Name and Department", html.includes("Company Name") && html.includes("KickoTech") && html.includes("Operations"));
  }

  // A second staff member without a company name (Admin API, as in other tests).
  const plainEmail = `mgocc-co2-${stamp}@example.com`;
  const { data: c2 } = await service.auth.admin.createUser({ email: plainEmail, password: `Tmp-${stamp}-Pass1`, email_confirm: true });
  const plainId = c2.user.id;
  users.push(plainId);
  await admin.client.from("profiles").insert({ id: plainId, full_name: `${TAG} Ravi`, employee_id: `MG-CP-${String(stamp).slice(-6)}`, email: plainEmail, role: "employee", status: "active" });

  console.log("\nTask allocation shows Name (Company)");
  const options = async (path) => {
    await page.goto(`${baseUrl}${path}`, { waitUntil: "networkidle" });
    return (await page.locator("#assigned_to option").allTextContents()).map((t) => t.trim());
  };
  {
    const opts = await options("/tasks/new");
    check(`New task: "${name} (KickoTech)"`, opts.includes(`${name} (KickoTech)`), opts.filter((o) => o.includes(TAG)).join(" | "));
    check("Staff without a company: name only, no brackets", opts.includes(`${TAG} Ravi`) && !opts.some((o) => o.startsWith(`${TAG} Ravi (`)));
    const dir = (await admin.client.rpc("staff_directory")).data ?? [];
    const real = dir.filter((d) => d.role === "employee" && !d.full_name.includes(TAG));
    const expected = real.map((d) => (d.company_name ? `${d.full_name} (${d.company_name})` : d.full_name));
    check("Existing staff follow the same rule (from their profiles, nothing hardcoded)", expected.every((e) => opts.includes(e)), expected.join(" | "));
  }

  console.log("\nEdit the company name (browser, Management)");
  {
    await page.goto(`${baseUrl}/staff/${newId}/edit`, { waitUntil: "networkidle" });
    check("Edit form shows the saved company name", (await page.getByLabel("Company Name").inputValue()) === "KickoTech");
    await page.getByLabel("Company Name").fill("The Lot of Languages");
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL(new RegExp(`/staff/${newId}$`), { timeout: 30000 }).catch(() => {});
    await page.waitForFunction(() => document.body.innerText.includes("The Lot of Languages"), null, { timeout: 15000 }).catch(() => {});
    const p = await profile(newId);
    check("Updated company name saved; department kept", p.company_name === "The Lot of Languages" && p.department === "Operations", `${p.company_name} / ${p.department}`);
    const opts = await options("/tasks/new");
    check("Task allocation shows the new company name automatically", opts.includes(`${name} (The Lot of Languages)`) && !opts.includes(`${name} (KickoTech)`));

    const { data: task } = await service.from("tasks").insert({ title: `${TAG} task`, assigned_to: newId, created_by: admin.id }).select("id").single();
    const editOpts = await options(`/tasks/${task.id}/edit`);
    const selected = await page.locator("#assigned_to option:checked").textContent();
    check("Edit task: list and selected assignee show the company too", editOpts.includes(`${name} (The Lot of Languages)`) && selected?.trim() === `${name} (The Lot of Languages)`, selected ?? "");
    await service.from("notification_events").delete().eq("task_id", task.id);
    await service.from("tasks").delete().eq("id", task.id);

    await page.goto(`${baseUrl}/staff/${newId}/edit`, { waitUntil: "networkidle" });
    await page.getByLabel("Company Name").fill("");
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL(new RegExp(`/staff/${newId}$`), { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(1000);
    check("Clearing the company name stores nothing (not an empty string)", (await profile(newId)).company_name === null);
    const cleared = await options("/tasks/new");
    check("…and task allocation falls back to the name without brackets", cleared.includes(name) && !cleared.some((o) => o.startsWith(`${name} (`)));
    await admin.client.from("profiles").update({ company_name: "KickoTech" }).eq("id", newId);

    const { data: audit } = await service.from("audit_logs").select("old_data, new_data").eq("table_name", "profiles").eq("record_id", newId).order("created_at", { ascending: false }).limit(5);
    check("Company name changes are recorded in the audit log", (audit ?? []).some((a) => a.old_data?.company_name === "KickoTech" && a.new_data?.company_name === "The Lot of Languages"));
    const too = await admin.client.from("profiles").update({ company_name: "x".repeat(121) }).eq("id", newId);
    check("Company names longer than 120 characters are rejected", Boolean(too.error));
  }

  console.log("\nOnly Management can change company names");
  {
    const newbie = await userSession({ id: newId, email, full_name: name });
    sessions.push(newbie);
    const { error: own } = await newbie.client.from("profiles").update({ company_name: "Hacked Ltd" }).eq("id", newId);
    check("Staff cannot change their own company name", Boolean(own) && (await profile(newId)).company_name === "KickoTech");
    const { data: other } = await ajay.client.from("profiles").update({ company_name: "Hacked Ltd" }).eq("id", newId).select("id");
    check("Another employee cannot change it either", !other?.length && (await profile(newId)).company_name === "KickoTech");
    const { error: phone } = await newbie.client.from("profiles").update({ phone: "+91 90000 00001" }).eq("id", newId);
    check("Staff can still update their own phone (existing rule unchanged)", !phone, phone?.message);
    const mine = await getPage("/profile", newbie.cookie());
    check("Staff see their company name on their own profile (read-only)", mine.status === 200 && mine.html.includes("Company Name") && mine.html.includes("KickoTech") && !mine.html.includes('name="company_name"'));
    const blocked = await getPage(`/staff/${newId}/edit`, newbie.cookie());
    check("Employees cannot open the Edit Staff form", blocked.status === 307 && (blocked.location ?? "").includes("/forbidden"));
  }
  await ctx.close();
} catch (e) {
  state.failed++;
  console.error(`\n✖ ${e.message}`);
} finally {
  await browser?.close();
  await Promise.all(sessions.map((s) => s.client.auth.signOut({ scope: "local" }).catch(() => {})));
  for (const id of users) {
    await service.from("notification_events").delete().eq("subject_profile_id", id);
    await service.auth.admin.deleteUser(id); // profile cascades
  }
  console.log(`\nTest accounts removed.\nResult: ${state.passed} passed, ${state.failed} failed`);
  process.exit(state.failed ? 1 : 0);
}
