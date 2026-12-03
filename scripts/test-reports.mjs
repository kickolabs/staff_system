// =============================================================================
// MG-OCC · Phase 10 report tests (plan §14, §21 Phase 10, §22 scenario 10).
// Needs the dev server running. Every count the report shows is compared with
// an independent database count for the same range. "[RPT-TEST …]" tasks are
// created for Ajay and Bibin and removed at the end.
// =============================================================================
import { baseUrl, getPage, initialAccounts, makeChecker, service, userSession } from "./lib/sessions.mjs";

const { check, state } = makeChecker();
const TAG = `[RPT-TEST ${Date.now()}]`;
const created = [];
const sessions = [];
const STATUSES = ["pending", "in_progress", "bidding", "completed", "blocked"];
const LONG = `Customer asked about visa timelines ${TAG} ` + "and requested a detailed checklist of documents ".repeat(40) + "END-OF-MESSAGE";

const { data: tzRow } = await service.from("org_settings").select("timezone").single();
const TZ = tzRow.timezone;
const offset = (date) => {
  const n = new Intl.DateTimeFormat("en-US", { timeZone: TZ, timeZoneName: "longOffset" }).formatToParts(new Date(`${date}T12:00:00Z`)).find((p) => p.type === "timeZoneName").value;
  const m = n.match(/GMT([+-]\d{2}):?(\d{2})?/);
  return m ? `${m[1]}:${m[2] ?? "00"}` : "+00:00";
};
const dayStart = (d) => new Date(`${d}T00:00:00${offset(d)}`).toISOString();
const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const today = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
const fmtDay = (d) => { const p = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).formatToParts(new Date(`${d}T12:00:00Z`)); const g = (t) => p.find((x) => x.type === t).value; return `${g("day")}-${g("month")}-${g("year")}`; };

/** Independent DB truth for a range. */
async function truth(from, to, employee) {
  const out = { total: 0 };
  for (const s of STATUSES) {
    let q = service.from("tasks").select("id", { count: "exact", head: true }).eq("status", s).gte("created_at", dayStart(from)).lt("created_at", dayStart(addDays(to, 1)));
    if (employee) q = q.eq("assigned_to", employee);
    out[s] = (await q).count ?? 0;
    out.total += out[s];
  }
  return out;
}
/** Counts as rendered in the report table. */
function rendered(html) {
  const out = {};
  for (const k of ["total", ...STATUSES]) {
    const m = new RegExp(`data-count="${k}"[^>]*>(?:<a[^>]*>)?(\\d+)`).exec(html);
    out[k] = m ? Number(m[1]) : NaN;
  }
  return out;
}
const same = (a, b) => ["total", ...STATUSES].every((k) => a[k] === b[k]);

