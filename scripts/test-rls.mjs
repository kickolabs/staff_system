// =============================================================================
// MG-OCC · Role-based access tests against the REAL Supabase database
// (plan §21 Phase 3 + §22 scenarios 1–4, 7, 8 + §15.17 tests 1, 3, 10, 12)
//
// Usage:  pnpm test:rls     (no passwords needed – see scripts/lib/sessions.mjs)
// Every test row is tagged "[RLS-TEST]" and removed afterwards with the
// service-role key. Attendance tests run only if Ajay/Bibin have no
// attendance recorded today, so real attendance is never touched.
// =============================================================================
import { initialAccounts, service, userSession } from "./lib/sessions.mjs";

const TAG = "[RLS-TEST]";
let passed = 0;
let failed = 0;

function check(name, ok, detail = "") {
  if (ok) {
    passed++;
    console.log(`  ✔ ${name}`);
  } else {
    failed++;
    console.log(`  ✖ ${name}${detail ? `  → ${detail}` : ""}`);
  }
}

const created = { tasks: [], finance: [], attendance: [], partners: [] };

try {
  const people = await initialAccounts();
  const admin = await userSession(people.admin);
  const ajay = await userSession(people.ajay);
  const bibin = await userSession(people.bibin);
  console.log("Signed in as Management, Ajay and Bibin.\n");

  // ---------------------------------------------------------------- profiles
  console.log("Profiles & permissions");
  {
    const { data } = await ajay.client.from("profiles").select("id");
    check("Ajay sees only his own profile", data?.length === 1 && data[0].id === ajay.id, JSON.stringify(data));
    const { data: b } = await ajay.client.from("profiles").select("id").eq("id", bibin.id);
    check("Ajay cannot read Bibin's profile", b?.length === 0);
    const { error } = await ajay.client.from("profiles").update({ role: "super_admin" }).eq("id", ajay.id);
    check("Ajay cannot promote himself to Super Admin", Boolean(error), "update succeeded");
    const { data: all } = await admin.client.from("profiles").select("id");
    check("Management sees all profiles", (all?.length ?? 0) >= 3);
    const { error: insErr } = await ajay.client
      .from("profiles")
      .insert({ id: crypto.randomUUID(), full_name: "X", employee_id: "X-1", email: "x@example.com" });
    check("Ajay cannot create staff accounts", Boolean(insErr));
  }

  // ------------------------------------------------------------------- tasks
  console.log("\nTasks (scenarios 4–6)");
  let ajayTaskId;
  {
    const message = "Full customer message ".repeat(40).trim();
    const { data, error } = await ajay.client
      .from("tasks")
      .insert({
        title: `${TAG} Ajay task`,
        customer_name: "Test Customer",
        assigned_to: ajay.id,
        created_by: bibin.id, // attempt to forge creator – trigger must override
        customer_message: message,
      })
      .select("id, created_by, customer_message, status")
      .single();
    check("Ajay creates his own task", !error && Boolean(data), error?.message);
    if (data) {
      ajayTaskId = data.id;
      created.tasks.push(data.id);
      check("Forged created_by is replaced by the real user", data.created_by === ajay.id);
    }

    const { error: e2, data: d2 } = await ajay.client
      .from("tasks")
      .insert({ title: `${TAG} for Bibin`, assigned_to: bibin.id })
      .select("id");
    if (d2?.[0]) created.tasks.push(d2[0].id);
    check("Ajay cannot create a task assigned to Bibin", Boolean(e2));

    const { data: bSees } = await bibin.client.from("tasks").select("id").eq("id", ajayTaskId);
    check("Bibin cannot see Ajay's task", bSees?.length === 0);

    const { data: aSees } = await admin.client
      .from("tasks")
      .select("id, customer_message")
      .eq("id", ajayTaskId)
      .single();
    check("Management sees Ajay's task", Boolean(aSees));
    check("Management reads the complete customer message", aSees?.customer_message === message);

    const { data: upd, error: e3 } = await bibin.client
      .from("tasks")
      .update({ status: "completed" })
      .eq("id", ajayTaskId)
      .select("id");
    check("Bibin cannot update Ajay's task", !e3 && upd?.length === 0);

    const { error: e4 } = await ajay.client.from("tasks").update({ assigned_to: bibin.id }).eq("id", ajayTaskId);
    check("Ajay cannot reassign his task", Boolean(e4));

    const { error: e5 } = await ajay.client.from("tasks").update({ status: "bidding" }).eq("id", ajayTaskId);
    check("Ajay can move his task to Bidding", !e5, e5?.message);

    const { data: log } = await admin.client
      .from("task_activity_logs")
      .select("action")
      .eq("task_id", ajayTaskId);
    const actions = (log ?? []).map((l) => l.action);
    check(
      "Activity history records creation, customer message and status change",
      actions.includes("created") && actions.includes("customer_message_added") && actions.includes("status_changed"),
      actions.join(","),
    );

    const { data: mgmtTask, error: e6 } = await admin.client
      .from("tasks")
      .insert({ title: `${TAG} Assigned to Bibin`, assigned_to: bibin.id })
      .select("id")
      .single();
    if (mgmtTask) created.tasks.push(mgmtTask.id);
    check("Management assigns a task to Bibin", !e6, e6?.message);
    const { data: bibinGets } = await bibin.client.from("tasks").select("id").eq("id", mgmtTask?.id ?? "");
    check("Bibin receives the assigned task", bibinGets?.length === 1);
    const { data: bibinNotif } = await bibin.client
      .from("notifications")
      .select("id")
      .eq("event_type", "task.assigned")
      .like("link", `%${mgmtTask?.id}`);
    check("Bibin gets an in-app 'task assigned' notification", (bibinNotif?.length ?? 0) === 1);
  }

  // ---------------------------------------------------------- notifications
  console.log("\nNotifications (§15.17 tests 1, 10, 12)");
  {
    const { data: n } = await admin.client
      .from("notifications")
      .select("id, title, body")
      .eq("event_type", "task.created")
      .like("link", `%${ajayTaskId}`);
    check("Management receives an in-app notification for Ajay's new task", n?.length === 1);
    check("Notification names the employee", Boolean(n?.[0]?.body?.includes("Employee:")));

    const { data: leak } = await bibin.client.from("notifications").select("id").like("link", `%${ajayTaskId}`);
    check("Bibin does not receive notifications about Ajay's task", leak?.length === 0);

    const { data: prefs } = await ajay.client.from("notification_preferences").select("*");
    check("Ajay cannot read notification settings", prefs?.length === 0);
    const { data: deliveries } = await ajay.client.from("notification_deliveries").select("id");
    check("Ajay cannot read notification delivery history", deliveries?.length === 0);
    const { error: rpcErr } = await ajay.client.rpc("emit_notification_event", {
      p_event_type: "x", p_dedupe_key: "x", p_category: "system", p_actor_id: null,
      p_title: "x", p_body: "x", p_link: null,
    });
    check("Ajay cannot call the internal notification function", Boolean(rpcErr));

    // Idempotency: emit the same event twice with the service role
    const key = `rls-test-dedupe:${Date.now()}`;
    const args = {
      p_event_type: "system.test", p_dedupe_key: key, p_category: "system", p_actor_id: null,
      p_title: `${TAG} dedupe`, p_body: "test", p_link: null,
    };
    const first = await service.rpc("emit_notification_event", args);
    const second = await service.rpc("emit_notification_event", args);
    if (first.error) {
      check("Duplicate events are ignored", false, first.error.message);
    } else {
      check("Duplicate events are ignored (second emit returns null)", first.data && second.data === null);
      const { count } = await service
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("event_id", first.data);
      const { count: admins } = await service
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("role", "super_admin")
        .eq("status", "active");
      check("Exactly one notification per Management account", count === admins, `${count} vs ${admins}`);
      await service.from("notification_events").delete().eq("dedupe_key", key);
    }
  }

  // ---------------------------------------------------------------- finance
  console.log("\nFinancial records (scenario 8)");
  {
    const { data: rec, error } = await ajay.client
      .from("financial_records")
      .insert({
        transaction_date: new Date().toISOString().slice(0, 10),
        description: `${TAG} Software Subscription`,
        category: "Software",
        amount: 2499,
        payment_method: "upi",
        employee_id: bibin.id, // forged – must be replaced
      })
      .select("id, employee_id, status")
      .single();
    check("Ajay submits a financial record", !error, error?.message);
    if (rec) {
      created.finance.push(rec.id);
      check("Record owner is forced to Ajay", rec.employee_id === ajay.id);

      const { error: apprErr } = await ajay.client
        .from("financial_records")
        .update({ status: "approved" })
        .eq("id", rec.id);
      check("Ajay cannot approve his own record", Boolean(apprErr));

      const { data: del } = await ajay.client.from("financial_records").delete().eq("id", rec.id).select("id");
      const { data: still } = await service.from("financial_records").select("id").eq("id", rec.id);
      check("Ajay cannot delete a financial record", (del?.length ?? 0) === 0 && still?.length === 1);

      const { data: bSees } = await bibin.client.from("financial_records").select("id").eq("id", rec.id);
      check("Bibin cannot see Ajay's financial record", bSees?.length === 0);

      const { error: revErr, data: rev } = await admin.client
        .from("financial_records")
        .update({ status: "approved", admin_remarks: "OK" })
        .eq("id", rec.id)
        .select("reviewed_by")
        .single();
      check("Management approves the record", !revErr && rev?.reviewed_by === admin.id, revErr?.message);

      const { error: editApproved } = await ajay.client
        .from("financial_records")
        .update({ description: `${TAG} changed` })
        .eq("id", rec.id);
      const { data: after } = await service.from("financial_records").select("description").eq("id", rec.id).single();
      check(
        "Ajay cannot edit an approved record",
        Boolean(editApproved) || after?.description === `${TAG} Software Subscription`,
      );

      const { data: fn } = await admin.client
        .from("notifications")
        .select("id")
        .eq("event_type", "finance.submitted")
        .like("link", `%${rec.id}`);
      check("Management notified of the financial submission", fn?.length === 1);
    }
  }

  // -------------------------------------------------------------- attendance
  console.log("\nAttendance (scenario 7)");
  {
    const { data: existing } = await service
      .from("attendance")
      .select("id")
      .eq("employee_id", ajay.id)
      .eq("work_date", (await service.rpc("org_today")).data);
    if (existing?.length) {
      console.log("  • Skipped: Ajay already has attendance recorded today (real data is never touched).");
    } else {
      const { error: earlyLunchIn } = await ajay.client.rpc("record_attendance", { p_event: "lunch_in" });
      check("Lunch In before Lunch Out is rejected", Boolean(earlyLunchIn));
      const { error: earlyOut } = await ajay.client.rpc("record_attendance", { p_event: "check_out" });
      check("Check-out before Check-in is rejected", Boolean(earlyOut));

      const before = Date.now();
      const { data: ev, error } = await ajay.client.rpc("record_attendance", { p_event: "check_in" });
      check("Check-in recorded", !error, error?.message);
      if (ev) {
        created.attendance.push(ev.attendance_id);
        const ts = new Date(ev.occurred_at).getTime();
        check("Server timestamp saved (within 60s of now)", Math.abs(ts - before) < 60000, ev.occurred_at);
      }
      const { error: dup } = await ajay.client.rpc("record_attendance", { p_event: "check_in" });
      check("Duplicate check-in is rejected", Boolean(dup));

      const { error: forge } = await ajay.client.from("attendance_events").insert({
        attendance_id: ev?.attendance_id, employee_id: ajay.id, event_type: "lunch_out",
        occurred_at: "2020-01-01T09:00:00Z",
      });
      check("Ajay cannot insert attendance events with a forged time", Boolean(forge));

      const { data: modified } = await ajay.client
        .from("attendance")
        .update({ check_in_at: "2020-01-01T09:00:00Z" })
        .eq("id", ev?.attendance_id)
        .select("id");
      check("Ajay cannot modify attendance records directly", (modified?.length ?? 0) === 0);

      const { data: bSees } = await bibin.client.from("attendance").select("id").eq("employee_id", ajay.id);
      check("Bibin cannot see Ajay's attendance", bSees?.length === 0);

      const { data: an } = await admin.client
        .from("notifications")
        .select("body")
        .eq("event_type", "attendance.check_in")
        .order("created_at", { ascending: false })
        .limit(1);
      check("Management notified of the check-in with time", Boolean(an?.[0]?.body?.includes("Time:")));
    }
  }

  // --------------------------------------------------------------------- b2b
  console.log("\nB2B partners");
  {
    const { data: p, error } = await bibin.client
      .from("b2b_partners")
      .insert({ company_name: `${TAG} Partner`, assigned_to: ajay.id })
      .select("id, assigned_to")
      .single();
    check("Bibin adds a B2B partner", !error, error?.message);
    if (p) {
      created.partners.push(p.id);
      check("New partner is assigned to its creator (Bibin)", p.assigned_to === bibin.id);
      const { data: aSees } = await ajay.client.from("b2b_partners").select("id").eq("id", p.id);
      check("Ajay cannot see Bibin's partner", aSees?.length === 0);
      const { data: bn } = await admin.client
        .from("notifications")
        .select("id")
        .eq("event_type", "b2b.created")
        .like("link", `%${p.id}`);
      check("Management notified of the new partner", bn?.length === 1);
    }
  }

  // -------------------------------------------------------- settings & audit
  console.log("\nSettings & audit");
  {
    const { data } = await ajay.client.from("audit_logs").select("id").limit(1);
    check("Ajay cannot read audit logs", data?.length === 0);
    const { data: upd } = await ajay.client
      .from("org_settings")
      .update({ timezone: "UTC" })
      .eq("id", true)
      .select("id");
    check("Ajay cannot change organisation settings", (upd?.length ?? 0) === 0);
    const { data: logs } = await admin.client.from("audit_logs").select("id").limit(1);
    check("Management can read audit logs", (logs?.length ?? 0) === 1);
  }

  await Promise.all([admin.client.auth.signOut({ scope: "local" }), ajay.client.auth.signOut({ scope: "local" }), bibin.client.auth.signOut({ scope: "local" })]);
} catch (err) {
  failed++;
  console.error(`\n✖ ${err.message}`);
} finally {
  // ---------------------------------------------------------------- cleanup
  const ids = (a) => (a.length ? a : ["00000000-0000-0000-0000-000000000000"]);
  await service.from("notification_events").delete().in("task_id", ids(created.tasks));
  await service.from("notification_events").delete().in("financial_record_id", ids(created.finance));
  await service.from("notification_events").delete().in("attendance_id", ids(created.attendance));
  await service.from("notification_events").delete().in("b2b_partner_id", ids(created.partners));
  await service.from("tasks").delete().in("id", ids(created.tasks));
  await service.from("financial_records").delete().in("id", ids(created.finance));
  await service.from("attendance").delete().in("id", ids(created.attendance));
  await service.from("b2b_partners").delete().in("id", ids(created.partners));
  console.log("\nTest data cleaned up.");
  console.log(`\nResult: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
