// =============================================================================
// MG-OCC · Enhancement Phase D tests: reminders (plan "Additional features" §4,
// §9 REMINDER TESTS). Needs the dev server running. Organisation settings are
// never changed; all "[REM-TEST …]" tasks/reminders are deleted afterwards.
// =============================================================================
import { chromium } from "playwright";
import { baseUrl, getPage, initialAccounts, makeChecker, service, userSession } from "./lib/sessions.mjs";

const { check, state } = makeChecker();
const TAG = `[REM-TEST ${Date.now()}]`;
const sessions = [];

const { data: settings } = await service.from("org_settings").select("timezone, default_task_due_time, task_reminder_interval_hours, task_due_soon_hours").single();
const TZ = settings.timezone;
const localNow = () => {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date());
  const g = (t) => p.find((x) => x.type === t).value;
  return { date: `${g("year")}-${g("month")}-${g("day")}`, time: `${g("hour") === "24" ? "00" : g("hour")}:${g("minute")}` };
};
const shiftLocal = (minutes) => {
  const d = new Date(Date.now() + minutes * 60000);
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d);
  const g = (t) => p.find((x) => x.type === t).value;
  return { date: `${g("year")}-${g("month")}-${g("day")}`, time: `${g("hour") === "24" ? "00" : g("hour")}:${g("minute")}` };
};

