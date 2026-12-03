// =============================================================================
// MG-OCC · Phase 7 financial-records tests (plan §9, §21 Phase 7, §22
// scenario 8, §15.6, §15.17 test 6). Needs the dev server running.
// All "[FIN-TEST …]" records and files are removed at the end.
// =============================================================================
import { baseUrl, getPage, initialAccounts, makeChecker, service, userSession } from "./lib/sessions.mjs";

const { check, state } = makeChecker();
const TAG = `[FIN-TEST ${Date.now()}]`;
const created = { records: [], files: [] };
const sessions = [];

const pdf = () => new Blob(["%PDF-1.4\n% test receipt\n"], { type: "application/pdf" });

try {
  const people = await initialAccounts();
  const admin = await userSession(people.admin);
  const ajay = await userSession(people.ajay);
  const bibin = await userSession(people.bibin);
  sessions.push(admin, ajay, bibin);
  const { data: today } = await service.rpc("org_today");

  const insert = async (s, row) => {
    const res = await s.client
      .from("financial_records")
      .insert({ transaction_date: today, category: "Software", payment_method: "upi", ...row })
      .select("*")
      .single();
    if (res.data) created.records.push(res.data.id);
    return res;
  };

  // --------------------------------------------------------------- submit
  console.log("Submission (scenario 8, §15.17 test 6)");
  const { data: sub, error: e1 } = await insert(ajay, { description: `${TAG} Software Subscription`, amount: 2499, reference_number: "UPI-123", employee_id: bibin.id });
  check("Ajay submits a record", !e1 && sub?.status === "submitted", e1?.message);
  check("Owner forced to Ajay (forged employee_id ignored)", sub?.employee_id === ajay.id);
  const { data: n1 } = await admin.client.from("notifications").select("body").eq("event_type", "finance.submitted").like("link", `%${sub?.id}`);
  check("Management notified: submission", n1?.length === 1);
  check("Notification has amount + action required", Boolean(n1?.[0]?.body.includes("INR 2,499.00") && n1[0].body.includes("Management Review")));

  const { data: draft } = await insert(ajay, { description: `${TAG} Courier draft`, amount: 180, status: "pending", category: "Courier", payment_method: "cash" });
  const { data: nd } = await admin.client.from("notifications").select("event_type, body").like("link", `%${draft?.id}`);
  check("Draft is NOT announced as 'submitted' (migration 9)", nd?.length === 1 && nd[0].event_type === "finance.created" && nd[0].body.includes("Pending"), JSON.stringify(nd?.map((x) => x.event_type)));
  const { error: eSub } = await ajay.client.from("financial_records").update({ status: "submitted" }).eq("id", draft.id);
  const { data: nd2 } = await admin.client.from("notifications").select("event_type").like("link", `%${draft.id}`);
  check("Submitting the draft notifies Management", !eSub && nd2?.some((x) => x.event_type === "finance.submitted_for_approval"));

  const { data: bRec } = await insert(bibin, { description: `${TAG} Bibin travel`, amount: 760, category: "Travel", payment_method: "card" });
  const { data: injection } = await insert(ajay, { description: `=1+1 ${TAG} formula`, amount: 10, category: "Other", payment_method: "cash" });

  // ------------------------------------------------------------ protection
  console.log("\nProtection");
  {
    const { error } = await ajay.client.from("financial_records").update({ status: "approved" }).eq("id", sub.id);
    check("Ajay cannot approve his own record", Boolean(error));
    const { error: e2 } = await ajay.client.from("financial_records").update({ admin_remarks: "self-approved" }).eq("id", sub.id);
    check("Ajay cannot write Management remarks", Boolean(e2));
    const { data: d1 } = await ajay.client.from("financial_records").delete().eq("id", sub.id).select("id");
    const { data: d2 } = await admin.client.from("financial_records").delete().eq("id", sub.id).select("id");
    const { data: still } = await service.from("financial_records").select("id").eq("id", sub.id);
    check("Nobody can delete records (employee or Management)", !d1?.length && !d2?.length && still?.length === 1);
    const { data: bSees } = await bibin.client.from("financial_records").select("id").eq("id", sub.id);
    check("Bibin cannot see Ajay's record", bSees?.length === 0);
  }

  // -------------------------------------------------------------- receipts
  console.log("\nReceipts");
  {
    const path = `${sub.id}/${crypto.randomUUID()}-receipt.pdf`;
    const { error: up } = await ajay.client.storage.from("financial-receipts").upload(path, pdf(), { contentType: "application/pdf" });
    check("Ajay uploads a PDF receipt", !up, up?.message);
    if (!up) created.files.push(path);
    const { error: reg } = await ajay.client
      .from("financial_attachments")
      .insert({ record_id: sub.id, storage_path: path, file_name: "receipt.pdf", mime_type: "application/pdf", size_bytes: 30 });
    check("Receipt recorded on the record", !reg, reg?.message);
    const { data: rn } = await admin.client.from("notifications").select("id").eq("event_type", "finance.receipt_uploaded").like("link", `%${sub.id}`);
    check("Management notified: receipt uploaded", rn?.length === 1);
    const txt = `${sub.id}/${crypto.randomUUID()}-notes.txt`;
    const { error: bad } = await ajay.client.storage.from("financial-receipts").upload(txt, new Blob(["x"], { type: "text/plain" }), { contentType: "text/plain" });
    if (!bad) created.files.push(txt);
    check("Non-receipt file type rejected", Boolean(bad));
    const { data: bUrl } = await bibin.client.storage.from("financial-receipts").createSignedUrl(path, 60);
    check("Bibin cannot download Ajay's receipt", !bUrl?.signedUrl);
    const { data: mUrl } = await admin.client.storage.from("financial-receipts").createSignedUrl(path, 60);
    check("Management can download the receipt", Boolean(mUrl?.signedUrl));
  }

  // ---------------------------------------------------------------- review
  console.log("\nReview cycle: reject → resubmit → approve");
  {
    const { error: rj } = await admin.client.from("financial_records").update({ status: "rejected", admin_remarks: "Receipt unclear" }).eq("id", sub.id);
    check("Management rejects with remarks", !rj, rj?.message);
    const { data: en } = await ajay.client.from("notifications").select("body").eq("event_type", "finance.reviewed").like("link", `%${sub.id}`);
    check("Ajay notified of the rejection with remarks", Boolean(en?.[0]?.body.includes("Receipt unclear")));
    const { data: rs, error: rsErr } = await ajay.client
      .from("financial_records")
      .update({ status: "submitted", reference_number: "UPI-123-B" })
      .eq("id", sub.id)
      .select("status");
    check("Ajay edits and resubmits the rejected record", !rsErr && rs?.[0]?.status === "submitted", rsErr?.message);
    const { data: ap, error: apErr } = await admin.client
      .from("financial_records")
      .update({ status: "approved", admin_remarks: "OK" })
      .eq("id", sub.id)
      .select("reviewed_by, reviewed_at")
      .single();
    check("Management approves (reviewer + time recorded)", !apErr && ap?.reviewed_by === admin.id && Boolean(ap?.reviewed_at), apErr?.message);
    const { data: ed } = await ajay.client.from("financial_records").update({ amount: 1 }).eq("id", sub.id).select("id");
    const { data: amt } = await service.from("financial_records").select("amount").eq("id", sub.id).single();
    check("Approved record can no longer be edited by Ajay", !ed?.length && Number(amt.amount) === 2499);
    const { data: audit } = await admin.client.from("audit_logs").select("action").eq("table_name", "financial_records").eq("record_id", sub.id);
    check("Audit trail records every change", (audit?.length ?? 0) >= 4, String(audit?.length));
  }

  // ----------------------------------------------------------------- pages
  console.log("\nPages");
  {
    const r = await getPage(`/finance?q=${encodeURIComponent(TAG)}`, admin.cookie());
    check("Management list renders with Ajay's and Bibin's records", r.status === 200 && r.html.includes(`${TAG} Software`) && r.html.includes(`${TAG} Bibin travel`));
    check("Status tabs show amounts", r.html.includes("₹2,499.00") || r.html.includes("₹ 2,499.00"));
    const ap = await getPage(`/finance?status=approved&q=${encodeURIComponent(TAG)}`, admin.cookie());
    check("Filter Approved", ap.html.includes(`${TAG} Software`) && !ap.html.includes(`${TAG} Bibin travel`));
    const emp = await getPage(`/finance?employee=${bibin.id}&q=${encodeURIComponent(TAG)}`, admin.cookie());
    check("Filter by employee", emp.html.includes(`${TAG} Bibin travel`) && !emp.html.includes(`${TAG} Software`));
    const cat = await getPage(`/finance?category=Travel&q=${encodeURIComponent(TAG)}`, admin.cookie());
    check("Filter by category", cat.html.includes(`${TAG} Bibin travel`) && !cat.html.includes(`${TAG} Software`));
    const old = await getPage(`/finance?from=2020-01-01&to=2020-01-31&q=${encodeURIComponent(TAG)}`, admin.cookie());
    check("Filter by date range", old.status === 200 && !old.html.includes(`${TAG} Software`));
    const d = await getPage(`/finance/${sub.id}`, admin.cookie());
    check("Record page: receipts, review, audit trail", d.html.includes("receipt.pdf") && d.html.includes("Management review") && d.html.includes("Audit trail"));
    const mine = await getPage("/finance", ajay.cookie());
    check("Ajay's list shows his records only", mine.html.includes(`${TAG} Software`) && !mine.html.includes(`${TAG} Bibin travel`) && !mine.html.includes("All employees"));
    const bd = await getPage(`/finance/${sub.id}`, bibin.cookie());
    check("Bibin opening Ajay's record gets 'not found'", bd.status === 404, String(bd.status));
    const be = await getPage(`/finance/${sub.id}/edit`, ajay.cookie());
    check("Edit page of an approved record redirects", be.status === 307 || be.status === 303, String(be.status));
  }

  // ------------------------------------------------------------------- CSV
  console.log("\nCSV download");
  {
    const res = await fetch(`${baseUrl}/finance/export?q=${encodeURIComponent(TAG)}`, { headers: { cookie: admin.cookie() } });
    // Read raw bytes: res.text() would silently strip the BOM.
    const bytes = new Uint8Array(await res.arrayBuffer());
    const csv = new TextDecoder().decode(bytes);
    check("Returns a CSV file", res.status === 200 && (res.headers.get("content-type") ?? "").includes("text/csv"));
    check("Has a download filename", (res.headers.get("content-disposition") ?? "").includes("mg-occ-financial-records-"));
    check("Starts with a UTF-8 BOM (Excel)", bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf);
    check("Header row includes plan §9 fields", ["Employee Name", "Transaction Date", "Description", "Category", "Amount", "Payment Method", "Reference Number", "Status"].every((h) => csv.includes(h)));
    check("Contains all 4 test records", (csv.match(new RegExp(TAG.replace(/[[\]]/g, "\\$&"), "g")) ?? []).length === 4);
    check("Formula cells are neutralised (CSV injection)", csv.includes(`'=1+1 ${TAG}`));
    const mineRes = await fetch(`${baseUrl}/finance/export?q=${encodeURIComponent(TAG)}`, { headers: { cookie: ajay.cookie() } });
    const mineCsv = await mineRes.text();
    check("Ajay's export contains only his records", mineCsv.includes(`${TAG} Software`) && !mineCsv.includes(`${TAG} Bibin travel`));
    const anon = await fetch(`${baseUrl}/finance/export`, { redirect: "manual" });
    check("Signed-out export is refused", anon.status === 307 || anon.status === 401, String(anon.status));
  }
  void bRec;
  void injection;
} catch (e) {
  state.failed++;
  console.error(`\n✖ ${e.message}`);
} finally {
  if (created.files.length) await service.storage.from("financial-receipts").remove(created.files);
  if (created.records.length) {
    await service.from("notification_events").delete().in("financial_record_id", created.records);
    await service.from("financial_records").delete().in("id", created.records);
  }
  await Promise.all(sessions.map((s) => s.client.auth.signOut({ scope: "local" })));
  console.log(`\nTest records removed, sessions signed out.\nResult: ${state.passed} passed, ${state.failed} failed`);
  process.exit(state.failed ? 1 : 0);
}
