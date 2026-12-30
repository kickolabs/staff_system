// =============================================================================
// MG-OCC · Automated monthly salary, holidays, payments & reminders.
// Needs the dev server (SMOKE_BASE_URL) and pnpm (Supabase CLI on PATH).
// Uses two temporary test employees and a past month (June 2025: 30 days,
// 5 Sundays) so real staff and current months are not touched. Everything the
// test creates is deleted; the reminder time setting is restored.
// =============================================================================
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { getPage, initialAccounts, makeChecker, service, userSession } from "./lib/sessions.mjs";

const { check, state } = makeChecker();
const stamp = Date.now();
const TAG = `[SAL-TEST ${stamp}]`;
const MONTH = "2025-06";
const M1 = `${MONTH}-01`;
const sessions = [];
const users = [];
const holidayIds = [];
const tmp = mkdtempSync(join(tmpdir(), "mgocc-sal-"));
let originalReminderTime = null;

function sql(query) {
  const file = join(tmp, "q.sql");
  writeFileSync(file, query);
  const res = spawnSync(process.execPath, ["--env-file=.env.local", "scripts/db.mjs", "query", file], { encoding: "utf8", maxBuffer: 16 << 20 });
  if (res.status !== 0) throw new Error("read-only query failed");
  return JSON.parse(res.stdout.slice(res.stdout.indexOf("{"))).rows;
}
const day = (n) => `${MONTH}-${String(n).padStart(2, "0")}`;
const isSunday = (d) => new Date(`${d}T12:00:00Z`).getUTCDay() === 0;

async function mkEmployee(name, joining) {
  const email = `mgocc-sal-${users.length}-${stamp}@example.com`;
  const { data, error } = await service.auth.admin.createUser({ email, password: `Tmp-${stamp}-Pass1`, email_confirm: true });
  if (error) throw new Error(error.message);
  users.push(data.user.id);
  const { error: pe } = await service.from("profiles").insert({
    id: data.user.id, full_name: `${TAG} ${name}`, employee_id: `MG-SAL-${users.length}-${String(stamp).slice(-5)}`, email,
    role: "employee", status: "active", joining_date: joining, company_name: "KickoTech",
  });
  if (pe) throw new Error(pe.message);
  return data.user.id;
}

