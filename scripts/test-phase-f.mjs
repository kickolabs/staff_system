// =============================================================================
// MG-OCC · Enhancement Phase F tests: task completion timeline & performance
// (plan "Additional features" §6). Needs the dev server.
// All "[PERF-TEST …]" tasks (with history, activity, notifications) are deleted.
// =============================================================================
import { getPage, initialAccounts, makeChecker, service, userSession } from "./lib/sessions.mjs";

const { check, state } = makeChecker();
const TAG = `[PERF-TEST ${Date.now()}]`;
const sessions = [];
const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

try {
  const people = await initialAccounts();
  const admin = await userSession(people.admin);
  const ajay = await userSession(people.ajay);
  const bibin = await userSession(people.bibin);
  sessions.push(admin, ajay, bibin);
  const { data: today } = await service.rpc("org_today");

  const mkTask = async (title, extra = {}) => {
    const { data, error } = await service
      .from("tasks")
      .insert({ title: `${TAG} ${title}`, assigned_to: ajay.id, created_by: admin.id, priority: "medium", ...extra })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return data;
  };
  const perf = async (id) => (await service.from("task_performance").select("*").eq("id", id).single()).data;
  const task = async (id) => (await service.from("tasks").select("*").eq("id", id).single()).data;

  console.log("Result rules");
  const timely = await mkTask("Timely task", { due_date: addDays(today, 2), due_time: "18:30" });
  {
    const { error } = await ajay.client.from("tasks").update({ status: "completed" }).eq("id", timely.id);
    check("Ajay completes a task before its deadline", !error, error?.message);
    const p = await perf(timely.id);
    check("→ Timely Completed (green), 0 minutes late", p.result === "timely" && p.minutes_late === 0);
    const t = await task(timely.id);
    check("Completion time is the server clock (within a minute of now)", Math.abs(Date.parse(t.completed_at) - Date.now()) < 60_000);
  }
  const late = await mkTask("Late task", { due_date: addDays(today, -1), due_time: "10:00" });
  {
    await ajay.client.from("tasks").update({ status: "completed" }).eq("id", late.id);
    const p = await perf(late.id);
    check("Completed after the deadline (yesterday 10:00) → Late Completed (red)", p.result === "late" && p.minutes_late > 60);
    const { data: hist } = await service.from("task_completion_history").select("*").eq("task_id", late.id);
    check("Completion history row stores the deadline as it was", hist?.length === 1 && hist[0].result === "late" && hist[0].deadline_at === p.deadline_at);
  }
  const overdue = await mkTask("Overdue task", { due_date: addDays(today, -2), due_time: "18:30", status: "in_progress" });
  check("Not completed, deadline passed → Overdue (orange)", (await perf(overdue.id)).result === "overdue");
  const pending = await mkTask("Pending task", { due_date: addDays(today, 5) });
  check("Not completed, deadline ahead → Pending (yellow)", (await perf(pending.id)).result === "pending");
  const noDeadline = await mkTask("No-deadline task");
  check("Not completed, no deadline → Pending", (await perf(noDeadline.id)).result === "pending");
  const blocked = await mkTask("Blocked task", { due_date: addDays(today, -1), status: "blocked" });
  check("Blocked (even past deadline) → Blocked (grey)", (await perf(blocked.id)).result === "blocked");
  {
    const dl = (await perf(pending.id)).deadline_at;
    check("Task without a due time uses the default deadline time (6:30 PM IST)", dl === `${addDays(today, 5)}T13:00:00+00:00`, dl);
  }

  console.log("\nTimestamps cannot be manipulated");
  {
    const t0 = await task(late.id);
    const { error } = await ajay.client.from("tasks").update({ completed_at: `${addDays(today, -3)}T05:00:00+00:00` }).eq("id", late.id);
    const t1 = await task(late.id);
    check("Employee cannot back-date a completion time", t1.completed_at === t0.completed_at, error?.message);
    check("…so the late task stays Late", (await perf(late.id)).result === "late");
    const { error: e2 } = await ajay.client.from("tasks").update({ status: "completed", completed_at: "2000-01-01T00:00:00Z" }).eq("id", overdue.id);
    const t2 = await task(overdue.id);
    check("Completion time typed in on completion is replaced by the server time", !e2 && Date.parse(t2.completed_at) > Date.now() - 60_000, e2?.message);
    await service.from("tasks").update({ status: "in_progress" }).eq("id", overdue.id);
    const a0 = (await task(pending.id)).assigned_at;
    await ajay.client.from("tasks").update({ assigned_at: "2000-01-01T00:00:00Z" }).eq("id", pending.id);
    check("Employee cannot change the assignment date", (await task(pending.id)).assigned_at === a0);
    await admin.client.from("tasks").update({ assigned_at: "2000-01-01T00:00:00Z" }).eq("id", pending.id);
    check("Management cannot type an assignment date either", (await task(pending.id)).assigned_at === a0);
    const { error: e3 } = await ajay.client.from("task_completion_history").insert({ task_id: late.id, assigned_at: a0, completed_at: a0, result: "timely" });
    const { data: e4 } = await ajay.client.from("task_completion_history").update({ result: "timely" }).eq("task_id", late.id).select("id");
    check("Completion history cannot be written or edited by users", Boolean(e3) && !e4?.length);
    const { data: hb } = await bibin.client.from("task_completion_history").select("id").eq("task_id", late.id);
    const { data: pb } = await bibin.client.from("task_performance").select("id").eq("id", late.id);
    check("Bibin cannot see Ajay's completion history or performance", hb?.length === 0 && pb?.length === 0);
  }

  console.log("\nDeadline changes & reopening");
  {
    const { error } = await admin.client.from("tasks").update({ due_date: addDays(today, 10), due_time: "12:00" }).eq("id", late.id);
    check("Management extends the late task's deadline", !error, error?.message);
    check("Past result is preserved (still Late after the deadline edit)", (await perf(late.id)).result === "late");
    const { data: logs } = await service.from("task_activity_logs").select("details").eq("task_id", late.id).eq("action", "deadline_changed");
    const d = logs?.[0]?.details ?? {};
    check("Deadline change logged with old and new deadline", logs?.length === 1 && d.from_date === addDays(today, -1) && d.to_date === addDays(today, 10) && String(d.to_time).startsWith("12:00"));
    await admin.client.from("tasks").update({ status: "in_progress" }).eq("id", late.id);
    check("Reopened → result recalculated (Pending, deadline now ahead)", (await perf(late.id)).result === "pending" && (await task(late.id)).completed_at === null);
    await ajay.client.from("tasks").update({ status: "completed" }).eq("id", late.id);
    const { data: hist } = await service.from("task_completion_history").select("result, reopened_at").eq("task_id", late.id).order("completed_at");
    check("Completed again before the new deadline → Timely; earlier Late completion kept as reopened", (await perf(late.id)).result === "timely" && hist?.length === 2 && hist[0].result === "late" && hist[0].reopened_at && hist[1].result === "timely" && !hist[1].reopened_at);
    await admin.client.from("tasks").update({ status: "in_progress" }).eq("id", late.id);
    await ajay.client.from("tasks").update({ status: "completed" }).eq("id", late.id);
    await service.from("tasks").update({ completed_at: `${addDays(today, 11)}T10:00:00+00:00` }).eq("id", late.id);
    check("Trusted server correction of completion time re-evaluates (→ Late)", (await perf(late.id)).result === "late");
  }

  console.log("\nCounts (dashboards)");
  {
    const mine = (await ajay.client.rpc("task_performance_counts", { p_from: today.slice(0, 8) + "01" })).data ?? [];
    check("Employee counts include only their own tasks", mine.length > 0 && mine.every((r) => r.assigned_to === ajay.id));
    const all = (await admin.client.rpc("task_performance_counts", { p_from: today.slice(0, 8) + "01" })).data ?? [];
    const sum = (rows, res) => rows.filter((r) => r.result === res && r.assigned_to === ajay.id).reduce((a, r) => a + Number(r.total), 0);
    check("Management counts match per-employee counts", ["timely", "late", "overdue", "blocked", "pending"].every((r) => sum(all, r) === sum(mine, r)));
    const { data: anon } = await service.rpc("task_performance_counts", { p_from: "2100-01-01" });
    check("Counts filter by assignment date (none assigned in 2100)", (anon ?? []).length === 0);
  }

  console.log("\nPages");
  {
    const tl = await getPage(`/tasks?perf=late&q=${encodeURIComponent("PERF-TEST")}`, admin.cookie());
    check("Task list filter 'Late Completed' shows only late tasks", tl.status === 200 && tl.html.includes(`${TAG} Late task`) && !tl.html.includes(`${TAG} Timely task`));
    const tall = await getPage(`/tasks?q=${encodeURIComponent("PERF-TEST")}`, admin.cookie());
    check("Task list has a Result column with coloured results", tall.html.includes(">Result<") && tall.html.includes("Timely Completed") && tall.html.includes("Overdue") && tall.html.includes("bg-orange-500"));
    const det = await getPage(`/tasks/${late.id}`, ajay.cookie());
    check("Task page shows the completion timeline and history", det.html.includes("Completion timeline") && det.html.includes("Completion history") && det.html.includes("Late Completed") && det.html.includes("changed the deadline"));
    const ov = await getPage("/overview", admin.cookie());
    check("Management dashboard: performance boxes (Total Assigned … Blocked)", ov.html.includes("Task performance") && ov.html.includes("Total Assigned") && ov.html.includes("/reports/performance?month="));
    const ova = await getPage("/overview", ajay.cookie());
    check("Employee dashboard: 'My task performance' with Completed box and history link", ova.html.includes("My task performance") && ova.html.includes("My performance history") && ova.html.includes("&amp;status=completed"));
    const rep = await getPage("/reports/performance?result=late", admin.cookie());
    check("Performance report filtered to Late", rep.status === 200 && rep.html.includes(`${TAG} Late task`) && !rep.html.includes(`${TAG} Timely task`) && rep.html.includes("Download CSV"));
    const repB = await getPage(`/reports/performance?employee=${ajay.id}`, bibin.cookie());
    check("Bibin's report never shows Ajay's tasks (even with ?employee=Ajay)", repB.status === 200 && !repB.html.includes(TAG));
    const bad = await getPage("/reports/performance?from=2026-12-10&to=2026-12-01", admin.cookie());
    check("Invalid range shows an error", bad.html.includes("start date must be on or before"));
    const csv = await getPage(`/reports/performance/export?month=${today.slice(0, 7)}&employee=${ajay.id}`, admin.cookie());
    check("CSV export (summary + rows, with Result column)", csv.status === 200 && csv.html.includes("MG-OCC Task Performance") && csv.html.includes("Time Late") && csv.html.includes(`${TAG} Late task`) && csv.html.includes("Late Completed"));
    const csvB = await getPage(`/reports/performance/export?employee=${ajay.id}`, bibin.cookie());
    check("Bibin's CSV export contains none of Ajay's tasks", csvB.status === 200 && !csvB.html.includes(TAG));
    const csvAnon = await getPage("/reports/performance/export", "");
    check("CSV export requires sign-in", csvAnon.status === 401 || csvAnon.status === 307);
    const reports = await getPage("/reports", admin.cookie());
    check("Reports page links to Task performance", reports.html.includes('href="/reports/performance"'));
  }
} catch (e) {
  state.failed++;
  console.error(`\n✖ ${e.message}`);
} finally {
  const { data: tasks } = await service.from("tasks").select("id").like("title", `${TAG}%`);
  const ids = (tasks ?? []).map((t) => t.id);
  if (ids.length) {
    await service.from("notification_events").delete().in("task_id", ids);
    await service.from("tasks").delete().in("id", ids);
  }
  await Promise.all(sessions.map((s) => s.client.auth.signOut({ scope: "local" })));
  console.log(`\nTest data removed.\nResult: ${state.passed} passed, ${state.failed} failed`);
  process.exit(state.failed ? 1 : 0);
}
