// =============================================================================
// MG-OCC · Phase 11 browser tests (plan §21 Phase 11: all roles, mobile
// responsiveness, error scenarios). Headless Chromium via Playwright against
// the running dev server. Clicks through the REAL forms/server actions.
// Anything created is tagged "[UI-TEST …]" and removed afterwards.
//   pnpm test:ui        (screenshots → SCREENSHOT_DIR, default ./.ui-screens)
// =============================================================================
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { baseUrl, initialAccounts, makeChecker, service, userSession } from "./lib/sessions.mjs";

const { check, state } = makeChecker();
const TAG = `[UI-TEST ${Date.now()}]`;
const SHOTS = process.env.SCREENSHOT_DIR ?? ".ui-screens";
mkdirSync(SHOTS, { recursive: true });
const sessions = [];
const cleanup = { tasks: [], finance: [], attendance: [] };

const VIEWPORTS = {
  mobile: { width: 390, height: 844 },
  tablet: { width: 820, height: 1180 },
  desktop: { width: 1440, height: 900 },
};
const ADMIN_PAGES = ["/overview", "/tasks", "/attendance", "/finance", "/meetings", "/b2b", "/reports", "/activity", "/staff", "/news", "/settings", "/notifications", "/profile"];
const EMPLOYEE_PAGES = ["/overview", "/tasks", "/attendance", "/finance", "/meetings", "/b2b", "/reports", "/news", "/notifications", "/profile"];

const browser = await chromium.launch();

async function contextFor(session, viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: "en-IN", timezoneId: "Asia/Kolkata" });
  if (session) {
    const cookies = session.cookie().split("; ").filter(Boolean).map((c) => {
      const i = c.indexOf("=");
      return { name: c.slice(0, i), value: c.slice(i + 1), url: baseUrl };
    });
    await ctx.addCookies(cookies);
  }
  return ctx;
}

/** Load a page and check: OK status, no error boundary, no horizontal overflow, no JS errors. */
async function inspect(ctx, path, label, shot) {
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && !/favicon|Failed to load resource.*404/i.test(m.text())) errors.push(m.text());
  });
  const res = await page.goto(baseUrl + path, { waitUntil: "networkidle", timeout: 60000 });
  await page.evaluate(() => document.fonts.ready);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const font = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
  const crashed = await page.getByText("Something went wrong").count();
  if (shot) await page.screenshot({ path: `${SHOTS}/${shot}.png`, fullPage: false });
  check(`${label} ${path}`, Boolean(res?.ok()) && overflow <= 1 && crashed === 0 && errors.length === 0 && /geist/i.test(font),
    `status=${res?.status()} overflowPx=${overflow} font=${font.slice(0, 30)} errors=${errors.slice(0, 2).join(" | ")}`);
  await page.close();
}