try {
  const people = await initialAccounts();
  const admin = await userSession(people.admin);
  const ajay = await userSession(people.ajay);
  sessions.push(admin, ajay);
  const { data: today } = await service.rpc("org_today");
  const currentMonth = `${today.slice(0, 7)}-01`;
  const { data: settings } = await service.from("org_settings").select("id, salary_reminder_time").single();
  originalReminderTime = settings.salary_reminder_time;

  const calc = async (emp) => (await admin.client.rpc("calculate_salary", { p_employee: emp, p_month: M1 })).data?.[0];
  const record = async (emp, month = M1) => (await service.from("salary_calculations").select("*").eq("employee_id", emp).eq("salary_month", month).maybeSingle()).data;

  // ------------------------------------------------------------------ setup
  console.log("1–2. New employee, monthly salary, 30-day default");
  const emp = await mkEmployee("Ajay Romeo", "2025-01-01");
  {
    const { error } = await admin.client.from("employee_salary_details").insert({ employee_id: emp, monthly_salary: 30000, salary_effective_date: "2025-01-01" });
    check("Management sets ₹30,000 from 01-Jan-2025 (no calculation days given)", !error, error?.message);
    const { data: d } = await service.from("employee_salary_details").select("working_days_per_month").eq("employee_id", emp).single();
    check("Salary calculation days default to 30", d?.working_days_per_month === 30);
    const cur = await record(emp, currentMonth);
    check("This month's salary record is created at once, status Unpaid", cur?.payment_status === "unpaid" && Number(cur.monthly_salary) === 30000);
    const { error: rec } = await admin.client.rpc("recalculate_salary", { p_employee: emp, p_month: M1 });
    check("Management creates the June 2025 record", !rec, rec?.message);
    const c = await calc(emp);
    check("Daily salary = ₹30,000 ÷ 30 = ₹1,000", Number(c.daily_salary) === 1000 && c.working_days_per_month === 30);
    check("June has 30 days → still ÷ 30 (31-day months too)", c.month_days === 30);
  }

  console.log("\n3–4. Sundays are paid weekly holidays; no attendance needed");
  // Attend every working day except 10 and 11 June.
  const attended = [];
  for (let n = 1; n <= 30; n++) {
    const d = day(n);
    if (isSunday(d) || n === 10 || n === 11) continue;
    attended.push({ employee_id: emp, work_date: d, check_in_at: `${d}T04:00:00Z`, check_out_at: `${d}T12:30:00Z`, status: "complete" });
  }
  {
    const { error } = await service.from("attendance").insert(attended);
    if (error) throw new Error(`attendance: ${error.message}`);
    const c = await calc(emp);
    check("5 Sundays recognised as weekly holidays", c.weekly_holidays === 5);
    check(`Attendance: ${attended.length} days`, c.attendance_days === attended.length);
    const { data: days } = await admin.client.rpc("salary_month_days", { p_employee: emp, p_month: M1 });
    const sundays = days.filter((x) => isSunday(x.day));
    check("Sundays: no attendance, never absences, no deduction", sundays.every((x) => x.kind === "weekly_holiday" && Number(x.deduction) === 0));
    check("Missing working days are flagged 'to review', NOT deducted automatically", c.review_days === 2 && Number(c.leave_days) === 0 && Number(c.net_salary) === 30000);
    const { error: sunErr } = await service.from("attendance").insert({ employee_id: emp, work_date: day(15), check_in_at: `${day(15)}T04:00:00Z`, check_out_at: `${day(15)}T08:00:00Z`, status: "complete" });
    if (sunErr) throw new Error(`sunday attendance: ${sunErr.message}`);
    const c2 = await calc(emp);
    check("Working on a Sunday changes nothing (still a paid holiday)", c2.weekly_holidays === 5 && c2.attendance_days === attended.length && Number(c2.net_salary) === 30000);
  }

  console.log("\n6–7. Eligible unpaid absences (Ajay Romeo example)");
  {
    for (const n of [10, 11]) {
      const { error } = await admin.client.from("attendance_absence_reviews").insert({ employee_id: emp, absence_date: day(n), classification: "unpaid_leave" });
      if (error) throw new Error(error.message);
    }
    const c = await calc(emp);
    check("₹30,000 · 2 unpaid days → ₹2,000 deduction → ₹28,000 final salary", Number(c.leave_days) === 2 && Number(c.total_deduction) === 2000 && Number(c.net_salary) === 28000, `${c.leave_days} / ${c.total_deduction} / ${c.net_salary}`);
    const r = await record(emp);
    check("Stored June record updated automatically (₹28,000, Unpaid)", Number(r.net_salary) === 28000 && r.payment_status === "unpaid" && r.review_days === 0);
    await admin.client.from("attendance_absence_reviews").update({ classification: "half_day_unpaid" }).eq("employee_id", emp).eq("absence_date", day(10));
    check("Half day unpaid → 1.5 days → ₹28,500", Number((await record(emp)).net_salary) === 28500);
    await admin.client.from("attendance_absence_reviews").update({ classification: "paid_leave" }).eq("employee_id", emp).eq("absence_date", day(10));
    check("Paid leave → no deduction → ₹29,000", Number((await record(emp)).net_salary) === 29000);
    await admin.client.from("attendance_absence_reviews").update({ classification: "unpaid_leave" }).eq("employee_id", emp).eq("absence_date", day(10));

    // Permission on the same absent day must not deduct twice.
    const { data: perm, error: pe } = await service.from("permission_requests")
      .insert({ employee_id: emp, permission_date: day(10), start_time: "10:00", end_time: "17:00", reason: `${TAG} permission` }).select("id").single();
    if (pe) throw new Error(`permission: ${pe.message}`);
    await service.from("permission_requests").update({ status: "approved" }).eq("id", perm.id);
    check("Approved permission on an unpaid-leave day: no double deduction (still 2 days)", Number((await record(emp)).leave_days) === 2);
    const { data: perm2 } = await service.from("permission_requests")
      .insert({ employee_id: emp, permission_date: day(12), start_time: "10:00", end_time: "17:00", reason: `${TAG} permission 2` }).select("id").single();
    await service.from("permission_requests").update({ status: "approved" }).eq("id", perm2.id);
    const r2 = await record(emp);
    check("Approved 7 h permission on a working day: + half day (existing permission rules) → ₹27,500", Number(r2.leave_days) === 2.5 && Number(r2.net_salary) === 27500, `${r2.leave_days} / ${r2.net_salary}`);
    await service.from("permission_requests").update({ status: "cancelled" }).eq("id", perm2.id);
    check("Permission cancelled → back to ₹28,000", Number((await record(emp)).net_salary) === 28000);
  }

  console.log("\n5. Company holidays");
  {
    const { data: flagged } = await admin.client.rpc("possible_company_holidays", { p_from: M1, p_to: day(30) });
    check("10 June (nobody recorded attendance) is flagged as a possible company holiday", (flagged ?? []).some((f) => f.day === day(10)), JSON.stringify(flagged));
    check("Days with attendance are not flagged", !(flagged ?? []).some((f) => f.day === day(12)));
    const daily = await getPage(`/attendance?view=daily&date=${day(10)}`, admin.cookie());
    check("Attendance daily view offers 'Mark as company holiday' for that date", daily.status === 200 && daily.html.includes("No employee recorded attendance") && daily.html.includes("Mark as company holiday"));
    const { data: h, error } = await admin.client.from("company_holidays").insert({ holiday_date: day(11), name: `${TAG} Holiday` }).select("id").single();
    if (h) holidayIds.push(h.id);
    check("Management marks 11 June as a company holiday", !error, error?.message);
    const r = await record(emp);
    check("Holiday is paid: deduction drops to 1 day → ₹29,000; 1 company holiday counted", Number(r.net_salary) === 29000 && r.company_holidays === 1);
    const { error: dup } = await admin.client.from("company_holidays").insert({ holiday_date: day(11), name: `${TAG} Again` });
    check("Only one current decision per date", Boolean(dup));
    const { error: noReason } = await admin.client.from("company_holidays").update({ status: "removed" }).eq("id", h.id);
    check("Removing a holiday needs a reason", Boolean(noReason));
    await admin.client.from("company_holidays").update({ status: "removed", removed_reason: "Office was open" }).eq("id", h.id);
    check("Removed → salary recalculated back to ₹28,000", Number((await record(emp)).net_salary) === 28000);
    const { data: hist } = await service.from("company_holidays").select("status, removed_reason, removed_by").eq("id", h.id).single();
    check("Holiday history kept (removed, with reason and who)", hist.status === "removed" && hist.removed_reason === "Office was open" && hist.removed_by === admin.id);
    const { data: d2, error: dErr } = await admin.client.from("company_holidays").insert({ holiday_date: day(3), name: "Not a holiday", status: "dismissed" }).select("id").single();
    if (d2) holidayIds.push(d2.id);
    const { data: flagged2 } = await admin.client.rpc("possible_company_holidays", { p_from: M1, p_to: day(30) });
    check("'Not a holiday' decision clears the flag", !dErr && !(flagged2 ?? []).some((f) => f.day === day(3)));
    const sun = await getPage(`/attendance?view=daily&date=${day(15)}`, admin.cookie());
    check("Attendance shows 'Sunday – Weekly Holiday'", sun.html.includes("Sunday – Weekly Holiday"));
    const { error: empHol } = await ajay.client.from("company_holidays").insert({ holiday_date: day(4), name: "Hack" });
    check("Employees cannot create holidays", Boolean(empHol));
  }

  console.log("\n12. Updates reflect automatically");
  {
    const { error: attErr } = await service.from("attendance").insert({ employee_id: emp, work_date: day(10), check_in_at: `${day(10)}T04:00:00Z`, check_out_at: `${day(10)}T12:30:00Z`, status: "complete" });
    if (attErr) throw new Error(`attendance 10 June: ${attErr.message}`);
    const ra = await record(emp);
    check("Attendance added for 10 June → present wins over the unpaid classification; only its approved ½-day permission is deducted → ₹28,500", Number(ra.net_salary) === 28500, `${ra.leave_days} / ${ra.net_salary} / review ${ra.review_days}`);
    await service.from("attendance").delete().eq("employee_id", emp).eq("work_date", day(10));
    check("…and removed again → ₹28,000", Number((await record(emp)).net_salary) === 28000);
    await admin.client.from("employee_salary_details").update({ monthly_salary: 36000 }).eq("employee_id", emp);
    const r = await record(emp);
    check("Salary raised to ₹36,000 → June recalculated: ₹1,200/day, ₹2,400 deduction, ₹33,600", Number(r.daily_salary) === 1200 && Number(r.total_deduction) === 2400 && Number(r.net_salary) === 33600);
    await admin.client.from("employee_salary_details").update({ monthly_salary: 30000 }).eq("employee_id", emp);
    const page = await getPage(`/salary?month=${MONTH}`, admin.cookie());
    check("Salary Management summary: company, attendance, Sundays, holidays, deduction, final, status", page.status === 200 && page.html.includes(`${TAG} Ajay Romeo`) && page.html.includes("KickoTech") && page.html.includes("₹28,000.00") && page.html.includes("Company Holidays") && page.html.includes("Unpaid"));
  }

  console.log("\nDays before joining");
  {
    const late = await mkEmployee("Late Joiner", day(11));
    await admin.client.from("employee_salary_details").insert({ employee_id: late, monthly_salary: 30000, salary_effective_date: day(11) });
    await admin.client.rpc("recalculate_salary", { p_employee: late, p_month: M1 });
    const c = (await admin.client.rpc("calculate_salary", { p_employee: late, p_month: M1 })).data?.[0];
    check("Joined 11 June: 10 days before joining deducted → ₹20,000", c.before_joining_days === 10 && Number(c.net_salary) === 20000, `${c.before_joining_days} / ${c.net_salary}`);
  }

  console.log("\n10. Daily reminders while Unpaid (month just ended)");
  const r0 = await record(emp);
  const notes = async () => (await service.from("notification_events").select("id, title, body, dedupe_key, category").eq("event_type", "salary.payment_reminder").like("dedupe_key", `salary_reminder:${r0.id}:%`)).data ?? [];
  {
    await service.from("org_settings").update({ salary_reminder_time: "00:00" }).eq("id", settings.id);
    await service.rpc("send_salary_payment_reminders");
    await service.rpc("send_salary_payment_reminders");
    let n = await notes();
    check("Unpaid June → one reminder today (no duplicates on re-runs)", n.length === 1 && n[0].dedupe_key.endsWith(`:${today}`) && n[0].category === "salary");
    const b = n[0]?.body ?? "";
    check("Reminder: employee, company, salary month, final salary, status", n[0]?.title === "MG-OCC – SALARY PAYMENT REMINDER" && b.includes(`Employee: ${TAG} Ajay Romeo`) && b.includes("Company: KickoTech") && b.includes("Salary Month: June 2025") && b.includes("Final Payable Salary: ₹28,000.00") && b.includes("Payment Status: Unpaid") && b.includes("Action Required"));
    const { data: inbox } = await admin.client.from("notifications").select("id").eq("event_type", "salary.payment_reminder").like("body", `%${TAG}%`);
    const { data: ajayInbox } = await ajay.client.from("notifications").select("id").eq("event_type", "salary.payment_reminder");
    check("Delivered to Management only (not to employees)", (inbox ?? []).length >= 1 && (ajayInbox ?? []).length === 0);
    // Simulate yesterday's reminder having been sent: a new day sends again.
    await service.from("notification_events").update({ dedupe_key: `salary_reminder:${r0.id}:2000-01-01` }).eq("id", n[0].id);
    await service.rpc("send_salary_payment_reminders");
    n = await notes();
    check("Next day → another reminder (continues daily until Paid)", n.length === 2);
    const curRec = await record(emp, currentMonth);
    const { data: curNotes } = await service.from("notification_events").select("id").like("dedupe_key", `salary_reminder:${curRec.id}:%`);
    check("Current month (not yet ended) is not reminded", (curNotes ?? []).length === 0);
  }

  console.log("\n7. Paid / Unpaid");
  {
    const { error: empPay } = await ajay.client.rpc("mark_salary_paid", { p_record: r0.id, p_amount: 1, p_paid_on: today, p_method: "cash", p_reference: "", p_remarks: "" });
    check("Employees cannot mark salaries paid", Boolean(empPay));
    const { data: direct } = await admin.client.from("salary_calculations").update({ net_salary: 1 }).eq("id", r0.id).select("id");
    check("Salary records cannot be edited directly (only through the checked functions)", !direct?.length && Number((await record(emp)).net_salary) === 28000);
    const { error: future } = await admin.client.rpc("mark_salary_paid", { p_record: r0.id, p_amount: 28000, p_paid_on: "2099-01-01", p_method: "bank_transfer", p_reference: "", p_remarks: "" });
    check("Payment date in the future is rejected", Boolean(future));
    const { error } = await admin.client.rpc("mark_salary_paid", { p_record: r0.id, p_amount: 28000, p_paid_on: "2025-07-05", p_method: "bank_transfer", p_reference: "UTR-12345", p_remarks: "June salary" });
    check("Management marks June as Paid (amount, date, method, reference, remarks)", !error, error?.message);
    const r = await record(emp);
    check("Status Paid; amount and date recorded", r.payment_status === "paid" && Number(r.paid_amount) === 28000 && r.paid_on === "2025-07-05" && r.paid_by === admin.id);

    console.log("\n11. Reminders stop after payment");
    await service.from("notification_events").delete().like("dedupe_key", `salary_reminder:${r0.id}:${today}`);
    await service.rpc("send_salary_payment_reminders");
    check("Paid → no further reminders", (await notes()).filter((x) => x.dedupe_key.endsWith(today)).length === 0);

    console.log("\n13. History is preserved; paid figures are frozen");
    const { data: h2 } = await admin.client.from("company_holidays").insert({ holiday_date: day(10), name: `${TAG} Late holiday` }).select("id").single();
    if (h2) holidayIds.push(h2.id);
    let rr = await record(emp);
    check("Change after payment: paid figure stays ₹28,000, new figure ₹29,000 flagged for review", Number(rr.net_salary) === 28000 && Number(rr.recalculated_net) === 29000);
    const { error: noReason } = await admin.client.rpc("apply_salary_correction", { p_record: r0.id, p_reason: "" });
    check("A correction needs a reason", Boolean(noReason));
    await admin.client.rpc("apply_salary_correction", { p_record: r0.id, p_reason: "10 June confirmed as holiday after payment" });
    rr = await record(emp);
    const { data: corr } = await admin.client.from("salary_corrections").select("old_values, new_values, reason, corrected_by").eq("salary_record_id", r0.id);
    check("Correction applied with history (₹28,000 → ₹29,000, reason, who); still Paid", Number(rr.net_salary) === 29000 && rr.payment_status === "paid" && corr?.length === 1 && Number(corr[0].old_values.net_salary) === 28000 && Number(corr[0].new_values.net_salary) === 29000 && corr[0].corrected_by === admin.id);
    const { data: pays } = await admin.client.from("salary_payments").select("id, amount, status").eq("salary_record_id", r0.id);
    check("Original payment record unchanged", pays?.length === 1 && Number(pays[0].amount) === 28000 && pays[0].status === "recorded");
    const { error: voidNoReason } = await admin.client.rpc("void_salary_payment", { p_payment: pays[0].id, p_reason: "" });
    check("Voiding a payment needs a reason", Boolean(voidNoReason));
    await admin.client.rpc("void_salary_payment", { p_payment: pays[0].id, p_reason: "Wrong account" });
    rr = await record(emp);
    const { data: pays2 } = await admin.client.from("salary_payments").select("status, void_reason").eq("salary_record_id", r0.id);
    check("Voided → month back to Unpaid; voided payment kept in history", rr.payment_status === "unpaid" && pays2?.length === 1 && pays2[0].status === "voided" && pays2[0].void_reason === "Wrong account");
    await admin.client.rpc("mark_salary_paid", { p_record: r0.id, p_amount: 29000, p_paid_on: "2025-07-06", p_method: "upi", p_reference: "UPI-2", p_remarks: "" });
    const det = await getPage(`/salary/${emp}?month=${MONTH}`, admin.cookie());
    check("Employee salary page: day by day, payment history (incl. voided), corrections, previous months", det.status === 200 && det.html.includes("Sunday – Weekly Holiday") && det.html.includes("Payment history") && det.html.includes("Voided") && det.html.includes("Corrections after payment") && det.html.includes("Monthly salary records") && det.html.includes("June 2025"));
    const { data: audit } = await service.from("audit_logs").select("id").eq("table_name", "salary_payments").eq("record_id", pays[0].id);
    check("Payment changes are in the audit log", (audit ?? []).length >= 2);
  }

  console.log("\n8–9. Automatic monthly generation (every 1st)");
  {
    const before = await record(emp, currentMonth);
    await service.from("salary_calculations").delete().eq("id", before.id);
    const { data: n } = await service.rpc("generate_monthly_salary_records");
    const after = await record(emp, currentMonth);
    check("Generator creates the current month's record for every eligible employee", Number(n) >= 1 && Boolean(after));
    check("New month starts Unpaid with the configured salary", after?.payment_status === "unpaid" && Number(after.monthly_salary) === 30000);
    const jobs = sql("select jobname, schedule, active from cron.job where jobname in ('mgocc-salary-records','mgocc-salary-reminders') order by 1");
    check("Server-side jobs scheduled: records hourly, reminders every 30 min", jobs.length === 2 && jobs.every((j) => j.active) && jobs[0].schedule === "7 * * * *" && jobs[1].schedule === "*/30 * * * *");
    const { error: fut } = await admin.client.rpc("recalculate_salary", { p_employee: emp, p_month: "2099-01-01" });
    check("No records for future months", Boolean(fut));
  }

  console.log("\nPrivacy");
  {
    const reads = await Promise.all(["salary_calculations", "salary_payments", "salary_corrections", "attendance_absence_reviews"].map(async (t) => (await ajay.client.from(t).select("id").limit(5)).data?.length ?? 0));
    check("Employees cannot read salary records, payments, corrections or absence reviews", reads.every((n) => n === 0), reads.join("/"));
    const { error: days } = await ajay.client.rpc("salary_month_days", { p_employee: emp, p_month: M1 });
    const { error: calcErr } = await ajay.client.rpc("calculate_salary", { p_employee: people.ajay.id, p_month: M1 });
    check("Employees cannot run salary calculations (not even their own)", Boolean(days) && Boolean(calcErr));
    const pg = await getPage(`/salary/${emp}`, ajay.cookie());
    check("Employees are refused on the salary pages", pg.status === 307 && (pg.location ?? "").includes("/forbidden"));
  }
} catch (e) {
  state.failed++;
  console.error(`\n✖ ${e.message}`);
} finally {
  if (originalReminderTime) {
    const { data: s } = await service.from("org_settings").select("id").single();
    await service.from("org_settings").update({ salary_reminder_time: originalReminderTime }).eq("id", s.id);
  }
  const { data: recs } = await service.from("salary_calculations").select("id").in("employee_id", users.length ? users : ["00000000-0000-0000-0000-000000000000"]);
  const recIds = (recs ?? []).map((r) => r.id);
  if (recIds.length) {
    for (const id of recIds) await service.from("notification_events").delete().like("dedupe_key", `salary_reminder:${id}:%`);
    await service.from("salary_payments").delete().in("salary_record_id", recIds);
    await service.from("salary_corrections").delete().in("salary_record_id", recIds);
    await service.from("salary_calculations").delete().in("id", recIds);
  }
  if (holidayIds.length) await service.from("company_holidays").delete().in("id", holidayIds);
  for (const id of users) {
    await service.from("attendance").delete().eq("employee_id", id);
    await service.from("permission_requests").delete().eq("employee_id", id);
    await service.from("salary_calculations").delete().eq("employee_id", id);
    await service.from("employee_salary_details").delete().eq("employee_id", id);
    await service.from("employee_salary_history").delete().eq("employee_id", id);
    await service.from("notification_events").delete().eq("subject_profile_id", id);
    const { error } = await service.auth.admin.deleteUser(id);
    if (error) console.error(`  (cleanup) could not delete test user: ${error.message}`);
  }
  rmSync(tmp, { recursive: true, force: true });
  await Promise.all(sessions.map((s) => s.client.auth.signOut({ scope: "local" }).catch(() => {})));
  console.log(`\nTest data removed, reminder time restored.\nResult: ${state.passed} passed, ${state.failed} failed`);
  process.exit(state.failed ? 1 : 0);
}
