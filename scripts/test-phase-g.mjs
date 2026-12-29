// =============================================================================
// MG-OCC · Enhancement Phase G tests: Show/Hide password (plan "Additional
// features" §7). Needs the dev server. Uses a wrong password only – no real
// credentials are typed; the signed-in profile check uses a magic-link session.
// =============================================================================
import { chromium } from "playwright";
import { baseUrl, initialAccounts, makeChecker, userSession } from "./lib/sessions.mjs";

const { check, state } = makeChecker();
const sessions = [];
let browser;

try {
  const people = await initialAccounts();
  browser = await chromium.launch();

  console.log("Login page (desktop)");
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
    const pw = page.getByLabel("Password", { exact: true });
    const toggle = page.getByRole("button", { name: "Show password" });
    check("Password is hidden by default", (await pw.getAttribute("type")) === "password");
    check("Toggle button labelled 'Show password', not pressed", (await toggle.count()) === 1 && (await toggle.getAttribute("aria-pressed")) === "false");
    check("Toggle is a plain button (type=button) linked to the field", (await toggle.getAttribute("type")) === "button" && (await toggle.getAttribute("aria-controls")) === "password");
    check("Field keeps autocomplete=current-password (password managers still work)", (await pw.getAttribute("autocomplete")) === "current-password");
    check("Eye icon shown while hidden", (await toggle.locator("svg.lucide-eye").count()) === 1);

    await pw.fill("Secret-Test-123");
    await toggle.click();
    const hide = page.getByRole("button", { name: "Hide password" });
    check("Click → password visible (type=text), label 'Hide password', pressed", (await pw.getAttribute("type")) === "text" && (await hide.getAttribute("aria-pressed")) === "true");
    check("EyeOff icon shown while visible", (await hide.locator("svg.lucide-eye-off").count()) === 1);
    check("Typed value is kept when toggling", (await pw.inputValue()) === "Secret-Test-123");
    check("Toggling does not submit the form", page.url().endsWith("/login") && (await page.locator("p[role=alert]").count()) === 0);
    await hide.click();
    check("Click again → hidden again, value kept", (await pw.getAttribute("type")) === "password" && (await pw.inputValue()) === "Secret-Test-123");

    // Keyboard: Tab from the field reaches the toggle; Enter and Space toggle it.
    await pw.focus();
    await page.keyboard.press("Tab");
    check("Keyboard: Tab moves from the field to the toggle", await toggle.evaluate((el) => el === document.activeElement));
    await page.keyboard.press("Enter");
    check("Keyboard: Enter toggles (and does not submit)", (await pw.getAttribute("type")) === "text" && (await page.locator("p[role=alert]").count()) === 0);
    await page.keyboard.press("Space");
    check("Keyboard: Space toggles back", (await pw.getAttribute("type")) === "password");
    check("Visible keyboard focus ring on the toggle", (await toggle.evaluate((el) => el.matches(":focus-visible"))) === true);

    // Sign-in still works the same way (wrong password → same error), with the password visible.
    await page.getByLabel("Work email").fill(people.ajay.email);
    await page.getByRole("button", { name: "Show password" }).click();
    await pw.fill("definitely-wrong-password");
    await pw.press("Enter");
    const alert = page.locator("p[role=alert]");
    await alert.waitFor({ timeout: 20000 });
    check("Enter in the field still signs in (wrong password → usual error)", (await alert.textContent())?.includes("Incorrect email or password"));
    check("Password never appears in the URL", !page.url().includes("definitely-wrong-password"));
    await ctx.close();
  }

  console.log("\nLogin page (mobile)");
  {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 740 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
    const field = await page.getByLabel("Password", { exact: true }).boundingBox();
    const btn = await page.getByRole("button", { name: "Show password" }).boundingBox();
    check(
      "Toggle sits inside the field on mobile (right edge, ≥ 40px touch target)",
      field && btn && btn.x >= field.x && btn.x + btn.width <= field.x + field.width + 1 && btn.height >= 40 && btn.width >= 40,
      JSON.stringify({ field, btn }),
    );
    await page.getByRole("button", { name: "Show password" }).tap();
    check("Tap toggles on mobile", (await page.getByLabel("Password", { exact: true }).getAttribute("type")) === "text");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    check("No horizontal overflow on mobile", !overflow);
    await ctx.close();
  }

  console.log("\nProfile → Change password");
  {
    const ajay = await userSession(people.ajay);
    sessions.push(ajay);
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.addCookies(ajay.cookie().split("; ").map((c) => { const i = c.indexOf("="); return { name: c.slice(0, i), value: c.slice(i + 1), url: baseUrl }; }));
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle" });
    const toggles = page.getByRole("button", { name: "Show password" });
    check("Each of the 3 password fields has its own toggle", (await toggles.count()) === 3);
    await toggles.nth(1).click();
    const types = await Promise.all(["current", "next", "confirm"].map((id) => page.locator(`#${id}`).getAttribute("type")));
    check("Toggles are independent (only 'New password' shown)", types.join() === "password,text,password", types.join());
    await ctx.close();
  }
} catch (e) {
  state.failed++;
  console.error(`\n✖ ${e.message}`);
} finally {
  await browser?.close();
  await Promise.all(sessions.map((s) => s.client.auth.signOut({ scope: "local" })));
  console.log(`\nResult: ${state.passed} passed, ${state.failed} failed`);
  process.exit(state.failed ? 1 : 0);
}
