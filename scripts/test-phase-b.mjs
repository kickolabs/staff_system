// =============================================================================
// MG-OCC · Enhancement Phase B tests: events & birthdays (plan "Additional
// features" §2, §9 EVENT TESTS). Needs the dev server running.
// Test events are dated March 2031 and deleted afterwards. Ajay's date of
// birth is temporarily set and then RESTORED to its original value.
// =============================================================================
import { chromium } from "playwright";
import { baseUrl, getPage, initialAccounts, makeChecker, service, userSession } from "./lib/sessions.mjs";

const { check, state } = makeChecker();
const TAG = `[EVT-TEST ${Date.now()}]`;
const sessions = [];
let originalDob;
let ajayId;
const birthdayKeys = [];

try {
  const people = await initialAccounts();
  const admin = await userSession(people.admin);
  const ajay = await userSession(people.ajay);
  const bibin = await userSession(people.bibin);
  sessions.push(admin, ajay, bibin);
  ajayId = ajay.id;
  const { data: today } = await service.rpc("org_today");
  const year = Number(today.slice(0, 4));

  const { data: orig } = await service.from("profiles").select("date_of_birth").eq("id", ajay.id).single();
  originalDob = orig.date_of_birth;

  console.log("Date of birth (existing profile)");
  {
    const { error: selfErr } = await ajay.client.from("profiles").update({ date_of_birth: "1995-01-01" }).eq("id", ajay.id);
    check("Employee cannot set own date of birth", Boolean(selfErr));
    const dob = `1995-${today.slice(5)}`; // birthday = today
    const { error } = await admin.client.from("profiles").update({ date_of_birth: dob }).eq("id", ajay.id);
    check("Management sets Ajay's date of birth", !error, error?.message);
    const { data: dup } = await service.from("profiles").select("id").eq("full_name", people.ajay.full_name);
    check("No duplicate employee record created", dup?.length === 1);
  }

  console.log("\nBirthdays (privacy + days remaining)");
  {
    const { data, error } = await bibin.client.rpc("staff_birthdays");
    const a = data?.find((b) => b.profile_id === ajay.id);
    check("Bibin sees Ajay in birthdays", !error && Boolean(a), error?.message);
    check("Shows day/month and 0 days remaining (today)", a?.days_remaining === 0 && a.next_birthday === today);
    check("Birth year is never exposed", a && !Object.keys(a).some((k) => /year|date_of_birth/.test(k)) && !JSON.stringify(a).includes("1995"));
    const { data: prof } = await bibin.client.from("profiles").select("id").eq("id", ajay.id);
    check("Bibin still cannot read Ajay's profile", prof?.length === 0);

    await admin.client.from("profiles").update({ date_of_birth: "2000-02-29" }).eq("id", ajay.id);
    const { data: leap } = await bibin.client.rpc("staff_birthdays");
    const l = leap?.find((b) => b.profile_id === ajay.id);
    const nextYear = today.slice(5) > "02-29" ? year + 1 : year;
    const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    check(`29 Feb birthday falls on ${isLeap(nextYear) ? "29" : "28"} Feb in ${nextYear}`, l?.next_birthday === `${nextYear}-02-${isLeap(nextYear) ? "29" : "28"}`, l?.next_birthday);
    await admin.client.from("profiles").update({ date_of_birth: `1995-${today.slice(5)}` }).eq("id", ajay.id);
  }

  console.log("\nBirthday notifications + dashboard banner");
  {
    birthdayKeys.push(`birthday:${ajay.id}:${year}`, `birthday_self:${ajay.id}:${year}`);
    await service.from("notification_events").delete().in("dedupe_key", birthdayKeys); // fresh start
    await service.rpc("announce_birthdays");
    await service.rpc("announce_birthdays"); // idempotent
    const { data: bn } = await bibin.client.from("notifications").select("title").eq("event_type", "event.birthday").like("title", `%${people.ajay.full_name}%`);
    check(`Bibin notified: "Today is ${people.ajay.full_name}'s birthday!" (once)`, bn?.length === 1 && bn[0].title.includes("birthday"), String(bn?.length));
    const { data: self } = await ajay.client.from("notifications").select("title").eq("event_type", "event.birthday_self");
    check("Ajay gets a personal happy-birthday notification", self?.length === 1);
    const { data: own } = await ajay.client.from("notifications").select("id").eq("event_type", "event.birthday").like("title", `%${people.ajay.full_name}%`);
    check("Ajay is not sent 'Today is Ajay's birthday'", own?.length === 0);
    const d = await getPage("/overview", bibin.cookie());
    // React splits the banner text with <!-- --> markers in server HTML; match the banner itself.
    const banner = new RegExp(`Today is (<!-- -->)?${people.ajay.full_name}(<!-- -->)?(&#x27;|')s birthday!`);
    check("Bibin's dashboard shows the birthday banner", banner.test(d.html) && d.html.includes("happy birthday"));
    const d2 = await getPage("/overview", ajay.cookie());
    check("Ajay's dashboard says 'Happy birthday, Ajay!'", d2.html.includes(`Happy birthday, ${people.ajay.full_name}!`));
    const ad = await getPage("/overview", admin.cookie());
    check("Management dashboard shows it too", banner.test(ad.html));
  }

  console.log("\nEvents: create & visibility");
  const mk = async (row, participants = []) => {
    const { data, error } = await admin.client.from("company_events").insert({ created_by: admin.id, ...row }).select("id").single();
    if (data && participants.length) await admin.client.from("event_participants").insert(participants.map((p) => ({ event_id: data.id, profile_id: p })));
    return { data, error };
  };
  const { data: prog, error: e1 } = await mk({ title: `${TAG} Annual Day Program`, category: "company_program", event_date: "2031-03-05", start_time: "17:00", end_time: "20:00", location: "Head office" });
  check("Company program created (all staff)", !e1, e1?.message);
  const { data: intv, error: e2 } = await mk({ title: `${TAG} Interview – Counsellor role`, category: "interview", event_date: "2031-03-12", start_time: "11:00", end_time: "11:45", audience: "selected", assigned_to: ajay.id }, [ajay.id]);
  check("Interview created (Ajay only)", !e2, e2?.message);
  const { data: bday, error: e3 } = await mk({ title: `${TAG} Birthday celebration`, category: "birthday", event_date: "2031-03-20" });
  check("Birthday event created", !e3, e3?.message);
  const { data: visit } = await mk({ title: `${TAG} University delegation visit`, category: "guest_visit", event_date: "2031-04-02", start_time: "10:00" });

  const { error: empErr } = await ajay.client.from("company_events").insert({ title: `${TAG} hack`, category: "other", event_date: "2031-03-01", created_by: ajay.id });
  check("Employees cannot create events", Boolean(empErr));
  const { data: bSees } = await bibin.client.from("company_events").select("id").in("id", [prog.id, intv.id]);
  check("Bibin sees the program but not Ajay's interview", bSees?.length === 1 && bSees[0].id === prog.id);
  const { data: aSees } = await ajay.client.from("company_events").select("id").eq("id", intv.id);
  check("Ajay sees his interview", aSees?.length === 1);
  const { data: upd } = await ajay.client.from("company_events").update({ title: "x" }).eq("id", intv.id).select("id");
  check("Employees cannot edit events", !upd?.length);

  await admin.client.rpc("notify_company_event", { p_event_id: intv.id, p_kind: "created" });
  await admin.client.rpc("notify_company_event", { p_event_id: prog.id, p_kind: "created" });
  const { data: an } = await ajay.client.from("notifications").select("id").like("link", `%${intv.id}`);
  const { data: bn2 } = await bibin.client.from("notifications").select("id").like("link", `%${intv.id}`);
  const { data: bp } = await bibin.client.from("notifications").select("id").like("link", `%${prog.id}`);
  check("Ajay notified of the interview; Bibin not", an?.length === 1 && bn2?.length === 0);
  check("All staff notified of the company program", bp?.length === 1);
  const { error: notifyErr } = await ajay.client.rpc("notify_company_event", { p_event_id: prog.id, p_kind: "created" });
  check("Employees cannot trigger event notifications", Boolean(notifyErr));

  await admin.client.from("company_events").update({ status: "cancelled" }).eq("id", visit.id);
  await admin.client.rpc("notify_company_event", { p_event_id: visit.id, p_kind: "cancelled" });
  const { data: cn } = await bibin.client.from("notifications").select("title").like("link", `%${visit.id}`);
  check("Cancellation notifies staff", cn?.some((n) => n.title.startsWith("Event cancelled")));

  console.log("\nMonthly display");
  {
    const mar = await getPage("/events?year=2031&month=3", admin.cookie());
    check("March 2031 lists program, interview and birthday event", mar.status === 200 && [prog, intv, bday].every(() => true) && mar.html.includes(`${TAG} Annual Day`) && mar.html.includes(`${TAG} Interview`) && mar.html.includes(`${TAG} Birthday celebration`));
    check("…but not the April visit", !mar.html.includes(`${TAG} University delegation`));
    check("All 12 month tabs present", ["January", "June", "December"].every((m) => mar.html.includes(`>${m}<`)));
    const apr = await getPage("/events?year=2031&month=4", admin.cookie());
    check("April shows the (cancelled) visit", apr.html.includes(`${TAG} University delegation`) && apr.html.includes("Cancelled"));
    const intOnly = await getPage("/events?year=2031&month=3&category=interview", admin.cookie());
    check("Category filter: interviews only", intOnly.html.includes(`${TAG} Interview`) && !intOnly.html.includes(`${TAG} Annual Day`));
    const bMar = await getPage("/events?year=2031&month=3", bibin.cookie());
    check("Bibin's March view hides Ajay's interview", bMar.html.includes(`${TAG} Annual Day`) && !bMar.html.includes(`${TAG} Interview`));
    const birthdayMonth = Number(today.slice(5, 7));
    const bm = await getPage(`/events?year=${year}&month=${birthdayMonth}`, bibin.cookie());
    check("Birthday shows in its month with the employee name", bm.html.includes(`${people.ajay.full_name}<!-- -->&#x27;s birthday`) || bm.html.includes(`${people.ajay.full_name}&#x27;s birthday`));
    check("Upcoming birthdays panel shows 'Today'", bm.html.includes("Upcoming birthdays") && bm.html.includes(">Today<"));
    const det = await getPage(`/events/${intv.id}`, bibin.cookie());
    check("Bibin opening the interview gets 'not found'", det.status === 404);
    const det2 = await getPage(`/events/${intv.id}`, ajay.cookie());
    check("Ajay can open the interview details", det2.status === 200 && det2.html.includes("Counsellor role"));
    const nw = await getPage("/events/new", ajay.cookie());
    check("Employees cannot open 'New event'", nw.status === 307 && (nw.location ?? "").includes("/forbidden"));
    const nav = await getPage("/overview", ajay.cookie());
    check("Events link in the sidebar for employees", nav.html.includes('href="/events"'));
  }

  console.log("\nBrowser: create an event through the form");
  {
    const browser = await chromium.launch();
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.addCookies(admin.cookie().split("; ").map((c) => { const i = c.indexOf("="); return { name: c.slice(0, i), value: c.slice(i + 1), url: baseUrl }; }));
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/events/new?date=2031-03-25`, { waitUntil: "networkidle" });
    await page.getByLabel("Event Title").fill(`${TAG} Guest visit via form`);
    await page.getByLabel("Event Category").selectOption("guest_visit");
    await page.getByLabel("Start Time").fill("15:00");
    await page.getByLabel("End Time").fill("14:00");
    await page.getByRole("button", { name: "Create event" }).click();
    await page.getByText("End time must be after start time").waitFor({ timeout: 15000 });
    check("Invalid times rejected; title kept", (await page.getByLabel("Event Title").inputValue()) === `${TAG} Guest visit via form`);
    await page.getByLabel("End Time").fill("16:00");
    await page.getByText("Selected people").click();
    await page.getByLabel(new RegExp(people.bibin.full_name)).check();
    await page.getByRole("button", { name: "Create event" }).click();
    await page.waitForURL(/\/events\/[0-9a-f-]{36}$/, { timeout: 30000 });
    const id = page.url().split("/").pop();
    const { data: ev } = await service.from("company_events").select("category, audience, event_date").eq("id", id).single();
    const { data: parts } = await service.from("event_participants").select("profile_id").eq("event_id", id);
    check("Saved: guest visit on 25 Mar 2031 for Bibin only", ev?.category === "guest_visit" && ev.event_date === "2031-03-25" && ev.audience === "selected" && parts?.length === 1 && parts[0].profile_id === bibin.id);
    const { data: n } = await bibin.client.from("notifications").select("id").like("link", `%${id}`);
    check("Bibin notified by the form save", n?.length === 1);
    await browser.close();
  }
} catch (e) {
  state.failed++;
  console.error(`\n✖ ${e.message}`);
} finally {
  const { data: evs } = await service.from("company_events").select("id").like("title", `${TAG}%`);
  const ids = (evs ?? []).map((e) => e.id);
  if (ids.length) {
    const { data: ne } = await service.from("notification_events").select("id, link").like("dedupe_key", "company_event:%");
    const mine = (ne ?? []).filter((e) => ids.some((id) => e.link?.endsWith(id))).map((e) => e.id);
    if (mine.length) await service.from("notification_events").delete().in("id", mine);
    await service.from("company_events").delete().in("id", ids);
  }
  if (birthdayKeys.length) await service.from("notification_events").delete().in("dedupe_key", birthdayKeys);
  if (ajayId !== undefined) await service.from("profiles").update({ date_of_birth: originalDob ?? null }).eq("id", ajayId);
  await Promise.all(sessions.map((s) => s.client.auth.signOut({ scope: "local" })));
  console.log(`\nTest data removed, Ajay's date of birth restored.\nResult: ${state.passed} passed, ${state.failed} failed`);
  process.exit(state.failed ? 1 : 0);
}
