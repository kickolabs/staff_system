// =============================================================================
// MG-OCC · Enhancement Phase C tests: calendar & Google Meet (plan "Additional
// features" §3, §9 CALENDAR TESTS). Needs the dev server running.
// Test meetings are dated May 2031 and deleted afterwards. Google is tested
// with a FAKE Google server (no real credentials exist).
// =============================================================================
import { generateKeyPairSync } from "node:crypto";
import { chromium } from "playwright";
// @ts-expect-error – plain JS helper module
import { baseUrl, getPage, initialAccounts, makeChecker, service, userSession } from "./lib/sessions.mjs";
import { assignLanes, monthGrid, startOfWeek, stepDate, viewRange } from "../src/lib/calendar";
import { createGoogleMeet, loadGoogleConfig } from "../src/lib/google-meet";

const { check, state } = makeChecker();
const TAG = `[CAL-TEST ${Date.now()}]`;
const DAY = "2031-05-12"; // a Monday
const sessions: { client: { auth: { signOut: (o: unknown) => Promise<unknown> } } }[] = [];

try {
  console.log("Calendar logic (Asia/Kolkata wall-clock dates)");
  {
    const g = monthGrid("2031-05-12");
    check("Month grid: 42 days starting Monday 28 Apr 2031", g.length === 42 && g[0] === "2031-04-28" && g[41] === "2031-06-08");
    check("Week starts Monday", startOfWeek("2031-05-15") === "2031-05-12" && startOfWeek("2031-05-18") === "2031-05-12");
    check("Week view range Mon–Sun", JSON.stringify(viewRange("week", "2031-05-14")) === JSON.stringify({ from: "2031-05-12", to: "2031-05-18" }));
    check("Previous/Next month crosses the year", stepDate("month", "2026-12-29", 1).startsWith("2027-01") && stepDate("month", "2027-01-10", -1).startsWith("2026-12"));
    check("Next day / next week", stepDate("day", "2026-12-31", 1) === "2027-01-01" && stepDate("week", "2026-12-28", 1) === "2027-01-04");
    const lanes = assignLanes([{ start: 600, end: 660 }, { start: 630, end: 690 }, { start: 720, end: 780 }]);
    check("Overlapping meetings sit side by side; later one gets full width", lanes[0]!.lanes === 2 && lanes[1]!.lanes === 2 && lanes[0]!.lane !== lanes[1]!.lane && lanes[2]!.lanes === 1);
  }

  console.log("\nGoogle Meet generation (fake Google server)");
  {
    check("Not configured without credentials → manual entry", loadGoogleConfig({}) === null);
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
    const cfg = loadGoogleConfig({ GOOGLE_SERVICE_ACCOUNT_EMAIL: "mgocc@test.iam.gserviceaccount.com", GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: privateKey.replace(/\n/g, "\\n"), GOOGLE_IMPERSONATE_EMAIL: "admin@example.com" })!;
    check("Configured from environment variables", cfg !== null && cfg.timezone === "Asia/Kolkata");
    const calls: { url: string; body: string }[] = [];
    const fake: typeof fetch = async (input, init) => {
      const url = String(input);
      calls.push({ url, body: String(init?.body ?? "") });
      if (url.includes("oauth2.googleapis.com")) return new Response(JSON.stringify({ access_token: "ya29.fake" }), { status: 200 });
      return new Response(JSON.stringify({ id: "evt123", hangoutLink: "https://meet.google.com/abc-defg-hij" }), { status: 200 });
    };
    const res = await createGoogleMeet(cfg, { title: "Client Discussion", date: "2031-05-12", start: "10:00", end: "11:00", requestId: "req-1" }, fake);
    check("Returns the Meet link and Google event id", res.ok && res.meetLink === "https://meet.google.com/abc-defg-hij" && res.eventId === "evt123");
    const ev = JSON.parse(calls[1]!.body);
    check("Event created at 10:00–11:00 Asia/Kolkata with a Meet request", ev.start.dateTime === "2031-05-12T10:00:00" && ev.start.timeZone === "Asia/Kolkata" && ev.conferenceData.createRequest.conferenceSolutionKey.type === "hangoutsMeet");
    check("Uses a signed service-account assertion (not a stored password)", calls[0]!.body.includes("assertion=") && calls[0]!.body.split("assertion=")[1]!.split(".").length === 3);
    const failing: typeof fetch = async () => new Response(JSON.stringify({ error: "unauthorized_client", error_description: "Client is unauthorized" }), { status: 401 });
    const bad = await createGoogleMeet(cfg, { title: "x", date: DAY, start: "10:00", end: "11:00", requestId: "r" }, failing);
    check("Google errors are reported clearly", !bad.ok && bad.error.includes("Client is unauthorized"));
  }

  const people = await initialAccounts();
  const admin = await userSession(people.admin);
  const ajay = await userSession(people.ajay);
  const bibin = await userSession(people.bibin);
  sessions.push(admin, ajay, bibin);

  console.log("\nMeeting with Google Meet + overlap detection");
  const { data: m1, error: e1 } = await admin.client
    .from("meetings")
    .insert({ title: `${TAG} Client Discussion`, meeting_date: DAY, start_time: "10:00", end_time: "11:00", platform: "google_meet", meeting_link: "https://meet.google.com/abc-defg-hij", created_by: admin.id })
    .select("id")
    .single();
  check("Management creates a Google Meet meeting (10:00–11:00)", !e1, e1?.message);
  await admin.client.from("meeting_participants").insert([{ meeting_id: m1.id, profile_id: admin.id }, { meeting_id: m1.id, profile_id: ajay.id }]);
  {
    const { data } = await admin.client.rpc("meeting_conflicts", { p_date: DAY, p_start: "10:30", p_end: "11:30", p_participants: [ajay.id] });
    check("10:30–11:30 for Ajay → conflict found", data?.length === 1 && data[0].title === `${TAG} Client Discussion` && data[0].full_name === people.ajay.full_name);
    const { data: edge } = await admin.client.rpc("meeting_conflicts", { p_date: DAY, p_start: "11:00", p_end: "12:00", p_participants: [ajay.id] });
    check("11:00–12:00 (back-to-back) → no conflict", edge?.length === 0);
    const { data: other } = await admin.client.rpc("meeting_conflicts", { p_date: DAY, p_start: "10:30", p_end: "11:30", p_participants: [bibin.id] });
    check("Different person → no conflict", other?.length === 0);
    const { data: self } = await admin.client.rpc("meeting_conflicts", { p_date: DAY, p_start: "10:00", p_end: "11:00", p_participants: [ajay.id], p_exclude: m1.id });
    check("Editing the same meeting is not a conflict with itself", self?.length === 0);
    const { data: hidden } = await bibin.client.rpc("meeting_conflicts", { p_date: DAY, p_start: "10:30", p_end: "11:30", p_participants: [ajay.id] });
    check("Bibin learns Ajay is busy but not the meeting title (privacy)", hidden?.length === 1 && hidden[0].title === "Another meeting");
    await admin.client.from("meetings").update({ status: "cancelled" }).eq("id", m1.id);
    const { data: cancelled } = await admin.client.rpc("meeting_conflicts", { p_date: DAY, p_start: "10:30", p_end: "11:30", p_participants: [ajay.id] });
    check("Cancelled meetings never conflict", cancelled?.length === 0);
    await admin.client.from("meetings").update({ status: "scheduled" }).eq("id", m1.id);
  }

  console.log("\nCalendar display & access");
  {
    const mo = await getPage("/calendar?view=month&date=2031-05-01", admin.cookie());
    check("Month view renders May 2031 with the meeting title + time", mo.status === 200 && mo.html.includes("May 2031") && mo.html.includes(`${TAG} Client Discussion`) && mo.html.includes("10 AM"));
    const wk = await getPage(`/calendar?view=week&date=${DAY}`, admin.cookie());
    check("Week view shows 10:00 AM – 11:00 AM and Google Meet", wk.html.includes("10:00 AM") && wk.html.includes("11:00 AM") && wk.html.includes("Google Meet") && wk.html.includes(`${TAG} Client Discussion`));
    const dv = await getPage(`/calendar?view=day&date=${DAY}`, admin.cookie());
    check("Day view: 'Monday, 12-May-2031' with the meeting", dv.html.includes("Monday, 12-May-2031") && dv.html.includes(`${TAG} Client Discussion`));
    check("Empty slots link to a pre-filled new meeting", dv.html.includes(`/meetings/new?date=${DAY}&amp;start=14:00&amp;from=calendar`));
    const det = await getPage(`/meetings/${m1.id}`, admin.cookie());
    check("Clicking opens details with a Join Meeting button to the Meet link", det.html.includes("Join Meeting") && det.html.includes('href="https://meet.google.com/abc-defg-hij"') && det.html.includes("Google Meet"));
    const aj = await getPage("/calendar?view=month&date=2031-05-01", ajay.cookie());
    check("Ajay (participant) sees the meeting on his calendar", aj.html.includes(`${TAG} Client Discussion`));
    const bb = await getPage("/calendar?view=month&date=2031-05-01", bibin.cookie());
    check("Bibin (not invited) does not see it", bb.status === 200 && !bb.html.includes(`${TAG} Client Discussion`));
    const nav = await getPage("/overview", bibin.cookie());
    check("Calendar link in the sidebar", nav.html.includes('href="/calendar"'));
  }

  console.log("\nBrowser: schedule from the calendar (Management, desktop)");
  {
    const browser = await chromium.launch();
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    await ctx.addCookies(admin.cookie().split("; ").map((c: string) => { const i = c.indexOf("="); return { name: c.slice(0, i), value: c.slice(i + 1), url: baseUrl }; }));
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/calendar?view=day&date=${DAY}`, { waitUntil: "networkidle" });
    await page.getByRole("link", { name: `New meeting on ${DAY} at 14:00` }).click(); // a free slot
    await page.waitForURL(/\/meetings\/new\?/);
    check("Clicking a free slot opens the form with that date and time", (await page.getByLabel("Meeting Date").inputValue()) === DAY && (await page.getByLabel("Start Time").inputValue()) === "14:00" && (await page.getByLabel("End Time").inputValue()) === "15:00");
    // Move it onto the existing 10:00 meeting to exercise the overlap warning.
    await page.getByLabel("Start Time").fill("10:00");
    await page.getByLabel("End Time").fill("11:00");
    await page.getByLabel("Meeting Title").fill(`${TAG} Overlapping review`);
    await page.getByLabel("Meeting Platform").selectOption("google_meet");
    check("Manual Google Meet entry offered (no API configured)", (await page.locator('a[href="https://meet.google.com/new"]').count()) === 1);
    await page.getByLabel("Google Meet Link").fill("https://example.com/not-meet");
    await page.getByLabel(new RegExp(people.ajay.full_name)).check();
    await page.getByRole("button", { name: "Create meeting" }).click();
    await page.getByText("Enter a Google Meet link like").first().waitFor({ timeout: 15000 });
    check("Non-Meet link rejected for Google Meet", true);
    await page.getByLabel("Google Meet Link").fill("https://meet.google.com/xyz-abcd-efg");
    await page.getByRole("button", { name: "Create meeting" }).click();
    await page.getByText("Scheduling conflict").first().waitFor({ timeout: 15000 });
    const warn = await page.getByRole("alert").filter({ hasText: "Scheduling conflict" }).textContent();
    check("Overlap warning names the clash and the person", Boolean(warn?.includes(`${TAG} Client Discussion`) && warn.includes(people.ajay.full_name)));
    const { count: notYet } = await service.from("meetings").select("id", { count: "exact", head: true }).eq("title", `${TAG} Overlapping review`);
    check("Nothing saved until confirmed", notYet === 0);
    await page.getByLabel("Schedule anyway").check();
    await page.getByRole("button", { name: "Create meeting" }).click();
    await page.waitForURL(/\/meetings\/[0-9a-f-]{36}$/, { timeout: 30000 });
    const id = page.url().split("/").pop();
    const { data: saved } = await service.from("meetings").select("platform, meeting_link, start_time").eq("id", id).single();
    check("Saved with platform Google Meet and the link", saved?.platform === "google_meet" && saved.meeting_link === "https://meet.google.com/xyz-abcd-efg" && saved.start_time.startsWith("10:00"));
    await page.goto(`${baseUrl}/calendar?view=day&date=${DAY}`, { waitUntil: "networkidle" });
    const blocks = page.locator(`[data-date="${DAY}"] a[title*="${TAG}"]`);
    const boxes = await Promise.all((await blocks.all()).map((b) => b.boundingBox()));
    check("Both 10:00 meetings shown side by side in the day view", boxes.length === 2 && Math.abs(boxes[0]!.y - boxes[1]!.y) < 2 && Math.abs(boxes[0]!.x - boxes[1]!.x) > 20);
    const ctxM = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctxM.addCookies(admin.cookie().split("; ").map((c: string) => { const i = c.indexOf("="); return { name: c.slice(0, i), value: c.slice(i + 1), url: baseUrl }; }));
    const pm = await ctxM.newPage();
    await pm.goto(`${baseUrl}/calendar?view=month&date=2031-05-01`, { waitUntil: "networkidle" });
    const overflow = await pm.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check("Calendar page fits a phone (grid scrolls inside its box)", overflow <= 1, `${overflow}px`);
    await browser.close();
  }
} catch (e) {
  state.failed++;
  console.error(`\n✖ ${(e as Error).message}`);
} finally {
  const { data: ms } = await service.from("meetings").select("id").like("title", `${TAG}%`);
  const ids = (ms ?? []).map((m: { id: string }) => m.id);
  if (ids.length) {
    await service.from("notification_events").delete().in("meeting_id", ids);
    await service.from("meetings").delete().in("id", ids);
  }
  await Promise.all(sessions.map((s) => s.client.auth.signOut({ scope: "local" })));
  console.log(`\nTest data removed, sessions signed out.\nResult: ${state.passed} passed, ${state.failed} failed`);
  process.exit(state.failed ? 1 : 0);
}
