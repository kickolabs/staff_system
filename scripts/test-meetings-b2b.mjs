// =============================================================================
// MG-OCC · Phase 8 tests: Meetings (plan §10, §15.7) and B2B partners
// (plan §11, §15.8, §15.17 test 7). Needs the dev server running.
// All "[P8-TEST …]" rows and files are removed at the end.
// =============================================================================
import { getPage, initialAccounts, makeChecker, service, userSession } from "./lib/sessions.mjs";

const { check, state } = makeChecker();
const TAG = `[P8-TEST ${Date.now()}]`;
const created = { meetings: [], partners: [], files: [] };
const sessions = [];
const pdf = () => new Blob(["%PDF-1.4\n% test\n"], { type: "application/pdf" });

function addDays(date, n) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

try {
  const people = await initialAccounts();
  const admin = await userSession(people.admin);
  const ajay = await userSession(people.ajay);
  const bibin = await userSession(people.bibin);
  sessions.push(admin, ajay, bibin);
  const { data: today } = await service.rpc("org_today");
  const notif = async (s, type, id) =>
    (await s.client.from("notifications").select("event_type, body").eq("event_type", type).like("link", `%${id}`)).data ?? [];

  // ============================================================ MEETINGS
  console.log("Meetings: creation & invitations");
  const { data: m1, error: mErr } = await admin.client
    .from("meetings")
    .insert({
      title: `${TAG} Partner strategy review`,
      description: "Quarterly review",
      meeting_date: addDays(today, 2),
      start_time: "11:00",
      end_time: "12:00",
      location: "Head office",
      meeting_link: "https://meet.example.com/abc",
      created_by: admin.id,
    })
    .select("id")
    .single();
  check("Management creates a meeting", !mErr, mErr?.message);
  if (m1) created.meetings.push(m1.id);
  const { error: pErr } = await admin.client.from("meeting_participants").insert([
    { meeting_id: m1.id, profile_id: admin.id },
    { meeting_id: m1.id, profile_id: ajay.id },
  ]);
  check("Management adds Ajay as participant", !pErr, pErr?.message);
  check("Ajay is notified of the invitation", (await notif(ajay, "meeting.invited", m1.id)).length === 1);
  const { data: bSees } = await bibin.client.from("meetings").select("id").eq("id", m1.id);
  check("Bibin (not invited) cannot see the meeting", bSees?.length === 0);

  const { error: badTime } = await admin.client
    .from("meetings")
    .insert({ title: `${TAG} bad`, meeting_date: today, start_time: "15:00", end_time: "14:00", created_by: admin.id });
  check("End time before start time is rejected", Boolean(badTime));

  const { data: m2, error: m2Err } = await ajay.client
    .from("meetings")
    .insert({ title: `${TAG} Ajay client call`, meeting_date: addDays(today, 1), start_time: "15:00", end_time: "15:30", created_by: bibin.id })
    .select("id, created_by")
    .single();
  check("Ajay creates his own meeting (organiser forced to Ajay)", !m2Err && m2?.created_by === ajay.id, m2Err?.message);
  if (m2) created.meetings.push(m2.id);
  await ajay.client.from("meeting_participants").insert([
    { meeting_id: m2.id, profile_id: ajay.id },
    { meeting_id: m2.id, profile_id: bibin.id },
  ]);
  check("Management notified: employee created a meeting", (await notif(admin, "meeting.created", m2.id)).length === 1);
  check("Bibin invited to Ajay's meeting", (await notif(bibin, "meeting.invited", m2.id)).length === 1);

  console.log("\nMeetings: permissions, notes, updates");
  {
    const { data: upd } = await ajay.client.from("meetings").update({ title: "hijack" }).eq("id", m1.id).select("id");
    check("Ajay cannot edit Management's meeting", !upd?.length);
    const { error: addP } = await ajay.client.from("meeting_participants").insert({ meeting_id: m1.id, profile_id: bibin.id });
    check("Ajay cannot add participants to Management's meeting", Boolean(addP));
    const { error: noteErr } = await ajay.client.from("meeting_notes").insert({ meeting_id: m1.id, body: "Agreed next steps", author_id: ajay.id });
    check("Participant Ajay adds meeting notes", !noteErr, noteErr?.message);
    check("Management notified: notes submitted", (await notif(admin, "meeting.notes_submitted", m1.id)).length >= 1);
    const { error: bNote } = await bibin.client.from("meeting_notes").insert({ meeting_id: m1.id, body: "x", author_id: bibin.id });
    check("Non-participant Bibin cannot add notes", Boolean(bNote));

    await admin.client.from("meetings").update({ start_time: "11:30", end_time: "12:30" }).eq("id", m1.id);
    check("Participants notified of meeting updates", (await notif(ajay, "meeting.updated.participant", m1.id)).length >= 1);
    await ajay.client.from("meetings").update({ status: "cancelled" }).eq("id", m2.id);
    check("Management notified: meeting cancelled", (await notif(admin, "meeting.cancelled", m2.id)).length === 1);
    check("Participants notified: meeting cancelled", (await notif(bibin, "meeting.cancelled.participant", m2.id)).length === 1);

    const path = `${m1.id}/${crypto.randomUUID()}-agenda.pdf`;
    const { error: up } = await ajay.client.storage.from("meeting-documents").upload(path, pdf(), { contentType: "application/pdf" });
    check("Participant uploads a meeting document", !up, up?.message);
    if (!up) created.files.push(["meeting-documents", path]);
    await ajay.client.from("meeting_attachments").insert({ meeting_id: m1.id, storage_path: path, file_name: "agenda.pdf", mime_type: "application/pdf", size_bytes: 20 });
    const { data: bUrl } = await bibin.client.storage.from("meeting-documents").createSignedUrl(path, 60);
    check("Non-participant cannot download it", !bUrl?.signedUrl);
  }

  console.log("\nMeetings: pages");
  {
    const up = await getPage("/meetings?view=upcoming", ajay.cookie());
    check("Ajay's upcoming list shows his invitation", up.status === 200 && up.html.includes(`${TAG} Partner strategy`));
    const can = await getPage("/meetings?view=cancelled", ajay.cookie());
    check("Cancelled view shows the cancelled meeting", can.html.includes(`${TAG} Ajay client call`) && !can.html.includes(`${TAG} Partner strategy`));
    const d = await getPage(`/meetings/${m1.id}`, ajay.cookie());
    check("Meeting page: participants, notes, documents, join link", d.html.includes("Agreed next steps") && d.html.includes("agenda.pdf") && d.html.includes("Join meeting") && d.html.includes("Organiser"));
    check("Ajay sees no Edit on Management's meeting", !d.html.includes(`/meetings/${m1.id}/edit`));
    const b = await getPage(`/meetings/${m1.id}`, bibin.cookie());
    check("Bibin opening the meeting gets 'not found'", b.status === 404, String(b.status));
    const be = await getPage(`/meetings/${m1.id}/edit`, ajay.cookie());
    check("Ajay cannot open Management's meeting editor", be.status === 307, String(be.status));
    const a = await getPage("/meetings?view=all", admin.cookie());
    check("Management sees all meetings", a.html.includes(`${TAG} Partner strategy`) && a.html.includes(`${TAG} Ajay client call`));
    const dash = await getPage("/overview", ajay.cookie());
    check("Upcoming meeting shown on Ajay's dashboard", dash.html.includes(`${TAG} Partner strategy`));
  }

  // ================================================================= B2B
  console.log("\nB2B: creation & assignment (§15.17 test 7)");
  const { data: p1, error: p1Err } = await admin.client
    .from("b2b_partners")
    .insert({ company_name: `${TAG} University of Example`, country: "United Kingdom", partner_type: "University", assigned_to: ajay.id, created_by: admin.id, email: "intl@example.ac.uk" })
    .select("id")
    .single();
  check("Management adds a partner assigned to Ajay", !p1Err, p1Err?.message);
  if (p1) created.partners.push(p1.id);
  check("Ajay notified of the assignment", (await notif(ajay, "b2b.assigned", p1.id)).length === 1);

  const { data: p2, error: p2Err } = await bibin.client
    .from("b2b_partners")
    .insert({ company_name: `${TAG} Global Agents Pvt Ltd`, country: "India", partner_type: "Education Agent", assigned_to: ajay.id, created_by: ajay.id })
    .select("id, assigned_to, created_by")
    .single();
  check("Bibin adds a partner (assigned to himself, forged fields ignored)", !p2Err && p2?.assigned_to === bibin.id && p2?.created_by === bibin.id, p2Err?.message);
  if (p2) created.partners.push(p2.id);
  check("Management notified: new B2B partner", (await notif(admin, "b2b.created", p2.id)).length === 1);

  console.log("\nB2B: follow-ups & restrictions");
  {
    const past = addDays(today, -3);
    const { error } = await ajay.client
      .from("b2b_partners")
      .update({ follow_up_date: past, business_status: "mou_pending", mou_status: "sent", notes: "— Called the international office" })
      .eq("id", p1.id);
    check("Ajay records a follow-up (date, statuses, note)", !error, error?.message);
    const { data: log } = await admin.client.from("b2b_activity_logs").select("action").eq("partner_id", p1.id);
    const actions = (log ?? []).map((l) => l.action);
    for (const a of ["created", "mou_status_changed", "business_status_changed", "follow_up_recorded", "notes_added"]) {
      check(`History logged: ${a}`, actions.includes(a), actions.join(","));
    }
    for (const t of ["b2b.mou_status_changed", "b2b.business_status_changed", "b2b.follow_up_recorded", "b2b.notes_added"]) {
      check(`Management notified: ${t}`, (await notif(admin, t, p1.id)).length === 1);
    }
    const { error: re } = await ajay.client.from("b2b_partners").update({ assigned_to: bibin.id }).eq("id", p1.id);
    check("Ajay cannot reassign the partner", Boolean(re));
    const { error: rn } = await ajay.client.from("b2b_partners").update({ company_name: "Renamed" }).eq("id", p1.id);
    check("Ajay cannot rename the company", Boolean(rn));
    const { data: del } = await ajay.client.from("b2b_partners").delete().eq("id", p1.id).select("id");
    check("Ajay cannot delete partners", !del?.length);
    const { data: bView } = await bibin.client.from("b2b_partners").select("id").eq("id", p1.id);
    check("Bibin cannot see Ajay's partner", bView?.length === 0);
    const { data: bUpd } = await bibin.client.from("b2b_partners").update({ notes: "x" }).eq("id", p1.id).select("id");
    check("Bibin cannot update Ajay's partner", !bUpd?.length);

    const path = `${p1.id}/${crypto.randomUUID()}-mou.pdf`;
    const { error: up } = await ajay.client.storage.from("b2b-documents").upload(path, pdf(), { contentType: "application/pdf" });
    check("Ajay uploads the MOU document", !up, up?.message);
    if (!up) created.files.push(["b2b-documents", path]);
    await ajay.client.from("b2b_attachments").insert({ partner_id: p1.id, storage_path: path, file_name: "mou.pdf", mime_type: "application/pdf", size_bytes: 20 });
    const { data: bUrl } = await bibin.client.storage.from("b2b-documents").createSignedUrl(path, 60);
    check("Bibin cannot download it", !bUrl?.signedUrl);
  }

  console.log("\nB2B: pages");
  {
    const q = encodeURIComponent(TAG);
    const all = await getPage(`/b2b?q=${q}`, admin.cookie());
    check("Management list shows both partners", all.status === 200 && all.html.includes(`${TAG} University`) && all.html.includes(`${TAG} Global Agents`));
    const mp = await getPage(`/b2b?status=mou_pending&q=${q}`, admin.cookie());
    check("Filter: MOU Pending", mp.html.includes(`${TAG} University`) && !mp.html.includes(`${TAG} Global Agents`));
    const od = await getPage(`/b2b?followup=overdue&q=${q}`, admin.cookie());
    check("Filter: overdue follow-ups (monitoring)", od.html.includes(`${TAG} University`) && od.html.includes("overdue"));
    const emp = await getPage(`/b2b?employee=${bibin.id}&q=${q}`, admin.cookie());
    check("Filter: by employee", emp.html.includes(`${TAG} Global Agents`) && !emp.html.includes(`${TAG} University`));
    const ctry = await getPage(`/b2b?country=Kingdom&q=${q}`, admin.cookie());
    check("Filter: by country", ctry.html.includes(`${TAG} University`) && !ctry.html.includes(`${TAG} Global Agents`));
    const d = await getPage(`/b2b/${p1.id}`, admin.cookie());
    check("Partner page: history, notes, MOU doc", d.html.includes("History of changes") && d.html.includes("Called the international office") && d.html.includes("mou.pdf"));
    const mine = await getPage("/b2b", ajay.cookie());
    check("Ajay's list: own partner only", mine.html.includes(`${TAG} University`) && !mine.html.includes(`${TAG} Global Agents`) && !mine.html.includes("All employees"));
    const bd = await getPage(`/b2b/${p1.id}`, bibin.cookie());
    check("Bibin opening Ajay's partner gets 'not found'", bd.status === 404, String(bd.status));
    const dash = await getPage("/overview", ajay.cookie());
    check("Partner shown in Ajay's dashboard B2B assignments", dash.html.includes(`${TAG} University`));
  }
} catch (e) {
  state.failed++;
  console.error(`\n✖ ${e.message}`);
} finally {
  for (const [bucket, path] of created.files) await service.storage.from(bucket).remove([path]);
  if (created.meetings.length) {
    await service.from("notification_events").delete().in("meeting_id", created.meetings);
    await service.from("meetings").delete().in("id", created.meetings);
  }
  await service.from("meetings").delete().like("title", `${TAG}%`);
  if (created.partners.length) {
    await service.from("notification_events").delete().in("b2b_partner_id", created.partners);
    await service.from("b2b_partners").delete().in("id", created.partners);
  }
  await Promise.all(sessions.map((s) => s.client.auth.signOut({ scope: "local" })));
  console.log(`\nTest data removed, sessions signed out.\nResult: ${state.passed} passed, ${state.failed} failed`);
  process.exit(state.failed ? 1 : 0);
}
