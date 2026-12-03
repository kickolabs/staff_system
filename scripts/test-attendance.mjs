// =============================================================================
// MG-OCC · Phase 6 attendance tests (plan §8, §21 Phase 6, §22 scenario 7,
// §15.17 tests 3 & 5). Needs the dev server running.
//
// Recording tests run ONLY when Ajay and Bibin have no attendance today, so
// real attendance is never touched; everything created is removed afterwards.
// =============================================================================
import { getPage, initialAccounts, makeChecker, service, userSession } from "./lib/sessions.mjs";

const { check, state } = makeChecker();
const created = [];
const sessions = [];

const { data: tz } = await service.from("org_settings").select("timezone").single();
const timezone = tz.timezone;
// Same format the app uses (src/lib/format.ts formatTime with seconds)
const fmt = (iso) =>
  new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true, timeZone: timezone }).format(new Date(iso));

try {
  const people = await initialAccounts();
  const admin = await userSession(people.admin);
  const ajay = await userSession(people.ajay);
  const bibin = await userSession(people.bibin);
  sessions.push(admin, ajay, bibin);

  const { data: today } = await service.rpc("org_today");
  const { data: existing } = await service
    .from("attendance")
    .select("employee_id")
    .eq("work_date", today)
    .in("employee_id", [ajay.id, bibin.id]);

  console.log("Pages render");
  {
    const r = await getPage("/attendance", ajay.cookie());
    check("Ajay's attendance page renders (200)", r.status === 200, String(r.status));
    check("Shows the four actions", ["Check-in", "Lunch Out", "Lunch In", "Check-out"].every((l) => r.html.includes(l)));
    check("Shows today's timeline", r.html.includes("Today&#x27;s timeline") || r.html.includes("Today's timeline"));
    check("No Management views for Ajay", !r.html.includes("Attendance monitoring"));
    const a = await getPage("/attendance", admin.cookie());
    check("Management daily view renders", a.status === 200 && a.html.includes("Attendance monitoring") && a.html.includes("Daily view"));
    check("Daily view lists Ajay and Bibin", a.html.includes(people.ajay.full_name) && a.html.includes(people.bibin.full_name));
    const ex = await getPage("/attendance?view=exceptions", admin.cookie());
    check("Exceptions view renders", ex.status === 200 && ex.html.includes("Nobody is marked absent automatically"));
    check("Exceptions never say 'Absent'", !/>\s*Absent\s*</i.test(ex.html));
  }

  // Regression (migration 8): an overdue check-in must produce an alert no
  // matter when the monitor first runs, and re-running must not duplicate it.
  // Runs BEFORE the recording tests, while Bibin has not checked in.
  console.log("\nMissing check-in alerts (§15.5, §15.17 test 4)");
  {
    const { data: s } = await service.from("org_settings").select("check_in_alert_time, working_days, timezone").single();
    const nowLocal = new Intl.DateTimeFormat("en-GB", { timeZone: s.timezone, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date());
    const dow = ((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
    const { data: checkedIn } = await service.from("attendance").select("id").eq("employee_id", bibin.id).eq("work_date", today).not("check_in_at", "is", null);
    if (s.working_days.includes(dow) && nowLocal >= s.check_in_alert_time && !checkedIn?.length) {
      const key = `missing_check_in:${bibin.id}:${today}:%`;
      await service.rpc("check_missing_attendance");
      const { count: before } = await service.from("notification_events").select("id", { count: "exact", head: true }).like("dedupe_key", key);
      await service.rpc("check_missing_attendance");
      const { count: after } = await service.from("notification_events").select("id", { count: "exact", head: true }).like("dedupe_key", key);
      check("Missing check-in alert exists for Bibin today", (before ?? 0) >= 1, String(before));
      check("Re-running the monitor does not duplicate the alert", before === after, `${before} → ${after}`);
      check("At most 3 alerts per employee per day", (after ?? 0) <= 3, String(after));
      const { data: n } = await admin.client.from("notifications").select("body").eq("event_type", "attendance.missing_check_in");
      check("Management sees the alert in-app (Not Recorded, never Absent)", Boolean(n?.some((x) => x.body.includes("Check-in Not Recorded"))) && !n?.some((x) => /absent/i.test(x.body)));
    } else {
      console.log("  • Skipped (not a working day, before the alert time, or Bibin has checked in).");
    }
  }

  if (existing?.length) {
    console.log("\n  • Skipped recording tests: Ajay or Bibin already has attendance today (real data is never touched).");
  } else {
    console.log("\nSequence validation (Ajay)");
    const rec = (s, e) => s.client.rpc("record_attendance", { p_event: e });
    let r = await rec(ajay, "lunch_in");
    check("Lunch In before Lunch Out → rejected", Boolean(r.error) && /Lunch Out/i.test(r.error.message), r.error?.message);
    r = await rec(ajay, "check_out");
    check("Check-out before Check-in → rejected", Boolean(r.error), r.error?.message);
    r = await rec(ajay, "lunch_out");
    check("Lunch Out before Check-in → rejected", Boolean(r.error), r.error?.message);

    const t0 = Date.now();
    const ci = await rec(ajay, "check_in");
    check("Check-in recorded", !ci.error, ci.error?.message);
    if (ci.data) created.push(ci.data.attendance_id);
    check("Exact server timestamp (within 60 s)", ci.data && Math.abs(new Date(ci.data.occurred_at).getTime() - t0) < 60000);
    r = await rec(ajay, "check_in");
    check("Duplicate Check-in → rejected", Boolean(r.error));
    const lo = await rec(ajay, "lunch_out");
    check("Lunch Out recorded", !lo.error, lo.error?.message);
    r = await rec(ajay, "check_out");
    check("Check-out while on lunch → rejected", Boolean(r.error) && /Lunch In/i.test(r.error.message), r.error?.message);
    const li = await rec(ajay, "lunch_in");
    check("Lunch In recorded", !li.error, li.error?.message);
    const co = await rec(ajay, "check_out");
    check("Check-out recorded", !co.error, co.error?.message);
    r = await rec(ajay, "lunch_out");
    check("Any action after Check-out → rejected", Boolean(r.error));

    const { data: row } = await service.from("attendance").select("*").eq("id", ci.data.attendance_id).single();
    check("Day marked Complete after Check-out", row.status === "complete", row.status);
    check(
      "Times stored in order",
      row.check_in_at < row.lunch_out_at && row.lunch_out_at < row.lunch_in_at && row.lunch_in_at < row.check_out_at,
    );

    console.log("\nTampering is blocked");
    const { data: upd } = await ajay.client.from("attendance").update({ check_in_at: "2020-01-01T03:30:00Z" }).eq("id", row.id).select("id");
    check("Ajay cannot edit his recorded times", (upd?.length ?? 0) === 0);
    const { data: del } = await ajay.client.from("attendance_events").delete().eq("attendance_id", row.id).select("id");
    check("Ajay cannot delete attendance events", (del?.length ?? 0) === 0);

    console.log("\nDisplay (scenario 7: exact timestamp saved AND displayed)");
    {
      const page = await getPage("/attendance", ajay.cookie());
      for (const [label, ev] of [["Check-in", ci], ["Lunch Out", lo], ["Lunch In", li], ["Check-out", co]]) {
        check(`Ajay sees ${label} at ${fmt(ev.data.occurred_at)}`, page.html.includes(fmt(ev.data.occurred_at)));
      }
      const daily = await getPage("/attendance?view=daily", admin.cookie());
      check("Management daily view shows Ajay's check-in time", daily.html.includes(fmt(ci.data.occurred_at)));
      check("Bibin shown as Not Recorded (not Absent)", daily.html.includes("Not Recorded"));
      const hist = await getPage(`/attendance?employee=${ajay.id}`, admin.cookie());
      check("Management history filtered to Ajay", hist.status === 200 && hist.html.includes(fmt(co.data.occurred_at)));
      const detail = await getPage(`/attendance/${row.id}`, admin.cookie());
      check("Record page shows events + audit history", detail.html.includes("Recorded events") && detail.html.includes("Audit history"));
      const bView = await getPage(`/attendance/${row.id}`, bibin.cookie());
      check("Bibin cannot open Ajay's attendance record", bView.status === 404, String(bView.status));
      const bPage = await getPage("/attendance", bibin.cookie());
      check("Bibin's page does not show Ajay's times", !bPage.html.includes(fmt(ci.data.occurred_at)));
    }

    console.log("\nNotifications (§15.17 tests 3 & 5)");
    {
      const { data: n } = await admin.client
        .from("notifications")
        .select("event_type, body")
        .in("event_type", ["attendance.check_in", "attendance.lunch_out", "attendance.lunch_in", "attendance.check_out"])
        .gte("created_at", new Date(t0 - 5000).toISOString());
      for (const t of ["check_in", "lunch_out", "lunch_in", "check_out"]) {
        const hit = n?.find((x) => x.event_type === `attendance.${t}` && x.body.includes(people.ajay.full_name));
        check(`Management notified: ${t.replace("_", " ")} with time`, Boolean(hit?.body.includes("Time:")));
      }
    }

    console.log("\nManagement verification locks the day");
    {
      const bi = await rec(bibin, "check_in");
      check("Bibin checks in", !bi.error, bi.error?.message);
      if (bi.data) created.push(bi.data.attendance_id);
      const { data: v, error: vErr } = await admin.client
        .from("attendance")
        .update({ status: "verified", admin_remarks: "Verified by test" })
        .eq("id", bi.data.attendance_id)
        .select("verified_by, verified_at")
        .single();
      check("Management verifies Bibin's day", !vErr && v?.verified_by === admin.id && Boolean(v?.verified_at), vErr?.message);
      const after = await rec(bibin, "lunch_out");
      check("Bibin cannot record after verification", Boolean(after.error) && /verified/i.test(after.error.message), after.error?.message);
      const { data: bUpd } = await bibin.client.from("attendance").update({ status: "complete" }).eq("id", bi.data.attendance_id).select("id");
      check("Bibin cannot un-verify", (bUpd?.length ?? 0) === 0);
    }
  }

  console.log("\nScheduled monitoring (§15.5)");
  {
    const { data: jobs, error } = await admin.client.rpc("scheduled_jobs_status");
    const job = jobs?.find((j) => j.jobname === "mgocc-missing-attendance");
    check("Missing-attendance job is scheduled and active", Boolean(job?.active), error?.message);
    check("Job's last run succeeded", job?.last_status === "succeeded", job?.last_status);
    const { error: denied } = await ajay.client.rpc("scheduled_jobs_status");
    check("Employees cannot read job status", Boolean(denied));
  }
} catch (e) {
  state.failed++;
  console.error(`\n✖ ${e.message}`);
} finally {
  if (created.length) {
    await service.from("notification_events").delete().in("attendance_id", created);
    await service.from("attendance").delete().in("id", created);
  }
  await Promise.all(sessions.map((s) => s.client.auth.signOut({ scope: "local" })));
  console.log(`\nTest attendance removed, sessions signed out.\nResult: ${state.passed} passed, ${state.failed} failed`);
  process.exit(state.failed ? 1 : 0);
}
