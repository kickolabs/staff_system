// =============================================================================
// MG-OCC · Enhancement Phase A tests: permissions & salary (plan "Additional
// features" §1, §9 PERMISSION TESTS). Needs the dev server running.
// Test permissions use dates in January–February 2031 and are deleted after.
// Salary tests run only if Ajay has no salary record yet (real data untouched).
// =============================================================================
import { chromium } from "playwright";
import { baseUrl, getPage, initialAccounts, makeChecker, service, userSession } from "./lib/sessions.mjs";

const { check, state } = makeChecker();
const TAG = `[PERM-TEST ${Date.now()}]`;
const created = { requests: [] };
let salaryCreated = false;
const sessions = [];
const started = new Date().toISOString();

try {
  const people = await initialAccounts();
  const admin = await userSession(people.admin);
  const ajay = await userSession(people.ajay);
  const bibin = await userSession(people.bibin);
  sessions.push(admin, ajay, bibin);

  const request = async (s, date, start, end, extra = {}) => {
    const { data, error } = await s.client
      .from("permission_requests")
      .insert({ employee_id: s.id, permission_date: date, start_time: start, end_time: end, reason: `${TAG} reason`, ...extra })
      .select("*")
      .single();
    if (data) created.requests.push(data.id);
    return { data, error };
  };

  console.log("Leave rules (via real requests)");
  const cases = [
    ["exactly 6 hours", "09:00", "15:00", 0, 360],
    ["6 hours 1 minute", "09:00", "15:01", 0.5, 361],
    ["12 hours", "08:00", "20:00", 1, 720],
    ["13 hours", "08:00", "21:00", 1, 780],
    ["18 hours 1 minute", "04:00", "22:01", 1.5, 1081],
  ];
  const ids = {};
  for (const [label, s, e, want, mins] of cases) {
    const { data, error } = await request(ajay, "2031-01-15", s, e);
    ids[label] = data?.id;
    check(`${label} → ${want} day(s), ${mins} min`, !error && Number(data.leave_days) === want && data.duration_minutes === mins, error?.message ?? `${data?.leave_days} / ${data?.duration_minutes}`);
  }

  console.log("\nEmployee cannot game the request");
  {
    const { data } = await request(ajay, "2031-01-16", "10:00", "11:00", { status: "approved", leave_days: 0, duration_minutes: 1, leave_days_override: 0, employee_id: bibin.id });
    check("Forged status/leave/owner are ignored (pending, computed, own)", data?.status === "pending" && data.duration_minutes === 60 && data.leave_days_override === null && data.employee_id === ajay.id);
    const { error: e1 } = await ajay.client.from("permission_requests").update({ status: "approved" }).eq("id", data.id);
    check("Employee cannot approve own request", Boolean(e1));
    const { error: e2 } = await ajay.client.from("permission_requests").insert({ employee_id: ajay.id, permission_date: "2031-01-17", start_time: "15:00", end_time: "14:00", reason: `${TAG} bad` });
    check("End before start is rejected", Boolean(e2));
    const { data: del } = await ajay.client.from("permission_requests").delete().eq("id", data.id).select("id");
    check("Requests cannot be deleted", !del?.length);
    const { error: cancelErr } = await ajay.client.from("permission_requests").update({ status: "cancelled" }).eq("id", data.id);
    check("Employee can cancel own pending request", !cancelErr, cancelErr?.message);
    const { data: b } = await bibin.client.from("permission_requests").select("id").in("id", created.requests);
    check("Bibin cannot see Ajay's requests (privacy)", (b?.length ?? 0) === 0);
  }

  console.log("\nManagement approval & history");
  {
    const id12 = ids["12 hours"];
    const { data: n } = await admin.client.from("notifications").select("body").eq("event_type", "attendance.permission_requested").like("link", `%${id12}`);
    check("Management notified of the request", n?.length === 1 && n[0].body.includes("Leave: Full day"));
    for (const k of ["6 hours 1 minute", "12 hours", "13 hours"]) {
      const { error } = await admin.client.from("permission_requests").update({ status: "approved", admin_remarks: "OK" }).eq("id", ids[k]);
      check(`Management approves "${k}"`, !error, error?.message);
    }
    const { error: ov } = await admin.client.from("permission_requests").update({ leave_days_override: 0.5, admin_remarks: "Adjusted" }).eq("id", ids["13 hours"]);
    check("Management can adjust the leave (13h → half day)", !ov, ov?.message);
    const { error: rj } = await admin.client.from("permission_requests").update({ status: "rejected", admin_remarks: "Not justified" }).eq("id", ids["exactly 6 hours"]);
    check("Management rejects a request", !rj);
    const { data: hist } = await admin.client.from("permission_approval_history").select("action").eq("request_id", ids["13 hours"]);
    const acts = (hist ?? []).map((h) => h.action);
    check("History records submitted → approved → edited", acts.includes("submitted") && acts.includes("approved") && acts.includes("edited"), acts.join(","));
    const { data: an } = await ajay.client.from("notifications").select("id").eq("event_type", "attendance.permission_approved").like("link", `%${id12}`);
    check("Ajay notified of the approval", an?.length === 1);
    const { error: late } = await ajay.client.from("permission_requests").update({ reason: `${TAG} changed` }).eq("id", id12);
    const { data: after } = await service.from("permission_requests").select("reason").eq("id", id12).single();
    check("Employee cannot change an approved request", Boolean(late) || after.reason === `${TAG} reason`);
  }

  console.log("\nSalary privacy");
  {
    const { data: s1 } = await ajay.client.from("employee_salary_details").select("id");
    const { data: s2 } = await ajay.client.from("salary_calculations").select("id");
    const { data: s3 } = await ajay.client.from("employee_salary_history").select("id");
    check("Employees see no salary data at all", !s1?.length && !s2?.length && !s3?.length);
    const { error } = await ajay.client.rpc("calculate_salary", { p_employee: ajay.id, p_month: "2031-01-01" });
    check("Employees cannot run salary calculations", Boolean(error));
    const { error: w } = await ajay.client.from("employee_salary_details").insert({ employee_id: ajay.id, monthly_salary: 999999, salary_effective_date: "2031-01-01" });
    check("Employees cannot set a salary", Boolean(w));
  }

  console.log("\nSalary calculation");
  const { data: existing } = await service.from("employee_salary_details").select("id").eq("employee_id", ajay.id);
  if (existing?.length) {
    console.log("  • Skipped: Ajay already has a real salary record (never touched by tests).");
  } else {
    salaryCreated = true;
    const { error } = await admin.client.from("employee_salary_details").insert({ employee_id: ajay.id, monthly_salary: 26000, salary_effective_date: "2030-12-01", working_days_per_month: 26, working_hours_per_day: 8 });
    check("Management sets Ajay's salary (₹26,000, 26 days)", !error, error?.message);
    const { data: c } = await admin.client.rpc("calculate_salary", { p_employee: ajay.id, p_month: "2031-01-01" });
    const r = c?.[0];
    check("Daily ₹1,000 · half-day ₹500 · hourly ₹125", Number(r?.daily_salary) === 1000 && Number(r?.half_day_salary) === 500 && Number(r?.hourly_salary) === 125, JSON.stringify(r));
    // approved in Jan 2031: 6h01 (0.5) + 12h (1) + 13h overridden (0.5) = 2.0 days
    check("Approved leave in January = 2 days (rejected/pending ignored)", Number(r?.leave_days) === 2, String(r?.leave_days));
    check("Deduction ₹2,000 · net ₹24,000", Number(r?.total_deduction) === 2000 && Number(r?.net_salary) === 24000);
    await admin.client.from("employee_salary_details").update({ monthly_salary: 31200, salary_effective_date: "2031-02-01" }).eq("employee_id", ajay.id);
    const { data: jan } = await admin.client.rpc("calculate_salary", { p_employee: ajay.id, p_month: "2031-01-01" });
    const { data: feb } = await admin.client.rpc("calculate_salary", { p_employee: ajay.id, p_month: "2031-02-01" });
    check("Salary change from Feb keeps January at the old salary", Number(jan?.[0]?.monthly_salary) === 26000 && Number(feb?.[0]?.monthly_salary) === 31200);
    check("February: new daily ₹1,200, no leave → net ₹31,200", Number(feb?.[0]?.daily_salary) === 1200 && Number(feb?.[0]?.net_salary) === 31200);
    const { data: hist } = await admin.client.from("employee_salary_history").select("monthly_salary").eq("employee_id", ajay.id);
    check("Salary history keeps both versions", hist?.length === 2);
    const { error: stErr } = await admin.client.from("salary_calculations").insert({
      employee_id: ajay.id, salary_month: "2031-01-01", monthly_salary: 26000, working_days_per_month: 26, daily_salary: 1000, leave_days: 2, total_deduction: 2000, net_salary: 24000, calculated_by: admin.id,
    });
    check("Monthly salary statement saved", !stErr, stErr?.message);
    const { data: audit } = await admin.client.from("audit_logs").select("id").eq("table_name", "employee_salary_details");
    check("Salary changes are in the audit log", (audit?.length ?? 0) >= 2);

    const sp = await getPage(`/salary/${ajay.id}?month=2031-01`, admin.cookie());
    check("Employee salary page shows net ₹24,000", sp.status === 200 && sp.html.includes("24,000"));
  }

  console.log("\nPages");
  {
    const a = await getPage("/attendance", ajay.cookie());
    check("Ajay's attendance has 'I Need Permission' + his requests", a.html.includes("I Need Permission") && a.html.includes("My permission requests") && a.html.includes(`${TAG} reason`));
    const m = await getPage("/attendance?view=permissions&month=2031-01", admin.cookie());
    check("Management Permissions tab lists the requests", m.status === 200 && m.html.includes(`${TAG} reason`) && m.html.includes("Permissions"));
    const d = await getPage(`/attendance/permissions/${ids["12 hours"]}`, admin.cookie());
    check("Request page: review panel + history + edit", d.html.includes("Management review") && d.html.includes("Permission history") && d.html.includes("Edit request"));
    const bd = await getPage(`/attendance/permissions/${ids["12 hours"]}`, bibin.cookie());
    check("Bibin opening Ajay's request gets 'not found'", bd.status === 404);
    const s = await getPage("/salary", admin.cookie());
    check("Salary Management renders for Management", s.status === 200 && s.html.includes("Salary management") && s.html.includes(people.ajay.full_name));
    const sa = await getPage("/salary", ajay.cookie());
    check("Ajay is blocked from Salary Management", sa.status === 307 && (sa.location ?? "").includes("/forbidden"));
    const nav = await getPage("/overview", ajay.cookie());
    check("Salary link hidden from employees", !nav.html.includes('href="/salary"'));
  }

  console.log("\nBrowser: 'I Need Permission' dialog (Ajay, mobile)");
  {
    const browser = await chromium.launch();
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.addCookies(ajay.cookie().split("; ").map((c) => { const i = c.indexOf("="); return { name: c.slice(0, i), value: c.slice(i + 1), url: baseUrl }; }));
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/attendance`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "I Need Permission" }).click();
    const dlg = page.getByRole("dialog");
    await dlg.waitFor();
    await dlg.getByLabel("Permission Date").fill("2031-02-10");
    await dlg.getByLabel("Start Time").fill("09:00");
    await dlg.getByLabel("End Time").fill("15:00");
    check("6h 00m shows 'No leave deduction'", (await dlg.textContent()).includes("6h 00m") && (await dlg.textContent()).includes("No leave deduction"));
    await dlg.getByLabel("End Time").fill("15:01");
    check("6h 01m shows 'Half-day leave' live", (await dlg.textContent()).includes("6h 01m") && (await dlg.textContent()).includes("Half-day leave"));
    await dlg.getByLabel("Reason for Permission").fill(`${TAG} via dialog`);
    await dlg.getByRole("button", { name: "Submit request" }).click();
    await page.getByText("Permission request sent to Management").waitFor({ timeout: 20000 });
    const { data: viaUi } = await service.from("permission_requests").select("id, leave_days, status").like("reason", `${TAG} via dialog`).single();
    if (viaUi) created.requests.push(viaUi.id);
    check("Submitted through the dialog: pending, half day", viaUi?.status === "pending" && Number(viaUi.leave_days) === 0.5);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check("Attendance page fits the phone screen", overflow <= 1, `${overflow}px`);
    await browser.close();
  }
} catch (e) {
  state.failed++;
  console.error(`\n✖ ${e.message}`);
} finally {
  const { data: rows } = await service.from("permission_requests").select("id").like("reason", `${TAG}%`);
  const all = [...new Set([...created.requests, ...(rows ?? []).map((r) => r.id)])];
  if (all.length) {
    const { data: evs } = await service.from("notification_events").select("id, link").like("dedupe_key", "permission:%");
    const mine = (evs ?? []).filter((e) => all.some((id) => e.link?.endsWith(id))).map((e) => e.id);
    if (mine.length) await service.from("notification_events").delete().in("id", mine);
    await service.from("permission_requests").delete().in("id", all);
  }
  if (salaryCreated) {
    const people = await initialAccounts();
    await service.from("salary_calculations").delete().eq("employee_id", people.ajay.id).gte("created_at", started);
    await service.from("employee_salary_details").delete().eq("employee_id", people.ajay.id);
    await service.from("employee_salary_history").delete().eq("employee_id", people.ajay.id).gte("created_at", started);
  }
  await Promise.all(sessions.map((s) => s.client.auth.signOut({ scope: "local" })));
  console.log(`\nTest data removed, sessions signed out.\nResult: ${state.passed} passed, ${state.failed} failed`);
  process.exit(state.failed ? 1 : 0);
}