try {
  const people = await initialAccounts();
  const admin = await userSession(people.admin);
  const ajay = await userSession(people.ajay);
  const bibin = await userSession(people.bibin);
  sessions.push(admin, ajay, bibin);

  const mkTask = async (title, extra) => {
    const { data, error } = await service.from("tasks").insert({ title: `${TAG} ${title}`, assigned_to: ajay.id, created_by: admin.id, ...extra }).select("id").single();
    if (error) throw new Error(error.message);
    return data.id;
  };
  const remindersFor = async (taskId) => (await service.from("task_reminders").select("kind, slot, deadline_at").eq("task_id", taskId).order("sent_at")).data ?? [];
  const notes = async (s, taskId, type) => (await s.client.from("notifications").select("title, body").eq("event_type", type).like("link", `%${taskId}`)).data ?? [];

  console.log("Task deadline & due time");
  {
    const id = await mkTask("Deadline check", { due_date: "2031-06-10" });
    const { data } = await service.rpc("task_deadline", { p_due_date: "2031-06-10", p_due_time: null });
    const { data: withTime } = await service.rpc("task_deadline", { p_due_date: "2031-06-10", p_due_time: "17:00" });
    check(`No due time → default ${settings.default_task_due_time.slice(0, 5)} Asia/Kolkata`, new Date(data).toISOString() === new Date(`2031-06-10T${settings.default_task_due_time}+05:30`).toISOString(), data);
    check("Due time 05:00 PM → 17:00 Asia/Kolkata", new Date(withTime).toISOString() === "2031-06-10T11:30:00.000Z", withTime);
    const { error } = await service.from("tasks").update({ due_time: "10:00", due_date: null }).eq("id", id);
    check("Due time without a due date is rejected", Boolean(error));
  }

  console.log("\nOverdue task → reminders to employee + Management");
  const yesterday = shiftLocal(-26 * 60);
  const overdueId = await mkTask("Customer Document Verification", { due_date: yesterday.date, due_time: yesterday.time, status: "in_progress", customer_name: "Syed Talha" });
  {
    await service.rpc("check_task_reminders");
    const r = await remindersFor(overdueId);
    check("Overdue reminder recorded", r.length === 1 && r[0].kind === "overdue", JSON.stringify(r));
    const emp = await notes(ajay, overdueId, "task.reminder_overdue");
    check("Ajay gets 'Your task is still pending. Kindly make sure to complete it.'", emp.length === 1 && emp[0].body.includes("Your task is still pending. Kindly make sure to complete it."));
    check("…with task title, employee, due date, due time and status", ["Task: ", "Assigned Employee: ", "Due Date: ", "Due Time: ", "Current Status: In Progress"].every((s) => emp[0]?.body.includes(s)));
    const mg = await notes(admin, overdueId, "task.reminder_overdue_admin");
    check("Management notified of the overdue task", mg.length === 1 && mg[0].title === "MG-OCC – OVERDUE TASK");
    const b = await notes(bibin, overdueId, "task.reminder_overdue");
    check("Bibin is not notified about Ajay's task", b.length === 0);

    await service.rpc("check_task_reminders");
    await service.rpc("check_task_reminders");
    check("Re-running the job: no duplicate within the interval", (await remindersFor(overdueId)).length === 1 && (await notes(ajay, overdueId, "task.reminder_overdue")).length === 1);

    // Next interval (e.g. next day): pretend the reminder we sent belongs to the previous interval.
    const slot = r[0].slot;
    await service.from("task_reminders").update({ slot: slot - 1 }).eq("task_id", overdueId);
    await service.rpc("check_task_reminders");
    check(`Next interval (every ${settings.task_reminder_interval_hours} h) → a new reminder is sent`, (await remindersFor(overdueId)).length === 2 && (await notes(ajay, overdueId, "task.reminder_overdue")).length === 2);

    const page = await getPage(`/tasks/${overdueId}`, admin.cookie());
    check("Task page shows 'Reminders sent (2)' and the deadline with time", page.html.includes("Reminders sent (") && page.html.includes(">Overdue reminder ") && page.html.includes("Deadline"));
    const list = await getPage(`/tasks?q=${encodeURIComponent(TAG)}`, admin.cookie());
    check("Task list highlights it as Overdue", list.html.includes(">Overdue<"));

    await service.from("tasks").update({ status: "completed" }).eq("id", overdueId);
    await service.from("task_reminders").update({ slot: slot - 5 }).eq("task_id", overdueId).eq("slot", slot);
    await service.rpc("check_task_reminders");
    check("After Completed: reminders stop (nothing new sent)", (await remindersFor(overdueId)).length === 2);
  }

  console.log("\nBlocked and due-soon tasks");
  {
    const blockedId = await mkTask("Blocked visa file", { due_date: yesterday.date, due_time: yesterday.time, status: "blocked" });
    await service.rpc("check_task_reminders");
    const r = await remindersFor(blockedId);
    check("Blocked task past deadline is identified separately", r.length === 1 && r[0].kind === "blocked");
    check("…reported to Management", (await notes(admin, blockedId, "task.reminder_blocked")).length === 1);
    check("…and not sent to the employee as 'still pending'", (await notes(ajay, blockedId, "task.reminder_overdue")).length === 0);

    if (settings.task_due_soon_hours > 0) {
      const soon = shiftLocal(60);
      const soonId = await mkTask("Due in an hour", { due_date: soon.date, due_time: soon.time });
      await service.rpc("check_task_reminders");
      const s = await remindersFor(soonId);
      check(`Due within ${settings.task_due_soon_hours} h → one 'due soon' reminder to Ajay`, s.length === 1 && s[0].kind === "due_soon" && (await notes(ajay, soonId, "task.reminder_due_soon")).length === 1);
    } else console.log("  • Due-soon reminders are switched off in Settings – skipped.");

    const noDate = await mkTask("No deadline", {});
    await service.rpc("check_task_reminders");
    check("Tasks without a deadline get no reminders", (await remindersFor(noDate)).length === 0);
  }

  console.log("\nGeneral reminders: schedule maths");
  {
    const at = async (start, freq, n, custom = null) => (await service.rpc("reminder_occurrence_at", { p_start: start, p_time: "09:00", p_freq: freq, p_custom: custom, p_n: n })).data;
    const ist = (d) => new Date(`${d}T09:00:00+05:30`).toISOString();
    check("Daily: 31 Dec → 1 Jan", new Date(await at("2031-12-31", "daily", 1)).toISOString() === ist("2032-01-01"));
    check("Weekly: +7 days", new Date(await at("2031-01-06", "weekly", 2)).toISOString() === ist("2031-01-20"));
    check("Monthly from 31 Jan: 28 Feb, then 31 Mar (no drift)", new Date(await at("2031-01-31", "monthly", 1)).toISOString() === ist("2031-02-28") && new Date(await at("2031-01-31", "monthly", 2)).toISOString() === ist("2031-03-31"));
    check("Custom every 10 days", new Date(await at("2031-01-01", "custom", 3, 10)).toISOString() === ist("2031-01-31"));
  }

  console.log("\nGeneral reminders: sending, repeating, completing");
  const mkRem = async (row, recipients = [ajay.id]) => {
    const { data, error } = await admin.client.from("reminders").insert({ title: `${TAG} ${row.title}`, created_by: admin.id, ...row, ...{ title: `${TAG} ${row.title}` } }).select("*").single();
    if (error) throw new Error(error.message);
    if (recipients.length) await admin.client.from("reminder_recipients").insert(recipients.map((p) => ({ reminder_id: data.id, profile_id: p })));
    return data;
  };
  const remNotes = async (s, id) => (await s.client.from("notifications").select("title, body").eq("event_type", "reminder.due").like("link", `%${id}`)).data ?? [];
  // For reminders that link to another page (notification link = that page)
  const remNotesByTitle = async (s, title) => (await s.client.from("notifications").select("title").eq("event_type", "reminder.due").eq("title", `Reminder: ${TAG} ${title}`)).data ?? [];
  {
    const { error: empErr } = await ajay.client.from("reminders").insert({ title: `${TAG} hack`, start_date: "2031-01-01", created_by: ajay.id });
    check("Employees cannot create reminders", Boolean(empErr));

    const once = await mkRem({ title: "Pay Airtel Wi-Fi bill", category: "bill_payment", start_date: shiftLocal(-60).date, remind_time: shiftLocal(-60).time, frequency: "once", notes: "Account 1234 – ₹999" });
    check("One-time reminder due now is scheduled", once.next_run_at !== null && new Date(once.next_run_at) <= new Date());
    await service.rpc("process_due_reminders");
    await service.rpc("process_due_reminders");
    check("Ajay and Management reminded once", (await remNotes(ajay, once.id)).length === 1 && (await remNotes(admin, once.id)).length === 1);
    check("Reminder text includes notes and category", (await remNotes(ajay, once.id))[0]?.body.includes("Account 1234") && (await remNotes(ajay, once.id))[0]?.body.includes("Bill Payment"));
    const { data: o2 } = await service.from("reminders").select("next_run_at, status").eq("id", once.id).single();
    check("One-time: no further reminders, stays active until completed", o2.next_run_at === null && o2.status === "active");
    check("Bibin (not a recipient) is not reminded and cannot see it", (await remNotes(bibin, once.id)).length === 0 && !(await bibin.client.from("reminders").select("id").eq("id", once.id)).data?.length);
    const { error: bComp } = await bibin.client.rpc("complete_reminder", { p_id: once.id });
    check("Bibin cannot complete it", Boolean(bComp));
    const { error: aComp } = await ajay.client.rpc("complete_reminder", { p_id: once.id });
    const { data: o3 } = await service.from("reminders").select("status, completed_by").eq("id", once.id).single();
    check("Ajay (recipient) marks it completed", !aComp && o3.status === "completed" && o3.completed_by === ajay.id, aComp?.message);

    const daily = await mkRem({ title: "B2B follow-up call", category: "b2b_follow_up", start_date: shiftLocal(-10 * 1440).date, remind_time: "09:00", frequency: "daily", link: "/b2b" });
    check("Daily reminder starting 10 days ago is scheduled in the future (no backlog)", new Date(daily.next_run_at) > new Date());
    // Simulate time passing: step the schedule back one occurrence (the most
    // recent 09:00, which is in the past) so it is due now, exactly as it
    // would be when that time arrives for real.
    {
      const n = daily.next_occurrence - 1;
      const { data: prevAt } = await service.rpc("reminder_occurrence_at", { p_start: daily.start_date, p_time: daily.remind_time, p_freq: "daily", p_custom: null, p_n: n });
      await service.from("reminders").update({ next_occurrence: n, next_run_at: prevAt }).eq("id", daily.id);
    }
    await service.rpc("process_due_reminders");
    const { data: d2 } = await service.from("reminders").select("next_run_at, next_occurrence").eq("id", daily.id).single();
    check("Due daily reminder sent once and rescheduled to the next day", (await remNotesByTitle(ajay, "B2B follow-up call")).length === 1 && new Date(d2.next_run_at) > new Date() && new Date(d2.next_run_at) - new Date() <= 86400000 + 60000);
    check("Notification opens the linked page", (await ajay.client.from("notifications").select("link").eq("event_type", "reminder.due").eq("link", "/b2b")).data?.length >= 1);
    await admin.client.from("reminders").update({ status: "disabled" }).eq("id", daily.id);
    await service.from("reminders").update({ next_run_at: new Date(Date.now() - 60000).toISOString() }).eq("id", daily.id);
    await service.rpc("process_due_reminders");
    check("Disabled reminders are not sent", (await remNotesByTitle(ajay, "B2B follow-up call")).length === 1);
    const { data: logs } = await admin.client.from("reminder_logs").select("id").eq("reminder_id", daily.id);
    check("Sent reminders are logged", logs?.length === 1);

    const r = await getPage("/reminders?status=completed", admin.cookie());
    check("Reminders page lists the completed reminder", r.status === 200 && r.html.includes(`${TAG} Pay Airtel`));
    const aj = await getPage("/reminders?status=disabled", ajay.cookie());
    check("Ajay sees his reminders (My reminders)", aj.html.includes("My reminders") && aj.html.includes(`${TAG} B2B follow-up`));
    const bb = await getPage("/reminders?status=disabled", bibin.cookie());
    check("Bibin does not see them", !bb.html.includes(`${TAG} B2B follow-up`));
    const det = await getPage(`/reminders/${daily.id}`, bibin.cookie());
    check("Bibin opening the reminder gets 'not found'", det.status === 404);
    const nw = await getPage("/reminders/new", ajay.cookie());
    check("Employees cannot open 'New reminder'", nw.status === 307 && (nw.location ?? "").includes("/forbidden"));
  }

  console.log("\nBrowser: due time on a task + create a weekly reminder");
  {
    const browser = await chromium.launch();
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.addCookies(admin.cookie().split("; ").map((c) => { const i = c.indexOf("="); return { name: c.slice(0, i), value: c.slice(i + 1), url: baseUrl }; }));
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/tasks/new`, { waitUntil: "networkidle" });
    await page.getByLabel("Task Title").fill(`${TAG} Form deadline`);
    await page.getByLabel("Assigned Employee").selectOption(ajay.id);
    await page.getByLabel("Due Date").fill("2031-06-10");
    await page.getByLabel("Due Time").fill("17:00");
    await page.getByRole("button", { name: "Create task" }).click();
    await page.waitForURL(/\/tasks\/[0-9a-f-]{36}$/, { timeout: 30000 });
    const tid = page.url().split("/").pop();
    const { data: t } = await service.from("tasks").select("due_date, due_time").eq("id", tid).single();
    check("Task saved with due date 10-Jun-2031 and due time 05:00 PM", t.due_date === "2031-06-10" && t.due_time.startsWith("17:00"));
    check("Task page shows the deadline with time", (await page.content()).includes("10-Jun-2031") && (await page.content()).includes("05:00 PM"));

    await page.goto(`${baseUrl}/reminders/new`, { waitUntil: "networkidle" });
    await page.getByLabel("Reminder Title").fill(`${TAG} Weekly team review`);
    await page.getByLabel("Category").selectOption("company_activity");
    await page.getByLabel("First reminder date").fill("2031-06-02");
    await page.getByLabel("Time").fill("10:30");
    await page.getByLabel("Repeat").selectOption("weekly");
    await page.getByLabel(new RegExp(people.bibin.full_name)).check();
    await page.getByRole("button", { name: "Create reminder" }).click();
    await page.waitForURL(/\/reminders\/[0-9a-f-]{36}$/, { timeout: 30000 });
    const rid = page.url().split("/").pop();
    const { data: rem } = await service.from("reminders").select("frequency, next_run_at, category").eq("id", rid).single();
    check("Weekly reminder saved; first reminder 02-Jun-2031 10:30 IST", rem.frequency === "weekly" && rem.category === "company_activity" && new Date(rem.next_run_at).toISOString() === "2031-06-02T05:00:00.000Z", rem.next_run_at);
    check("Reminder page shows 'Weekly' and Bibin", (await page.content()).includes("Weekly") && (await page.content()).includes(people.bibin.full_name));
    await browser.close();
  }
} catch (e) {
  state.failed++;
  console.error(`\n✖ ${e.message}`);
} finally {
  const { data: tasks } = await service.from("tasks").select("id").like("title", `${TAG}%`);
  const tids = (tasks ?? []).map((t) => t.id);
  if (tids.length) {
    await service.from("notification_events").delete().in("task_id", tids);
    await service.from("tasks").delete().in("id", tids);
  }
  const { data: rems } = await service.from("reminders").select("id").like("title", `${TAG}%`);
  for (const r of rems ?? []) await service.from("notification_events").delete().like("dedupe_key", `reminder:${r.id}:%`);
  if (rems?.length) await service.from("reminders").delete().in("id", rems.map((r) => r.id));
  await Promise.all(sessions.map((s) => s.client.auth.signOut({ scope: "local" })));
  console.log(`\nTest data removed (organisation settings untouched).\nResult: ${state.passed} passed, ${state.failed} failed`);
  process.exit(state.failed ? 1 : 0);
}