try {
  const people = await initialAccounts();
  const admin = await userSession(people.admin);
  const ajay = await userSession(people.ajay);
  const bibin = await userSession(people.bibin);
  sessions.push(admin, ajay, bibin);

  const mk = async (who, title, status, extra = {}) => {
    const { data, error } = await service
      .from("tasks")
      .insert({ title: `${TAG} ${title}`, assigned_to: who.id, created_by: who.id, status, customer_name: "Report Customer", ...extra })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    created.push(data.id);
  };
  await mk(ajay, "Ajay pending", "pending", { customer_message: LONG, internal_notes: `Internal ${TAG}` });
  await mk(ajay, "Ajay bidding", "bidding");
  await mk(ajay, "Ajay completed", "completed");
  await mk(bibin, "Bibin in progress", "in_progress");
  await mk(bibin, "Bibin blocked", "blocked");

  console.log("Counts match the database");
  for (const [label, qs, from, to, emp] of [
    ["One Day (all)", "period=day", today, today, null],
    ["One Day (Ajay)", `period=day&employee=${ajay.id}`, today, today, ajay.id],
    ["One Week", "period=week", addDays(today, -6), today, null],
    ["One Month", "period=month", `${today.slice(0, 8)}01`, today, null],
    ["Custom (last 10 days)", `period=custom&from=${addDays(today, -9)}&to=${today}`, addDays(today, -9), today, null],
  ]) {
    const r = await getPage(`/reports?${qs}`, admin.cookie());
    const got = rendered(r.html);
    const want = await truth(from, to, emp);
    check(`${label}: total + 5 status counts correct`, r.status === 200 && same(got, want), `page=${JSON.stringify(got)} db=${JSON.stringify(want)}`);
  }

  console.log("\nPeriods");
  {
    const w = await getPage("/reports?period=week", admin.cookie());
    check("One Week covers the last 7 days", w.html.includes(`${fmtDay(addDays(today, -6))}<!-- --> to <!-- -->${fmtDay(today)}`) || w.html.includes(`${fmtDay(addDays(today, -6))} to ${fmtDay(today)}`));
    const pm = await getPage("/reports?period=prev_month", admin.cookie());
    const firstThis = `${today.slice(0, 8)}01`;
    const lastPrev = addDays(firstThis, -1);
    check("Previous Month = whole previous calendar month", pm.html.includes(fmtDay(`${lastPrev.slice(0, 8)}01`)) && pm.html.includes(fmtDay(lastPrev)));
    check("Previous Month excludes today's tasks", !pm.html.includes(TAG));
    const tm = await getPage("/reports?period=three_months", admin.cookie());
    check("Last Three Months includes today's tasks", tm.html.includes(`${TAG} Ajay pending`));
    const bad = await getPage(`/reports?period=custom&from=${today}&to=${addDays(today, -5)}`, admin.cookie());
    check("Custom range with start after end shows an error", bad.html.includes("start date must be on or before"));
    const badCsv = await fetch(`${baseUrl}/reports/export?period=custom&from=${today}&to=${addDays(today, -5)}`, { headers: { cookie: admin.cookie() } });
    check("…and no CSV is produced for it", badCsv.status === 400);
  }

  console.log("\nDetails");
  {
    const r = await getPage("/reports?period=day", admin.cookie());
    for (const t of ["Ajay pending", "Ajay bidding", "Ajay completed", "Bibin in progress", "Bibin blocked"]) {
      check(`Lists "${t}"`, r.html.includes(`${TAG} ${t}`));
    }
    check("Shows the complete customer message", r.html.includes("END-OF-MESSAGE"));
    check("Shows internal notes", r.html.includes(`Internal ${TAG}`));
    check("Shows assigned employee names", r.html.includes(people.ajay.full_name) && r.html.includes(people.bibin.full_name));
    check("No percentages in the report (count-based)", !/\d+(\.\d+)?\s?%/.test(r.html.split("Task counts")[1]?.split("Task details")[0] ?? ""));
  }

  console.log("\nEmployee reports");
  {
    const r = await getPage(`/reports?period=day&employee=${bibin.id}`, ajay.cookie());
    check("Ajay's report only contains Ajay's tasks (employee=Bibin ignored)", r.html.includes(`${TAG} Ajay pending`) && !r.html.includes(`${TAG} Bibin`));
    check("Ajay's counts match his own tasks", same(rendered(r.html), await truth(today, today, ajay.id)));
    check("Ajay has no employee selector", !r.html.includes("All employees (organisation)"));
    const b = await getPage("/reports?period=day", bibin.cookie());
    check("Bibin's report only contains Bibin's tasks", b.html.includes(`${TAG} Bibin blocked`) && !b.html.includes(`${TAG} Ajay`));
  }

  console.log("\nCSV download (scenario 10)");
  {
    const res = await fetch(`${baseUrl}/reports/export?period=month`, { headers: { cookie: admin.cookie() } });
    const bytes = new Uint8Array(await res.arrayBuffer());
    const csv = new TextDecoder().decode(bytes);
    check("Monthly report downloads as CSV", res.status === 200 && (res.headers.get("content-type") ?? "").includes("text/csv"));
    check("Excel-friendly (UTF-8 BOM)", bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf);
    const want = await truth(`${today.slice(0, 8)}01`, today, null);
    const val = (label) => Number((new RegExp(`^${label},(\\d+)`, "m").exec(csv) ?? [])[1]);
    check("CSV counts match the database", val("Total Tasks") === want.total && val("Pending Tasks") === want.pending && val("Bidding Tasks") === want.bidding && val("Completed Tasks") === want.completed, csv.split("\r\n").slice(5, 11).join(" | "));
    check("CSV has the detailed columns", csv.includes("Task Title,Customer Name,Assigned Employee,Task Status,Priority,Created Date,Due Date,Customer Message,Internal Notes"));
    check("CSV includes the full customer message", csv.includes("END-OF-MESSAGE"));
    const ajayCsv = await (await fetch(`${baseUrl}/reports/export?period=day&employee=${bibin.id}`, { headers: { cookie: ajay.cookie() } })).text();
    check("Ajay's CSV contains only his tasks", ajayCsv.includes(`${TAG} Ajay pending`) && !ajayCsv.includes(`${TAG} Bibin`));
    const anon = await fetch(`${baseUrl}/reports/export?period=day`, { redirect: "manual" });
    check("Signed-out CSV download refused", anon.status === 307 || anon.status === 401);
  }

  console.log("\nPrint & print preview");
  {
    const p = await getPage("/print/reports?period=day", admin.cookie());
    check("Print preview renders", p.status === 200 && p.html.includes("Print / Save as PDF") && p.html.includes(`${TAG} Ajay pending`));
    check("Print preview has no app navigation", !p.html.includes('aria-label="Main"'));
    check("Print preview counts match", same(rendered(p.html), await truth(today, today, null)));
    const r = await getPage("/reports?period=day", admin.cookie());
    check("Report page has Print, Print preview and CSV buttons", r.html.includes(">Print<") && r.html.includes("Print preview") && r.html.includes("Download CSV"));
    const anon = await getPage("/print/reports?period=day");
    check("Signed-out print preview redirects to login", anon.status === 307 && (anon.location ?? "").includes("/login"));
  }
} catch (e) {
  state.failed++;
  console.error(`\n✖ ${e.message}`);
} finally {
  if (created.length) {
    await service.from("notification_events").delete().in("task_id", created);
    await service.from("tasks").delete().in("id", created);
  }
  await Promise.all(sessions.map((s) => s.client.auth.signOut({ scope: "local" })));
  console.log(`\nTest tasks removed, sessions signed out.\nResult: ${state.passed} passed, ${state.failed} failed`);
  process.exit(state.failed ? 1 : 0);
}
