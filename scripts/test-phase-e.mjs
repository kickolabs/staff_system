// =============================================================================
// MG-OCC · Enhancement Phase E tests: bills & recurring payments (plan
// "Additional features" §5, §9 BILL MANAGEMENT TESTS). Needs the dev server.
// All "[BILL-TEST …]" bills (with history, invoices, notifications) are deleted.
// =============================================================================
import { chromium } from "playwright";
import { baseUrl, getPage, initialAccounts, makeChecker, service, userSession } from "./lib/sessions.mjs";

const { check, state } = makeChecker();
const TAG = `[BILL-TEST ${Date.now()}]`;
const sessions = [];
const files = [];
const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

try {
  const people = await initialAccounts();
  const admin = await userSession(people.admin);
  const ajay = await userSession(people.ajay);
  const bibin = await userSession(people.bibin);
  sessions.push(admin, ajay, bibin);
  const { data: today } = await service.rpc("org_today");

  const mkBill = async (row) => {
    const { data, error } = await admin.client
      .from("bill_records")
      .insert({ anchor_due_date: row.due_date, created_by: admin.id, category: "wifi", frequency: "monthly", amount: 999, ...row, bill_name: `${TAG} ${row.bill_name}` })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return data;
  };
  const billNotes = async (s, id, type) => (await s.client.from("notifications").select("title, body").eq("event_type", type).like("link", `%${id}`)).data ?? [];
  const bill = async (id) => (await service.from("bill_records").select("*").eq("id", id).single()).data;

  console.log("Bill creation & access");
  const wifi = await mkBill({ bill_name: "Airtel Wi-Fi", provider_name: "Airtel", account_number: "ACC-1234", due_date: addDays(today, 2), assigned_to: ajay.id, reminder_days_before: 3 });
  check("Airtel Wi-Fi bill created (₹999, monthly)", Number(wifi.amount) === 999 && wifi.frequency === "monthly" && wifi.cycle_status === "unpaid");
  {
    const { error } = await ajay.client.from("bill_records").insert({ bill_name: `${TAG} hack`, amount: 1, due_date: today, anchor_due_date: today, created_by: ajay.id });
    check("Employees cannot create bills", Boolean(error));
    const { data: upd } = await ajay.client.from("bill_records").update({ amount: 1 }).eq("id", wifi.id).select("id");
    check("Employees cannot edit bills", !upd?.length);
    const { data: aSees } = await ajay.client.from("bill_records").select("id").eq("id", wifi.id);
    const { data: bSees } = await bibin.client.from("bill_records").select("id").eq("id", wifi.id);
    check("Assigned employee (Ajay) can see it; Bibin cannot", aSees?.length === 1 && bSees?.length === 0);
    const { error: direct } = await ajay.client.from("bill_payment_history").insert({ bill_id: wifi.id, cycle_index: 0, cycle_due_date: today, amount_paid: 1, paid_on: today, status: "paid" });
    check("Payments cannot be written directly (only via the payment function)", Boolean(direct));
  }

  console.log("\nPayment reminders");
  const dueToday = await mkBill({ bill_name: "Airtel Mobile", category: "airtel_mobile", due_date: today, amount: 499 });
  const overdue = await mkBill({ bill_name: "Domain renewal", category: "domain_renewal", frequency: "yearly", due_date: addDays(today, -3), amount: 1200 });
  const later = await mkBill({ bill_name: "Hosting", category: "hosting", due_date: addDays(today, 20), amount: 3000 });
  await service.rpc("check_bill_reminders");
  await service.rpc("check_bill_reminders");
  check("Upcoming bill (due in 2 days) → Management + Ajay notified once", (await billNotes(admin, wifi.id, "bill.upcoming")).length === 1 && (await billNotes(ajay, wifi.id, "bill.upcoming")).length === 1);
  check("Bill due today → 'BILL DUE TODAY'", (await billNotes(admin, dueToday.id, "bill.due"))[0]?.title === "MG-OCC – BILL DUE TODAY");
  const od = await billNotes(admin, overdue.id, "bill.overdue");
  check("Overdue bill → 'Overdue by 3 day(s)' (once per day)", od.length === 1 && od[0].body.includes("Overdue by 3 day(s)"));
  check("Bill due in 20 days → no reminder yet", (await billNotes(admin, later.id, "bill.upcoming")).length === 0);
  check("Bibin is not notified about bills", (await billNotes(bibin, wifi.id, "bill.upcoming")).length === 0);

  console.log("\nMark as Paid → next payment generated");
  {
    const jan = await mkBill({ bill_name: "Software subscription", category: "software_subscription", due_date: "2031-01-31", billing_date: "2031-01-25", amount: 2499 });
    const { error } = await admin.client.rpc("record_bill_payment", { p_bill: jan.id, p_amount: 2499, p_paid_on: today, p_method: "upi", p_reference: "UPI-9", p_remarks: "" });
    check("Management marks it Paid", !error, error?.message);
    let b = await bill(jan.id);
    check("Next cycle: due 28-Feb-2031 (from 31 Jan), status back to Upcoming", b.due_date === "2031-02-28" && b.cycle_index === 1 && b.cycle_status === "unpaid");
    check("Billing date moves with it (6 days before due)", b.billing_date === "2031-02-22");
    await admin.client.rpc("record_bill_payment", { p_bill: jan.id, p_amount: 2499, p_paid_on: today, p_method: "upi", p_reference: "", p_remarks: "" });
    b = await bill(jan.id);
    check("Following cycle keeps the 31st: due 31-Mar-2031", b.due_date === "2031-03-31");
    const { data: hist } = await admin.client.from("bill_payment_history").select("status, cycle_due_date").eq("bill_id", jan.id).order("created_at");
    check("Payment history stores both payments", hist?.length === 2 && hist.every((h) => h.status === "paid") && hist[0].cycle_due_date === "2031-01-31");
    const { error: future } = await admin.client.rpc("record_bill_payment", { p_bill: jan.id, p_amount: 1, p_paid_on: addDays(today, 5), p_method: null, p_reference: "", p_remarks: "" });
    check("Payment date in the future is rejected", Boolean(future));

    const once = await mkBill({ bill_name: "Office chairs", category: "office_expense", frequency: "once", due_date: addDays(today, 5), amount: 8000 });
    await admin.client.rpc("record_bill_payment", { p_bill: once.id, p_amount: 8000, p_paid_on: today, p_method: "bank_transfer", p_reference: "", p_remarks: "" });
    const o = await bill(once.id);
    check("One-time bill paid → closed (Paid)", o.cycle_status === "paid" && o.is_active === false);
  }

  console.log("\nEmployee payment → Pending Verification");
  {
    const { data: pid, error } = await ajay.client.rpc("record_bill_payment", { p_bill: wifi.id, p_amount: 999, p_paid_on: today, p_method: "upi", p_reference: "UPI-777", p_remarks: "Paid via office UPI" });
    check("Assigned employee records a payment", !error, error?.message);
    let b = await bill(wifi.id);
    check("Bill becomes Pending Verification (not Paid yet)", b.cycle_status === "pending_verification" && b.cycle_index === 0);
    check("Management notified: payment to verify", (await billNotes(admin, wifi.id, "bill.pending_verification")).length === 1);
    const { error: twice } = await ajay.client.rpc("record_bill_payment", { p_bill: wifi.id, p_amount: 999, p_paid_on: today, p_method: null, p_reference: "", p_remarks: "" });
    check("Cannot record a second payment while one awaits verification", Boolean(twice));
    const { error: bErr } = await bibin.client.rpc("record_bill_payment", { p_bill: wifi.id, p_amount: 999, p_paid_on: today, p_method: null, p_reference: "", p_remarks: "" });
    check("Bibin cannot record payments on Ajay's bill", Boolean(bErr));
    const { error: selfVerify } = await ajay.client.rpc("verify_bill_payment", { p_payment: pid, p_approve: true, p_remarks: "" });
    check("Employee cannot verify their own payment", Boolean(selfVerify));
    const { error: noReason } = await admin.client.rpc("verify_bill_payment", { p_payment: pid, p_approve: false, p_remarks: "" });
    check("Rejecting needs a reason", Boolean(noReason));
    await admin.client.rpc("verify_bill_payment", { p_payment: pid, p_approve: false, p_remarks: "Reference not found in bank statement" });
    b = await bill(wifi.id);
    check("Rejected → bill unpaid again; Ajay told why", b.cycle_status === "unpaid" && (await billNotes(ajay, wifi.id, "bill.payment_rejected"))[0]?.body.includes("Reference not found"));
    const { data: pid2 } = await ajay.client.rpc("record_bill_payment", { p_bill: wifi.id, p_amount: 999, p_paid_on: today, p_method: "upi", p_reference: "UPI-778", p_remarks: "" });
    const { error: ok } = await admin.client.rpc("verify_bill_payment", { p_payment: pid2, p_approve: true, p_remarks: "Checked" });
    b = await bill(wifi.id);
    check("Verified → Paid, next month's bill generated", !ok && b.cycle_index === 1 && b.cycle_status === "unpaid" && b.due_date > wifi.due_date);
  }

  console.log("\nInvoices");
  {
    const path = `${wifi.id}/${crypto.randomUUID()}-invoice.pdf`;
    const { error: up } = await ajay.client.storage.from("bill-invoices").upload(path, new Blob(["%PDF-1.4 test"], { type: "application/pdf" }), { contentType: "application/pdf" });
    check("Assigned employee uploads the invoice", !up, up?.message);
    if (!up) files.push(path);
    const { error: reg } = await ajay.client.from("bill_attachments").insert({ bill_id: wifi.id, storage_path: path, file_name: "invoice.pdf", mime_type: "application/pdf", size_bytes: 13 });
    check("Invoice recorded on the bill", !reg, reg?.message);
    const { data: bUrl } = await bibin.client.storage.from("bill-invoices").createSignedUrl(path, 60);
    const { data: mUrl } = await admin.client.storage.from("bill-invoices").createSignedUrl(path, 60);
    check("Invoices are private (Bibin cannot download; Management can)", !bUrl?.signedUrl && Boolean(mUrl?.signedUrl));
  }

  console.log("\nPages");
  {
    const all = await getPage("/finance/bills", admin.cookie());
    check("Bills page lists bills with Upcoming / Due / Overdue", all.status === 200 && all.html.includes(`${TAG} Airtel Mobile`) && all.html.includes(">Due<") && all.html.includes(">Overdue<"));
    const ov = await getPage("/finance/bills?status=overdue", admin.cookie());
    check("Overdue filter", ov.html.includes(`${TAG} Domain renewal`) && !ov.html.includes(`${TAG} Hosting`));
    const paid = await getPage("/finance/bills?status=paid", admin.cookie());
    check("Paid tab shows payment history and the closed one-time bill", paid.html.includes("Payment history") && paid.html.includes(`${TAG} Office chairs`) && paid.html.includes(`${TAG} Software subscription`));
    const det = await getPage(`/finance/bills/${wifi.id}`, admin.cookie());
    check("Bill page: details, invoices and payment history", det.html.includes("ACC-1234") && det.html.includes("invoice.pdf") && /Payment history \((<!-- -->)?2(<!-- -->)?\)/.test(det.html));
    const aj = await getPage("/finance/bills", ajay.cookie());
    check("Ajay sees only his assigned bill", aj.html.includes(`${TAG} Airtel Wi-Fi`) && !aj.html.includes(`${TAG} Hosting`) && !aj.html.includes("Add bill"));
    const bb = await getPage(`/finance/bills/${wifi.id}`, bibin.cookie());
    check("Bibin opening the bill gets 'not found'", bb.status === 404);
    const nw = await getPage("/finance/bills/new", ajay.cookie());
    check("Employees cannot open 'Add bill'", nw.status === 307 && (nw.location ?? "").includes("/forbidden"));
    const fin = await getPage("/finance", admin.cookie());
    check("Financial Records keeps expense records and gains a Bills tab", fin.html.includes("Expense records") && fin.html.includes("Bills &amp; recurring payments") && fin.html.includes("Financial records"));
  }

  console.log("\nBrowser: add the Airtel Wi-Fi bill and mark it paid");
  {
    const browser = await chromium.launch();
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.addCookies(admin.cookie().split("; ").map((c) => { const i = c.indexOf("="); return { name: c.slice(0, i), value: c.slice(i + 1), url: baseUrl }; }));
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/finance/bills/new`, { waitUntil: "networkidle" });
    await page.getByLabel("Bill Name").fill(`${TAG} Airtel Wi-Fi Bill`);
    await page.getByLabel("Category").selectOption("wifi");
    await page.getByLabel("Provider Name").fill("Airtel");
    await page.getByLabel("Bill Amount (INR)").fill("999");
    await page.getByLabel("Due Date").fill("2027-01-10");
    await page.getByLabel("Payment Frequency").selectOption("monthly");
    await page.getByRole("button", { name: "Add bill" }).click();
    await page.waitForURL(/\/finance\/bills\/[0-9a-f-]{36}$/, { timeout: 30000 });
    let html = await page.content();
    check("Shows ₹999, due 10-Jan-2027, status Upcoming", html.includes("₹999.00") && html.includes("10-Jan-2027") && html.includes(">Upcoming<"));
    await page.getByRole("button", { name: "Mark as Paid" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Mark as Paid" }).click();
    await page.getByText("Marked as paid").waitFor({ timeout: 20000 });
    await page.waitForFunction(() => document.body.innerText.includes("10-Feb-2027"), null, { timeout: 15000 });
    html = await page.content();
    check("After Mark as Paid: next due 10-Feb-2027; history shows Paid", html.includes("10-Feb-2027") && /Payment history \((<!-- -->)?1(<!-- -->)?\)/.test(html) && html.includes(">Paid<"));
    await browser.close();
  }
} catch (e) {
  state.failed++;
  console.error(`\n✖ ${e.message}`);
} finally {
  if (files.length) await service.storage.from("bill-invoices").remove(files);
  const { data: bills } = await service.from("bill_records").select("id").like("bill_name", `${TAG}%`);
  const ids = (bills ?? []).map((b) => b.id);
  if (ids.length) {
    await service.from("notification_events").delete().in("link", ids.map((id) => `/finance/bills/${id}`));
    const { data: att } = await service.from("bill_attachments").select("storage_path").in("bill_id", ids);
    if (att?.length) await service.storage.from("bill-invoices").remove(att.map((a) => a.storage_path));
    await service.from("bill_records").delete().in("id", ids);
  }
  await Promise.all(sessions.map((s) => s.client.auth.signOut({ scope: "local" })));
  console.log(`\nTest data removed.\nResult: ${state.passed} passed, ${state.failed} failed`);
  process.exit(state.failed ? 1 : 0);
}
