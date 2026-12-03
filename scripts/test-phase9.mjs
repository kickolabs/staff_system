// =============================================================================
// MG-OCC · Phase 9 tests: staff management (§12), staff news (§13, §15.17
// test 8), notification centre (§15.10), activity monitor (§15A), settings.
// Needs the dev server running. Creates a temporary test staff account and
// test announcements; everything is removed at the end. Real users'
// notifications are never marked read.
// =============================================================================
import { getPage, initialAccounts, makeChecker, service, userSession } from "./lib/sessions.mjs";

const { check, state } = makeChecker();
const stamp = Date.now();
const TAG = `[P9-TEST ${stamp}]`;
const sessions = [];
const cleanup = { users: [], announcements: [] };

try {
  const people = await initialAccounts();
  const admin = await userSession(people.admin);
  const ajay = await userSession(people.ajay);
  const bibin = await userSession(people.bibin);
  sessions.push(admin, ajay, bibin);

  // ================================================================ STAFF
  console.log("Staff management");
  const email = `mgocc-test-${stamp}@example.com`;
  const { data: created, error: cErr } = await service.auth.admin.createUser({
    email,
    password: `Tmp-${stamp}-pass`,
    email_confirm: true,
    app_metadata: { must_change_password: true },
  });
  check("Login account created through the Admin API", !cErr, cErr?.message);
  const newId = created?.user?.id;
  if (newId) cleanup.users.push(newId);
  const { error: pErr } = await admin.client.from("profiles").insert({
    id: newId, full_name: `${TAG} Test Staff`, employee_id: `MG-TEST-${String(stamp).slice(-6)}`, email,
    designation: "Test Designation", department: "QA", role: "employee", status: "active",
  });
  check("Management creates the staff profile", !pErr, pErr?.message);
  const { data: np } = await service.from("profiles").select("role").eq("id", newId).single();
  check("New staff is an Employee, not Super Admin", np?.role === "employee");
  const { data: sn } = await service.from("notification_events").select("id").eq("event_type", "staff.created").eq("subject_profile_id", newId);
  check("Staff creation recorded as a notification event", sn?.length === 1);

  const newbie = await userSession({ id: newId, email, full_name: "Test Staff" });
  sessions.push(newbie);
  {
    const o = await getPage("/overview", newbie.cookie());
    check("New staff can sign in and see an employee dashboard", o.status === 200 && o.html.includes("My Tasks") && !o.html.includes("Total Staff"));
    check("Temporary-password banner shown", o.html.includes("temporary password"));
    const { data: seen } = await newbie.client.from("tasks").select("id").limit(5);
    check("New staff sees no one else's tasks", (seen?.length ?? 0) === 0);
    const { error: promote } = await newbie.client.from("profiles").update({ role: "super_admin" }).eq("id", newId);
    check("New staff cannot promote themselves", Boolean(promote));
    const { error: phone } = await newbie.client.from("profiles").update({ phone: "+91 90000 00000" }).eq("id", newId);
    check("Staff can update their own phone", !phone, phone?.message);
    const { error: desig } = await newbie.client.from("profiles").update({ designation: "CEO" }).eq("id", newId);
    check("Staff cannot change their own designation", Boolean(desig));
  }
  {
    const list = await getPage("/staff", admin.cookie());
    check("Staff list shows the new account", list.status === 200 && list.html.includes(`${TAG} Test Staff`));
    const d = await getPage(`/staff/${newId}`, admin.cookie());
    check("Staff page renders (details, tasks, history)", d.status === 200 && d.html.includes("Profile change history") && d.html.includes("Test Designation"));
    for (const path of ["/staff", "/staff/new", `/staff/${newId}`, "/settings", "/activity"]) {
      const r = await getPage(path, ajay.cookie());
      check(`Ajay is blocked from ${path}`, r.status === 307 && (r.location ?? "").includes("/forbidden"), `${r.status} ${r.location}`);
    }
  }

  console.log("\nDeactivate / reactivate");
  {
    await admin.client.from("profiles").update({ status: "inactive" }).eq("id", newId);
    await service.auth.admin.updateUserById(newId, { ban_duration: "876000h" });
    const r = await getPage("/overview", newbie.cookie());
    check("Deactivated staff is signed out of the app", r.status === 307 && /\/auth\/signout|\/login/.test(r.location ?? ""), `${r.status} ${r.location}`);
    const { data: rows } = await newbie.client.from("tasks").select("id").limit(1);
    check("Deactivated staff gets no data", (rows?.length ?? 0) === 0);
    let blocked = false;
    try {
      await userSession({ id: newId, email, full_name: "x" });
    } catch {
      blocked = true;
    }
    check("Deactivated staff cannot sign in again", blocked);
    const { data: ev } = await service.from("notification_events").select("id").eq("event_type", "staff.deactivated").eq("subject_profile_id", newId);
    check("Management notified: account deactivated", ev?.length === 1);
    await admin.client.from("profiles").update({ status: "active" }).eq("id", newId);
    await service.auth.admin.updateUserById(newId, { ban_duration: "none" });
    const again = await userSession({ id: newId, email, full_name: "x" });
    sessions.push(again);
    const o = await getPage("/overview", again.cookie());
    check("Reactivated staff can sign in again", o.status === 200);
  }

  // ================================================================= NEWS
  console.log("\nStaff news (§15.17 test 8)");
  const newA = async (row) => {
    const { data, error } = await admin.client.from("announcements").insert({ created_by: admin.id, status: "draft", ...row }).select("id").single();
    if (data) cleanup.announcements.push(data.id);
    return { data, error };
  };
  const { data: a1 } = await newA({ title: `${TAG} Office closed Friday`, body: "The office is closed on Friday for maintenance." });
  {
    const { data: hidden } = await ajay.client.from("announcements").select("id").eq("id", a1.id);
    check("Drafts are invisible to staff", hidden?.length === 0);
    await admin.client.from("announcements").update({ status: "published" }).eq("id", a1.id);
    const n = async (s) => (await s.client.from("notifications").select("id").eq("event_type", "announcement.published").like("link", `%${a1.id}`)).data ?? [];
    check("Ajay receives an in-app notification", (await n(ajay)).length === 1);
    check("Bibin receives an in-app notification", (await n(bibin)).length === 1);
    const feed = await getPage("/news", ajay.cookie());
    check("Ajay sees it in Staff News marked New", feed.html.includes(`${TAG} Office closed`) && feed.html.includes(">New<"));
    const { data: before } = await newbie.client.rpc("unread_announcement_count");
    await getPage(`/news/${a1.id}`, newbie.cookie());
    const { data: after } = await newbie.client.rpc("unread_announcement_count");
    check("Opening it marks it read (unread count drops)", before >= 1 && after === before - 1, `${before} → ${after}`);
    const detail = await getPage(`/news/${a1.id}`, admin.cookie());
    check("Management sees read tracking", /Read by (<!-- -->)?1/.test(detail.html));
  }
  {
    const { data: a2 } = await newA({ title: `${TAG} For Bibin only`, body: "Targeted", audience: "selected" });
    await admin.client.from("announcement_targets").insert({ announcement_id: a2.id, profile_id: bibin.id });
    await admin.client.from("announcements").update({ status: "published" }).eq("id", a2.id);
    const { data: bSees } = await bibin.client.from("announcements").select("id").eq("id", a2.id);
    const { data: aSees } = await ajay.client.from("announcements").select("id").eq("id", a2.id);
    check("Targeted announcement visible to Bibin", bSees?.length === 1);
    check("…and hidden from Ajay", aSees?.length === 0);
    const { data: aN } = await ajay.client.from("notifications").select("id").like("link", `%${a2.id}`);
    check("Ajay is not notified about it", aN?.length === 0);
    const page = await getPage(`/news/${a2.id}`, ajay.cookie());
    check("Ajay opening it gets 'not found'", page.status === 404, String(page.status));
  }
  {
    const future = new Date(Date.now() + 3 * 86400000).toISOString();
    const { data: a3 } = await newA({ title: `${TAG} Scheduled`, body: "Future", publish_at: future });
    await admin.client.from("announcements").update({ status: "published" }).eq("id", a3.id);
    const { data: early } = await bibin.client.from("notifications").select("id").like("link", `%${a3.id}`);
    const { data: vis } = await bibin.client.from("announcements").select("id").eq("id", a3.id);
    check("Scheduled announcement: not visible early", vis?.length === 0);
    check("Scheduled announcement: no early notification (migration 11)", early?.length === 0);
    await service.from("announcements").update({ publish_at: new Date(Date.now() - 60000).toISOString() }).eq("id", a3.id);
    const r1 = await service.rpc("publish_due_announcements");
    const r2 = await service.rpc("publish_due_announcements");
    const { data: due } = await bibin.client.from("notifications").select("id").like("link", `%${a3.id}`);
    check("When due, the scheduled job notifies staff once", due?.length === 1 && r2.data === 0, `notified=${due?.length} second-run=${r2.data} first=${r1.data}`);
    await admin.client.from("announcements").update({ status: "archived" }).eq("id", a3.id);
    const { data: arch } = await bibin.client.from("announcements").select("id").eq("id", a3.id);
    check("Archived announcements disappear for staff", arch?.length === 0);
  }

  // ======================================================== NOTIFICATIONS
  console.log("\nNotification centre (test account only)");
  {
    const page = await getPage("/notifications", newbie.cookie());
    check("Notification history renders", page.status === 200 && page.html.includes("Notification history"));
    const unread = await getPage("/notifications?state=unread&category=announcement", newbie.cookie());
    check("Filters by unread + category", unread.status === 200 && unread.html.includes("Staff announcement"));
    const { data: n } = await newbie.client.rpc("mark_all_notifications_read");
    const { count } = await newbie.client.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
    check("Mark all as read", (n ?? 0) >= 1 && count === 0, `marked=${n} remaining=${count}`);
    const { data: others } = await newbie.client.from("notifications").select("recipient_id").neq("recipient_id", newId);
    check("Only their own notifications are visible", (others?.length ?? 0) === 0);
  }

  // ======================================================= ACTIVITY & SETTINGS
  console.log("\nActivity monitor & settings");
  {
    const a = await getPage("/activity", admin.cookie());
    check("Activity monitor renders for Management", a.status === 200 && a.html.includes("Employee activity monitor") && a.html.includes(people.ajay.full_name) && a.html.includes("Chronological activity timeline"));
    const f = await getPage(`/activity?employee=${people.bibin.id}`, admin.cookie());
    check("Filter by employee", f.html.includes(people.bibin.full_name) && !f.html.includes(`/staff/${people.ajay.id}`));
    for (const tab of ["organisation", "notifications", "channels", "audit", "roles"]) {
      const s = await getPage(`/settings?tab=${tab}`, admin.cookie());
      check(`Settings tab renders: ${tab}`, s.status === 200 && !s.html.includes("Something went wrong"), String(s.status));
    }
    const ch = await getPage("/settings?tab=channels", admin.cookie());
    check("Channel status is honest (WhatsApp not connected)", ch.html.includes("Not connected"));
    check("Scheduled jobs listed (attendance + announcements)", ch.html.includes("missing attendance") && ch.html.includes("scheduled announcements"));
    const { error: tz } = await admin.client.from("org_settings").update({ timezone: "Mars/Phobos" }).eq("id", true);
    check("Invalid timezone is rejected by the database", Boolean(tz));
    const p = await getPage("/profile", ajay.cookie());
    check("My Profile renders with change-password", p.status === 200 && p.html.includes("Change password"));
  }
} catch (e) {
  state.failed++;
  console.error(`\n✖ ${e.message}`);
} finally {
  if (cleanup.announcements.length) {
    await service.from("notification_events").delete().like("dedupe_key", "announcement:%").in("id",
      ((await service.from("notification_events").select("id, link").like("dedupe_key", "announcement:%")).data ?? [])
        .filter((e) => cleanup.announcements.some((id) => e.link?.endsWith(id))).map((e) => e.id).concat(["00000000-0000-0000-0000-000000000000"]));
    await service.from("announcements").delete().in("id", cleanup.announcements);
  }
  await Promise.all(sessions.map((s) => s.client.auth.signOut({ scope: "local" }).catch(() => {})));
  for (const id of cleanup.users) {
    await service.from("notification_events").delete().eq("subject_profile_id", id);
    await service.auth.admin.deleteUser(id); // profile cascades
  }
  console.log(`\nTest data removed, sessions signed out.\nResult: ${state.passed} passed, ${state.failed} failed`);
  process.exit(state.failed ? 1 : 0);
}
