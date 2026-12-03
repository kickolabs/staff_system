// =============================================================================
// MG-OCC · Phase 5 task-module tests (plan §21 Phase 5, §22 scenarios 4–6)
// Needs the dev server running. Uses real sessions for Management, Ajay and
// Bibin; all "[TASK-TEST]" rows and files are removed at the end.
// =============================================================================
import { getPage, initialAccounts, makeChecker, service, userSession } from "./lib/sessions.mjs";

const { check, state } = makeChecker();
const stamp = Date.now();
const TAG = `[TASK-TEST ${stamp}]`;
// The FIRST message is short; the SECOND (current) one is long, so the list
// popup – which shows the current message – proves nothing is truncated.
const FIRST_MESSAGE = `First customer message ${stamp}`;
const LONG_MESSAGE = `Customer requests full document verification ${stamp} ` + "and detailed follow up on visa status ".repeat(80) + "END-OF-MESSAGE";
const CUSTOMER = `Syed Talha ${stamp}`;

const created = { tasks: [], files: [] };
const sessions = [];

try {
  const people = await initialAccounts();
  const admin = await userSession(people.admin);
  const ajay = await userSession(people.ajay);
  const bibin = await userSession(people.bibin);
  sessions.push(admin, ajay, bibin);

  // ------------------------------------------------------------- creation
  console.log("Task creation & customer fields");
  const { data: aTask, error: e1 } = await ajay.client
    .from("tasks")
    .insert({
      title: `${TAG} Candidate Document Verification`,
      description: "Verify passport and academic transcripts",
      customer_name: CUSTOMER,
      customer_contact: "+91 98765 43210",
      assigned_to: ajay.id,
      created_by: ajay.id,
      priority: "urgent",
      status: "bidding",
      due_date: "2026-12-31",
      customer_message: FIRST_MESSAGE,
      internal_notes: "Internal: check with university",
    })
    .select("*")
    .single();
  check("Ajay creates a task with all fields (status Bidding)", !e1 && aTask?.status === "bidding", e1?.message);
  if (aTask) created.tasks.push(aTask.id);
  check("Customer message timestamp recorded", Boolean(aTask?.customer_message_at));

  const { data: bTask, error: e2 } = await admin.client
    .from("tasks")
    .insert({ title: `${TAG} Assigned by Management`, assigned_to: bibin.id, created_by: admin.id, priority: "low", customer_name: "Other Customer" })
    .select("id")
    .single();
  check("Management creates a task assigned to Bibin", !e2, e2?.message);
  if (bTask) created.tasks.push(bTask.id);

  // ---------------------------------------------------------- status updates
  console.log("\nStatus updates & customer messages");
  const { error: e3 } = await ajay.client.from("tasks").update({ status: "in_progress" }).eq("id", aTask.id);
  check("Ajay changes Bidding → In Progress", !e3, e3?.message);
  const { error: e4 } = await ajay.client.from("tasks").update({ customer_message: LONG_MESSAGE }).eq("id", aTask.id);
  check("Ajay adds a second (long) customer message", !e4, e4?.message);
  const { data: msgs } = await admin.client.from("task_messages").select("body").eq("task_id", aTask.id);
  check("Message history keeps both messages", msgs?.length === 2, String(msgs?.length));
  check("Long message stored complete (not truncated)", msgs?.some((m) => m.body === LONG_MESSAGE));
  const { error: e5 } = await ajay.client.from("tasks").update({ submitted_for_review_at: new Date().toISOString() }).eq("id", aTask.id);
  check("Ajay submits the task for review", !e5, e5?.message);
  const { error: e6 } = await bibin.client.from("tasks").update({ status: "completed" }).eq("id", bTask.id);
  check("Bibin completes the task Management assigned", !e6, e6?.message);
  const { data: bDone } = await service.from("tasks").select("completed_at").eq("id", bTask.id).single();
  check("Completion time recorded", Boolean(bDone?.completed_at));

  // ------------------------------------------------------------ activity log
  console.log("\nActivity history");
  const { data: log } = await admin.client.from("task_activity_logs").select("action, from_status, to_status").eq("task_id", aTask.id);
  const actions = (log ?? []).map((l) => l.action);
  for (const a of ["created", "customer_message_added", "internal_notes_added", "status_changed", "submitted_for_review"]) {
    check(`Logged: ${a}`, actions.includes(a), actions.join(","));
  }
  check(
    "Status change records Bidding → In Progress",
    (log ?? []).some((l) => l.action === "status_changed" && l.from_status === "bidding" && l.to_status === "in_progress"),
  );

  // ---------------------------------------------------------- notifications
  console.log("\nNotifications");
  const { data: adminN } = await admin.client.from("notifications").select("event_type").like("link", `%${aTask.id}`);
  const types = (adminN ?? []).map((n) => n.event_type);
  for (const t of ["task.created", "task.status_changed", "task.customer_message_added", "task.submitted_for_review"]) {
    check(`Management notified: ${t}`, types.includes(t), types.join(","));
  }
  const { data: compN } = await admin.client.from("notifications").select("body").eq("event_type", "task.completed").like("link", `%${bTask.id}`);
  check("Management notified when Bibin completes a task", compN?.length === 1 && compN[0].body.includes("Task Completed"));

  // ------------------------------------------------------------ attachments
  console.log("\nAttachments");
  const path = `${aTask.id}/${crypto.randomUUID()}-receipt.txt`;
  const { error: upErr } = await ajay.client.storage
    .from("task-attachments")
    .upload(path, new Blob(["test attachment"], { type: "text/plain" }), { contentType: "text/plain" });
  check("Ajay uploads a file to his task", !upErr, upErr?.message);
  if (!upErr) created.files.push(path);
  const { error: attErr } = await ajay.client
    .from("task_attachments")
    .insert({ task_id: aTask.id, storage_path: path, file_name: "receipt.txt", mime_type: "text/plain", size_bytes: 15 });
  check("Attachment recorded on the task", !attErr, attErr?.message);
  const badPath = `${aTask.id}/${crypto.randomUUID()}-intruder.txt`;
  const { error: bUp } = await bibin.client.storage
    .from("task-attachments")
    .upload(badPath, new Blob(["x"], { type: "text/plain" }), { contentType: "text/plain" });
  if (!bUp) created.files.push(badPath);
  check("Bibin cannot upload to Ajay's task", Boolean(bUp));
  const { data: bSigned } = await bibin.client.storage.from("task-attachments").createSignedUrl(path, 60);
  check("Bibin cannot download Ajay's attachment", !bSigned?.signedUrl);
  const { data: mSigned } = await admin.client.storage.from("task-attachments").createSignedUrl(path, 60);
  check("Management can download Ajay's attachment", Boolean(mSigned?.signedUrl));
  const { error: exeErr } = await ajay.client.storage
    .from("task-attachments")
    .upload(`${aTask.id}/${crypto.randomUUID()}-x.exe`, new Blob(["MZ"], { type: "application/x-msdownload" }), {
      contentType: "application/x-msdownload",
    });
  check("Disallowed file type is rejected by Storage", Boolean(exeErr));

  // ------------------------------------------------------------- rendering
  console.log("\nTask list (Management)");
  {
    const r = await getPage("/tasks", admin.cookie());
    check("Renders (200)", r.status === 200, String(r.status));
    check("Shows Ajay's and Bibin's tasks", r.html.includes(`${TAG} Candidate`) && r.html.includes(`${TAG} Assigned by`));
    check("Has 'View Customer Message' button", r.html.includes("View Customer Message"));
    check(
      "Complete current customer message delivered to the popup",
      r.html.includes(`full document verification ${stamp}`) && r.html.includes("END-OF-MESSAGE"),
    );
    for (const label of ["All", "Pending", "In Progress", "Bidding", "Completed", "Blocked"]) {
      check(`Status tab: ${label}`, r.html.includes(`>${label}<`));
    }
  }
  {
    const r = await getPage("/tasks?status=completed", admin.cookie());
    check("Filter Completed: shows Bibin's completed task only", r.html.includes(`${TAG} Assigned by`) && !r.html.includes(`${TAG} Candidate`));
    check("Completed tab is selected", /aria-current="page"[^>]*>[\s\S]{0,200}Completed/.test(r.html));
  }
  {
    const r = await getPage("/tasks?status=in_progress", admin.cookie());
    check("Filter In Progress: shows Ajay's task only", r.html.includes(`${TAG} Candidate`) && !r.html.includes(`${TAG} Assigned by`));
  }
  {
    const r = await getPage(`/tasks?employee=${bibin.id}`, admin.cookie());
    check("Filter by employee (Bibin)", r.html.includes(`${TAG} Assigned by`) && !r.html.includes(`${TAG} Candidate`));
  }
  {
    const r = await getPage(`/tasks?customer=${encodeURIComponent(CUSTOMER)}`, admin.cookie());
    check("Filter by customer", r.html.includes(`${TAG} Candidate`) && !r.html.includes(`${TAG} Assigned by`));
  }
  {
    const r = await getPage("/tasks?priority=urgent", admin.cookie());
    check("Filter by priority (Urgent)", r.html.includes(`${TAG} Candidate`) && !r.html.includes(`${TAG} Assigned by`));
  }
  {
    const r = await getPage(`/tasks?q=${encodeURIComponent("passport and academic")}`, admin.cookie());
    check("Search matches description", r.html.includes(`${TAG} Candidate`) && !r.html.includes(`${TAG} Assigned by`));
  }
  {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
    const r = await getPage(`/tasks?from=${today}&to=${today}`, admin.cookie());
    const r2 = await getPage(`/tasks?from=2020-01-01&to=2020-01-31`, admin.cookie());
    check("Date filter (today) includes new tasks", r.html.includes(`${TAG} Candidate`));
    check("Date filter (2020) excludes new tasks", r2.status === 200 && !r2.html.includes(`${TAG} Candidate`));
  }
  {
    const r = await getPage(`/tasks?q=${encodeURIComponent("a,b(c)%_*")}`, admin.cookie());
    check("Search with special characters does not error", r.status === 200 && !r.html.includes("Something went wrong"));
  }

  console.log("\nTask details");
  {
    const r = await getPage(`/tasks/${aTask.id}`, admin.cookie());
    check("Management opens Ajay's task (200)", r.status === 200, String(r.status));
    check("Shows the complete long message", r.html.includes("END-OF-MESSAGE"));
    check("Shows message history (latest + earlier)", r.html.includes(FIRST_MESSAGE) && r.html.includes("Latest"));
    check("Shows customer contact", r.html.includes("+91 98765 43210"));
    check("Shows internal notes", r.html.includes("Internal: check with university"));
    check("Shows attachment", r.html.includes("receipt.txt"));
    // React separates text nodes with <!-- --> in server HTML.
    check("Shows activity history", r.html.includes("Activity history") && /Bidding(<!-- -->)?\s*→\s*(<!-- -->)?In Progress/.test(r.html));
    check("Management sees Delete", r.html.includes(">Delete<") || r.html.includes("Delete</button>"));
  }

  console.log("\nEmployee isolation (scenario 4)");
  {
    const r = await getPage("/tasks", ajay.cookie());
    check("Ajay's list shows his task", r.html.includes(`${TAG} Candidate`));
    check("Ajay's list hides Bibin's task", !r.html.includes(`${TAG} Assigned by`));
    check("Ajay has no employee filter", !r.html.includes("All employees"));
    const d = await getPage(`/tasks/${bTask.id}`, ajay.cookie());
    check("Ajay opening Bibin's task gets 'not found'", d.status === 404 && !d.html.includes(`${TAG} Assigned by`), String(d.status));
    const e = await getPage(`/tasks/${aTask.id}/edit`, ajay.cookie());
    check("Ajay can open his task's edit form", e.status === 200, String(e.status));
    const n = await getPage("/tasks/new", ajay.cookie());
    check("Ajay's new-task form assigns to himself only", n.status === 200 && !n.html.includes("Select employee"));
  }
  {
    const r = await getPage("/tasks", bibin.cookie());
    check("Bibin's list shows the task Management assigned (scenario 6)", r.html.includes(`${TAG} Assigned by`));
    check("Bibin's list hides Ajay's task", !r.html.includes(`${TAG} Candidate`));
    const d = await getPage(`/tasks/${aTask.id}`, bibin.cookie());
    check("Bibin opening Ajay's task gets 'not found'", d.status === 404 && !d.html.includes("END-OF-MESSAGE"), String(d.status));
    const e = await getPage(`/tasks/${aTask.id}/edit`, bibin.cookie());
    check("Bibin cannot open Ajay's edit form", e.status === 404, String(e.status));
  }
  {
    const n = await getPage("/tasks/new", admin.cookie());
    check("Management's new-task form offers employee selection", n.status === 200 && n.html.includes("Select employee"));
  }
} catch (e) {
  state.failed++;
  console.error(`\n✖ ${e.message}`);
} finally {
  if (created.files.length) await service.storage.from("task-attachments").remove(created.files);
  if (created.tasks.length) {
    await service.from("notification_events").delete().in("task_id", created.tasks);
    await service.from("tasks").delete().in("id", created.tasks);
  }
  await Promise.all(sessions.map((s) => s.client.auth.signOut({ scope: "local" })));
  console.log(`\nTest data removed, sessions signed out.\nResult: ${state.passed} passed, ${state.failed} failed`);
  process.exit(state.failed ? 1 : 0);
}