try {
  const people = await initialAccounts();
  const admin = await userSession(people.admin);
  const ajay = await userSession(people.ajay);
  const bibin = await userSession(people.bibin);
  sessions.push(admin, ajay, bibin);

  // ------------------------------------------------------ responsive sweep
  for (const [vpName, vp] of Object.entries(VIEWPORTS)) {
    console.log(`\n${vpName} (${vp.width}px) — every page loads, fits the screen, no errors`);
    for (const [who, session, pages] of [["Management", admin, ADMIN_PAGES], ["Ajay", ajay, EMPLOYEE_PAGES], ["Bibin", bibin, ["/overview", "/tasks", "/attendance"]]]) {
      const ctx = await contextFor(session, vp);
      for (const p of pages) {
        const shot = (vpName === "mobile" && ["/overview", "/tasks", "/attendance", "/finance"].includes(p)) || (vpName === "desktop" && p === "/overview")
          ? `${vpName}-${who.toLowerCase()}-${p.slice(1)}`
          : null;
        await inspect(ctx, p, `${who}:`, shot);
      }
      await ctx.close();
    }
  }

  // ------------------------------------------------------- mobile navigation
  console.log("\nMobile navigation");
  {
    const ctx = await contextFor(ajay, VIEWPORTS.mobile);
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/overview`, { waitUntil: "networkidle" });
    check("Desktop sidebar hidden on mobile", !(await page.locator("aside").first().isVisible()));
    const font = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
    check("Brand font (Geist) is applied, not a fallback serif", /geist/i.test(font), font);
    await page.getByRole("button", { name: "Open navigation" }).click();
    const nav = page.getByRole("dialog").getByRole("navigation", { name: "Main" });
    await nav.waitFor();
    const links = await nav.getByRole("link").allTextContents();
    check("Menu opens with the employee's items", links.some((l) => l.includes("Tasks")) && !links.some((l) => l.includes("Staff Management")), links.join(","));
    await nav.getByRole("link", { name: /Attendance/ }).click();
    await page.waitForURL("**/attendance");
    check("Menu link navigates and the menu closes", (await page.getByRole("dialog").count()) === 0);
    await ctx.close();
  }

  // ------------------------------------------------------------ login errors
  console.log("\nSign-in errors");
  {
    const ctx = await contextFor(null, VIEWPORTS.mobile);
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/login`);
    await page.getByLabel("Work email").fill(people.ajay.email);
    await page.getByLabel("Password", { exact: true }).fill("definitely-wrong-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    const alert = page.locator("p[role=alert]"); // (Next.js also renders a hidden route-announcer alert)
    await alert.waitFor();
    check("Wrong password shows a clear error", (await alert.textContent())?.includes("Incorrect email or password"));
    check("Email is kept after a failed sign-in", (await page.getByLabel("Work email").inputValue()) === people.ajay.email);
    await page.getByLabel("Password", { exact: true }).fill("short");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByText("at least 8 characters").waitFor({ timeout: 10000 }).catch(() => {});
    check("Too-short password is validated", (await page.getByText("at least 8 characters").count()) > 0);
    await ctx.close();
  }

  // ------------------------------------------------------- task form (real)
  console.log("\nCreate a task through the form (Ajay, desktop)");
  {
    const ctx = await contextFor(ajay, VIEWPORTS.desktop);
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/tasks/new`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Create task" }).click();
    await page.getByText("Title must be at least 3 characters").waitFor({ timeout: 15000 });
    check("Empty form shows a validation message", true);
    await page.getByLabel("Task Title").fill(`${TAG} Form-created task`);
    await page.getByLabel("Customer Name").fill("UI Customer");
    await page.getByLabel("Customer Message").fill(`Hello from the browser test ${TAG}`);
    await page.getByLabel("Task Status").selectOption("bidding");
    await page.getByRole("button", { name: "Create task" }).click();
    await page.waitForURL(/\/tasks\/[0-9a-f-]{36}$/, { timeout: 30000 });
    const id = page.url().split("/").pop();
    cleanup.tasks.push(id);
    check("Task saved and its page opens", (await page.getByRole("heading", { name: `${TAG} Form-created task` }).count()) === 1);
    check("Status Bidding shown", (await page.getByText("Bidding").first().count()) > 0);
    await page.getByLabel("Change task status").selectOption("in_progress");
    await page.getByText("Status updated").waitFor({ timeout: 15000 });
    const { data: t } = await service.from("tasks").select("status, created_by").eq("id", id).single();
    check("Status change saved in the database", t?.status === "in_progress" && t?.created_by === ajay.id);
    await ctx.close();
  }
  {
    const ctx = await contextFor(admin, VIEWPORTS.mobile);
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/tasks?q=${encodeURIComponent(TAG)}`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "View Customer Message" }).first().click();
    const dlg = page.getByRole("dialog");
    await dlg.waitFor();
    const text = await dlg.textContent();
    check("Management opens the customer message pop-up (mobile)", text.includes(`Hello from the browser test ${TAG}`) && text.includes(people.ajay.full_name) && text.includes("UI Customer"));
    await page.screenshot({ path: `${SHOTS}/mobile-management-customer-message.png` });
    await ctx.close();
  }

  // -------------------------------------------------- attendance (real UI)
  console.log("\nAttendance buttons (Bibin, mobile)");
  {
    const { data: today } = await service.rpc("org_today");
    const { data: existing } = await service.from("attendance").select("id").eq("employee_id", bibin.id).eq("work_date", today);
    if (existing?.length) {
      console.log("  • Skipped: Bibin already has attendance today (real data is never touched).");
    } else {
      const ctx = await contextFor(bibin, VIEWPORTS.mobile);
      const page = await ctx.newPage();
      await page.goto(`${baseUrl}/attendance`, { waitUntil: "networkidle" });
      check("Only Check-in is available at first", await page.getByRole("button", { name: /Check-in/ }).isEnabled() && !(await page.getByRole("button", { name: /Lunch In/ }).isEnabled()));
      await page.getByRole("button", { name: /Check-in/ }).click();
      await page.getByText("Check-in recorded").waitFor({ timeout: 20000 });
      const { data: row } = await service.from("attendance").select("id, check_in_at").eq("employee_id", bibin.id).eq("work_date", today).single();
      cleanup.attendance.push(row.id);
      const shown = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }).format(new Date(row.check_in_at));
      await page.getByText(shown).first().waitFor({ timeout: 10000 }).catch(() => {});
      check(`Success message + exact time on the timeline (${shown})`, (await page.getByText(shown).count()) > 0);
      check("Lunch Out now enabled, Check-in disabled", await page.getByRole("button", { name: /Lunch Out/ }).isEnabled() && !(await page.getByRole("button", { name: /Check-in/ }).isEnabled()));
      await page.screenshot({ path: `${SHOTS}/mobile-bibin-attendance-after-checkin.png` });
      await ctx.close();
    }
  }

  // ----------------------------------------------------- finance (real UI)
  console.log("\nSubmit a financial record (Ajay, tablet)");
  {
    const ctx = await contextFor(ajay, VIEWPORTS.tablet);
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/finance/new`, { waitUntil: "networkidle" });
    await page.getByLabel("Amount (INR)").fill("12.5x");
    await page.getByLabel("Description").fill(`${TAG} Courier`);
    await page.getByLabel("Category").fill("Courier");
    await page.getByLabel("Payment Method").selectOption("cash");
    await page.getByRole("button", { name: "Submit for review" }).click();
    await page.getByText("Enter an amount like 2499").waitFor({ timeout: 15000 });
    check("Invalid amount is rejected with a clear message", true);
    check("Other fields keep their values after the error", (await page.getByLabel("Description").inputValue()) === `${TAG} Courier` && (await page.getByLabel("Payment Method").inputValue()) === "cash");
    await page.getByLabel("Amount (INR)").fill("180.50");
    await page.getByRole("button", { name: "Submit for review" }).click();
    await page.waitForURL(/\/finance\/[0-9a-f-]{36}$/, { timeout: 30000 });
    const id = page.url().split("/").pop();
    cleanup.finance.push(id);
    const { data: f } = await service.from("financial_records").select("status, amount, employee_id").eq("id", id).single();
    check("Record saved as Submitted for Ajay", f?.status === "submitted" && Number(f.amount) === 180.5 && f.employee_id === ajay.id);
    check("No delete button anywhere on the record", (await page.getByRole("button", { name: /delete/i }).count()) === 0);
    await ctx.close();
  }

  // ------------------------------------------------------ permission screens
  console.log("\nForbidden & not-found screens (mobile)");
  {
    const ctx = await contextFor(ajay, VIEWPORTS.mobile);
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/settings`, { waitUntil: "networkidle" });
    check("Employee opening Settings sees 'Access restricted'", page.url().includes("/forbidden") && (await page.getByRole("heading", { name: "Access restricted" }).count()) === 1);
    await page.goto(`${baseUrl}/tasks/00000000-0000-4000-8000-000000000000`, { waitUntil: "networkidle" });
    check("Unknown task shows a friendly 'not found'", (await page.getByRole("heading", { name: "Task not found" }).count()) === 1);
    await ctx.close();
  }
} catch (e) {
  state.failed++;
  console.error(`\n✖ ${e.message}`);
} finally {
  await browser.close();
  if (cleanup.tasks.length) {
    await service.from("notification_events").delete().in("task_id", cleanup.tasks);
    await service.from("tasks").delete().in("id", cleanup.tasks);
  }
  if (cleanup.finance.length) {
    await service.from("notification_events").delete().in("financial_record_id", cleanup.finance);
    await service.from("financial_records").delete().in("id", cleanup.finance);
  }
  if (cleanup.attendance.length) {
    await service.from("notification_events").delete().in("attendance_id", cleanup.attendance);
    await service.from("attendance").delete().in("id", cleanup.attendance);
  }
  await Promise.all(sessions.map((s) => s.client.auth.signOut({ scope: "local" })));
  console.log(`\nUI test data removed. Screenshots: ${SHOTS}\nResult: ${state.passed} passed, ${state.failed} failed`);
  process.exit(state.failed ? 1 : 0);
}
