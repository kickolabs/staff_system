// =============================================================================
// MG-OCC · Enhancement Phase H: database integration & security tests (plan
// "Additional features" §8/§9 and the security rules). Run AFTER `pnpm build`
// against `pnpm start` (production), via `pnpm test:phase-h` so the Supabase
// CLI is on PATH. Secret values are compared, never printed.
//   1. Database catalogue audit (RLS, grants, definer functions, buckets, cron,
//      Supabase security advisor)
//   2. Role matrix on every table added in Enhancements A–F (anon/Ajay/Bibin/
//      Management) with tagged fixtures, then cleanup
//   3. Route protection for every new page / export
//   4. Secrets: client bundle and tracked files contain no server secret
// =============================================================================
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createClient } from "@supabase/supabase-js";
import { anonKey, getPage, initialAccounts, makeChecker, service, url, userSession } from "./lib/sessions.mjs";

const { check, state } = makeChecker();
const TAG = `[SEC-TEST ${Date.now()}]`;
const sessions = [];
const tmp = mkdtempSync(join(tmpdir(), "mgocc-h-"));
const anon = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });

/** Read-only SQL through scripts/db.mjs (uses SUPABASE_DB_URL, never printed). */
function sql(query) {
  const file = join(tmp, "q.sql");
  writeFileSync(file, query);
  const res = spawnSync(process.execPath, ["--env-file=.env.local", "scripts/db.mjs", "query", file], { encoding: "utf8", maxBuffer: 64 << 20 });
  if (res.status !== 0) throw new Error(`audit query failed: ${(res.stderr || "").split("\n").filter((l) => /error/i.test(l)).join(" ").slice(0, 300)}`);
  return JSON.parse(res.stdout.slice(res.stdout.indexOf("{"))).rows;
}
const names = (rows, k) => rows.map((r) => r[k]).join(", ");

try {
  const people = await initialAccounts();
  const admin = await userSession(people.admin);
  const ajay = await userSession(people.ajay);
  const bibin = await userSession(people.bibin);
  sessions.push(admin, ajay, bibin);
  const { data: today } = await service.rpc("org_today");

  // ---------------------------------------------------------------- 1. audit
  console.log("Database catalogue audit");
  {
    const noRls = sql(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r','p') and not c.relrowsecurity`);
    check("Row Level Security is enabled on every table", noRls.length === 0, names(noRls, "relname"));

    const [{ n: tables }] = sql(`select count(*)::int as n from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'`);
    console.log(`    (${tables} tables checked)`);

    const anonPolicies = sql(`select tablename || '.' || policyname as p from pg_policies
      where schemaname in ('public','storage') and (roles @> array['public']::name[] or roles @> array['anon']::name[])`);
    check("No policy grants anything to anonymous / PUBLIC", anonPolicies.length === 0, names(anonPolicies, "p"));

    const mutable = sql(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prokind = 'f'
        and not coalesce((select bool_or(c like 'search_path=%') from unnest(p.proconfig) c), false)
        and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')`);
    check("Every function pins its search_path", mutable.length === 0, names(mutable, "proname"));

    const anonExec = sql(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prosecdef and p.prorettype not in ('trigger'::regtype, 'event_trigger'::regtype)
        and has_function_privilege('anon', p.oid, 'execute')`);
    check("No SECURITY DEFINER function is callable by anonymous users", anonExec.length === 0, names(anonExec, "proname"));

    const internal = ["check_task_reminders", "process_due_reminders", "check_bill_reminders", "announce_birthdays", "check_missing_attendance",
      "publish_due_announcements", "emit_notification_event", "claim_notification_deliveries", "queue_fallback_delivery", "advance_bill", "announce",
      "salary_days_internal", "salary_compute", "refresh_salary_record", "generate_monthly_salary_records", "send_salary_payment_reminders"];
    const callable = sql(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = any (array[${internal.map((f) => `'${f}'`).join(",")}])
        and has_function_privilege('authenticated', p.oid, 'execute')`);
    check("Scheduler / notification internals are not callable by signed-in users", callable.length === 0, names(callable, "proname"));

    const buckets = sql(`select id, public from storage.buckets`);
    check(`All ${buckets.length} storage buckets are private (incl. bill-invoices)`, buckets.length >= 6 && buckets.every((b) => !b.public) && buckets.some((b) => b.id === "bill-invoices"));

    const views = sql(`select c.relname, coalesce(array_to_string(c.reloptions, ','), '') as o from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'v'`);
    check("Views run with the caller's permissions (security_invoker)", views.every((v) => v.o.includes("security_invoker=true")), names(views.filter((v) => !v.o.includes("security_invoker=true")), "relname"));

    const salaryPol = sql(`select tablename, coalesce(qual, '') || ' ' || coalesce(with_check, '') as q from pg_policies
      where schemaname = 'public' and tablename in ('employee_salary_details','employee_salary_history','salary_calculations')`);
    check("Salary tables: every policy is Super Admin only", salaryPol.length >= 3 && salaryPol.every((p) => /is_super_admin\(\)/.test(p.q) && !/auth\.uid\(\)/.test(p.q)));

    const pwCols = sql(`select table_name || '.' || column_name as c from information_schema.columns where table_schema = 'public' and column_name ilike '%password%'`);
    check("No password columns in the application schema (Supabase Auth hashes passwords)", pwCols.length === 0, names(pwCols, "c"));

    const jobs = sql(`select jobname, active from cron.job`);
    const want = ["mgocc-task-reminders", "mgocc-reminders", "mgocc-bill-reminders", "mgocc-birthdays", "mgocc-missing-attendance", "mgocc-scheduled-announcements"];
    check("All scheduled jobs exist and are active", want.every((j) => jobs.some((r) => r.jobname === j && r.active)), names(jobs, "jobname"));

    const adv = spawnSync(process.execPath, ["--env-file=.env.local", "scripts/db.mjs", "advisors"], { encoding: "utf8", maxBuffer: 64 << 20 });
    const findings = adv.status === 0 ? JSON.parse(adv.stdout.slice(adv.stdout.indexOf("{"))).results ?? [] : null;
    check("Supabase security advisor: no findings", Array.isArray(findings) && findings.length === 0, findings ? findings.map((f) => f.detail).join("; ") : "advisor did not run");
  }

  // ---------------------------------------------------------- 2. role matrix
  console.log("\nRole matrix (fixtures for Ajay)");
  const ids = {};
  {
    const ins = async (table, row) => {
      const { data, error } = await service.from(table).insert(row).select("id").single();
      if (error) throw new Error(`${table}: ${error.message}`);
      return data.id;
    };
    ids.permission = await ins("permission_requests", { employee_id: ajay.id, permission_date: today, start_time: "10:00", end_time: "11:00", reason: TAG });
    ids.event = await ins("company_events", { title: `${TAG} interview`, event_date: today, created_by: admin.id, audience: "selected", category: "interview" });
    await service.from("event_participants").insert({ event_id: ids.event, profile_id: ajay.id });
    ids.reminder = await ins("reminders", { title: `${TAG} reminder`, start_date: addDays(today, 30), created_by: admin.id });
    await service.from("reminder_recipients").insert({ reminder_id: ids.reminder, profile_id: ajay.id });
    ids.bill = await ins("bill_records", { bill_name: `${TAG} bill`, amount: 100, due_date: addDays(today, 40), anchor_due_date: addDays(today, 40), created_by: admin.id, assigned_to: ajay.id });
    ids.task = await ins("tasks", { title: `${TAG} task`, assigned_to: ajay.id, created_by: admin.id, priority: "low" });
    await service.from("tasks").update({ status: "completed" }).eq("id", ids.task);

    const matrix = [
      ["permission_requests", "id", ids.permission],
      ["company_events", "id", ids.event],
      ["event_participants", "event_id", ids.event],
      ["reminders", "id", ids.reminder],
      ["reminder_recipients", "reminder_id", ids.reminder],
      ["bill_records", "id", ids.bill],
      ["task_performance", "id", ids.task],
      ["task_completion_history", "task_id", ids.task],
    ];
    for (const [table, col, id] of matrix) {
      const seen = await Promise.all([anon, bibin.client, ajay.client, admin.client].map(async (c) => (await c.from(table).select(col).eq(col, id)).data?.length ?? 0));
      check(`${table}: anonymous ✗ · Bibin ✗ · Ajay ✓ · Management ✓`, seen[0] === 0 && seen[1] === 0 && seen[2] > 0 && seen[3] > 0, seen.join("/"));
    }

    for (const table of ["employee_salary_details", "employee_salary_history", "salary_calculations"]) {
      const { count: total } = await service.from(table).select("*", { count: "exact", head: true });
      const counts = await Promise.all([anon, ajay.client, bibin.client, admin.client].map(async (c) => (await c.from(table).select("*", { count: "exact", head: true })).count ?? 0));
      check(`${table}: only Management can read (${total ?? 0} rows)`, counts[0] === 0 && counts[1] === 0 && counts[2] === 0 && counts[3] === (total ?? 0), counts.join("/"));
    }
  }

  console.log("\nEmployees cannot write Management-only data");
  {
    const attempts = [
      ["create a salary record", ajay.client.from("employee_salary_details").insert({ employee_id: ajay.id, monthly_salary: 999999, salary_effective_date: today })],
      ["create an event", ajay.client.from("company_events").insert({ title: `${TAG} x`, event_date: today, created_by: ajay.id })],
      ["create a reminder", ajay.client.from("reminders").insert({ title: `${TAG} x`, start_date: today, created_by: ajay.id })],
      ["create a bill", ajay.client.from("bill_records").insert({ bill_name: `${TAG} x`, amount: 1, due_date: today, anchor_due_date: today, created_by: ajay.id })],
      ["write reminder logs", ajay.client.from("reminder_logs").insert({ reminder_id: ids.reminder })],
      ["write bill payments directly", ajay.client.from("bill_payment_history").insert({ bill_id: ids.bill, cycle_index: 0, cycle_due_date: today, amount_paid: 1, paid_on: today, status: "paid" })],
      ["write completion history", ajay.client.from("task_completion_history").insert({ task_id: ids.task, assigned_at: today, completed_at: today, result: "timely" })],
      ["add themselves to an event", bibin.client.from("event_participants").insert({ event_id: ids.event, profile_id: bibin.id })],
    ];
    for (const [what, q] of attempts) {
      const { error } = await q;
      check(`Employee cannot ${what}`, Boolean(error));
    }
    const { data: amt } = await ajay.client.from("bill_records").update({ amount: 1 }).eq("id", ids.bill).select("id");
    check("Employee cannot change a bill amount", !amt?.length);
    const { data: appr } = await ajay.client.from("permission_requests").update({ status: "approved" }).eq("id", ids.permission).select("status");
    const st = (await service.from("permission_requests").select("status").eq("id", ids.permission).single()).data?.status;
    check("Employee cannot approve their own permission", st === "pending", `${st} ${JSON.stringify(appr)}`);
    const { data: other } = await bibin.client.from("permission_requests").update({ reason: "hacked" }).eq("id", ids.permission).select("id");
    check("Bibin cannot edit Ajay's permission request", !other?.length);
  }

  console.log("\nFunctions (RPC)");
  {
    const month = `${today.slice(0, 7)}-01`;
    const { error: sal } = await ajay.client.rpc("calculate_salary", { p_employee: ajay.id, p_month: month });
    check("Employee cannot calculate salaries (not even their own)", Boolean(sal));
    const { error: salAnon } = await anon.rpc("calculate_salary", { p_employee: ajay.id, p_month: month });
    check("Anonymous cannot calculate salaries", Boolean(salAnon));
    for (const fn of ["check_task_reminders", "process_due_reminders", "check_bill_reminders", "announce_birthdays"]) {
      const { error } = await ajay.client.rpc(fn);
      check(`Employee cannot trigger scheduler job ${fn}()`, Boolean(error));
    }
    const { error: notify } = await ajay.client.rpc("notify_company_event", { p_event_id: ids.event, p_kind: "created" });
    check("Employee cannot send event notifications", Boolean(notify));
    const { error: verify } = await ajay.client.rpc("verify_bill_payment", { p_payment: ids.bill, p_approve: true, p_remarks: "" });
    check("Employee cannot verify bill payments", Boolean(verify));
    const { error: name } = await anon.rpc("profile_name", { p_id: ajay.id });
    check("Anonymous cannot look up staff names", Boolean(name));
    const { data: bdays } = await ajay.client.rpc("staff_birthdays");
    const keys = new Set((bdays ?? []).flatMap((b) => Object.keys(b)));
    check("Birthdays expose day/month only (no date of birth or year)", !keys.has("date_of_birth") && ![...keys].some((k) => /year|dob|age/i.test(k)), [...keys].join(","));
    const { data: dob } = await bibin.client.from("profiles").select("date_of_birth").eq("id", ajay.id);
    check("Employees cannot read another employee's date of birth", !dob?.length || dob.every((r) => r.date_of_birth === null || r.date_of_birth === undefined));
    const { error: perfAnon, data: perfAnonRows } = await anon.rpc("task_performance_counts");
    check("Anonymous cannot read performance counts", Boolean(perfAnon) || (perfAnonRows ?? []).length === 0);
  }

  // ------------------------------------------------------------- 3. routes
  console.log("\nRoute protection");
  {
    const pages = ["/salary", `/salary/${ajay.id}`, "/events", "/events/new", "/calendar", "/reminders", "/reminders/new",
      "/finance/bills", "/finance/bills/new", "/reports/performance", `/attendance/permissions/${ids.permission}`, `/tasks/${ids.task}`];
    const anonRes = await Promise.all(pages.map((p) => getPage(p)));
    const leaks = pages.filter((_, i) => !(anonRes[i].status === 307 && (anonRes[i].location ?? "").includes("/login")));
    check(`Signed-out visitors are sent to sign-in on all ${pages.length} new pages`, leaks.length === 0, leaks.join(", "));
    const exports = ["/reports/performance/export", "/reports/export", "/finance/export"];
    const exp = await Promise.all(exports.map((p) => getPage(p)));
    check("CSV exports refuse signed-out requests", exp.every((r) => r.status === 401 || (r.status === 307 && (r.location ?? "").includes("/login"))), exp.map((r) => r.status).join(","));

    const adminOnly = ["/salary", `/salary/${ajay.id}`, `/salary/${bibin.id}`, "/events/new", "/reminders/new", "/finance/bills/new", `/finance/bills/${ids.bill}/edit`, `/events/${ids.event}/edit`, "/settings"];
    const emp = await Promise.all(adminOnly.map((p) => getPage(p, ajay.cookie())));
    const open = adminOnly.filter((_, i) => !(emp[i].status === 404 || (emp[i].status === 307 && (emp[i].location ?? "").includes("/forbidden"))));
    check(`Employees are refused on all ${adminOnly.length} Management-only pages`, open.length === 0, open.map((p) => `${p}=${emp[adminOnly.indexOf(p)].status}`).join(", "));
    const other = await Promise.all([`/attendance/permissions/${ids.permission}`, `/finance/bills/${ids.bill}`, `/events/${ids.event}`, `/reminders/${ids.reminder}`, `/tasks/${ids.task}`].map((p) => getPage(p, bibin.cookie())));
    check("Bibin gets 'not found' for Ajay's permission, bill, event, reminder and task", other.every((r) => r.status === 404), other.map((r) => r.status).join(","));
    const own = await Promise.all([`/attendance/permissions/${ids.permission}`, `/finance/bills/${ids.bill}`, `/events/${ids.event}`, `/reminders/${ids.reminder}`, `/tasks/${ids.task}`].map((p) => getPage(p, ajay.cookie())));
    check("Ajay can open his own records", own.every((r) => r.status === 200), own.map((r) => r.status).join(","));
    const salPage = await getPage(`/salary/${ajay.id}`, admin.cookie());
    check("Management can open salary details", salPage.status === 200);
  }

  // ------------------------------------------------------------ 4. secrets
  console.log("\nSecrets");
  {
    const envText = existsSync(".env.local") ? readFileSync(".env.local", "utf8") : "";
    // Public settings (contact addresses, display names, versions, URLs) are not secrets.
    const notSecret = /(^NEXT_PUBLIC_|_SUBJECT$|_FROM$|_NAME$|_EMAIL$|_VERSION$|_LANG$|_CALENDAR_ID$|_URL$)/;
    const secretNames = envText.split(/\r?\n/).map((l) => l.match(/^([A-Z0-9_]+)=/)?.[1]).filter((n) => n && !notSecret.test(n));
    const secrets = secretNames.map((n) => [n, process.env[n] ?? ""]).filter(([, v]) => v.length >= 16);
    const dbPassword = (() => { try { return decodeURIComponent(new URL(process.env.SUPABASE_DB_URL).password); } catch { return ""; } })();
    if (dbPassword.length >= 8) secrets.push(["SUPABASE_DB_URL password", dbPassword]);
    console.log(`    (${secrets.length} server-side secret values compared; values are not printed)`);

    const walk = (dir) => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
    const isProd = existsSync(".next/BUILD_ID");
    check("Production build present (run after `pnpm build`)", isProd);
    const bundle = existsSync(".next/static") ? walk(".next/static").filter((f) => /\.(js|css|html|json|map)$/.test(f)) : [];
    const inBundle = [];
    for (const f of bundle) {
      const text = readFileSync(f, "utf8");
      for (const [n, v] of secrets) if (text.includes(v)) inBundle.push(n);
      if (text.includes("SUPABASE_SERVICE_ROLE_KEY")) inBundle.push("SUPABASE_SERVICE_ROLE_KEY (name)");
    }
    check(`Client bundle (${bundle.length} files) contains no server secret or service-role key`, bundle.length > 0 && inBundle.length === 0, [...new Set(inBundle)].join(", "));

    const loginHtml = (await getPage("/login")).html;
    check("Login page HTML contains no server secret", secrets.every(([, v]) => !loginHtml.includes(v)));

    const tracked = spawnSync("git", ["ls-files"], { encoding: "utf8" }).stdout.split("\n").filter(Boolean);
    check(".env.local is not tracked by git", !tracked.includes(".env.local") && tracked.every((f) => !/(^|\/)\.env(\.local|\.production)?$/.test(f)));
    const leaked = [];
    for (const f of tracked) {
      if (!existsSync(f) || statSync(f).size > 2_000_000) continue;
      const text = readFileSync(f, "utf8");
      for (const [n, v] of secrets) if (text.includes(v)) leaked.push(`${n} in ${f}`);
    }
    check(`No tracked file (${tracked.length}) contains a secret value`, leaked.length === 0, leaked.join("; "));
    const gi = readFileSync(".gitignore", "utf8");
    check(".gitignore excludes .env files", /^\.env\*?/m.test(gi) || gi.includes(".env.local"));
  }
} catch (e) {
  state.failed++;
  console.error(`\n✖ ${e.message}`);
} finally {
  const like = `${TAG}%`;
  const links = [];
  for (const [t, col, prefix] of [["company_events", "title", "/events/"], ["reminders", "title", "/reminders/"], ["bill_records", "bill_name", "/finance/bills/"], ["permission_requests", "reason", "/attendance/permissions/"]]) {
    const { data } = await service.from(t).select("id").like(col, like);
    links.push(...(data ?? []).map((r) => `${prefix}${r.id}`));
  }
  const { data: tasks } = await service.from("tasks").select("id").like("title", like);
  const tids = (tasks ?? []).map((t) => t.id);
  if (links.length) await service.from("notification_events").delete().in("link", links);
  if (tids.length) {
    await service.from("notification_events").delete().in("task_id", tids);
    await service.from("tasks").delete().in("id", tids);
  }
  await service.from("company_events").delete().like("title", like);
  await service.from("reminders").delete().like("title", like);
  await service.from("bill_records").delete().like("bill_name", like);
  await service.from("permission_requests").delete().like("reason", like);
  rmSync(tmp, { recursive: true, force: true });
  await Promise.all(sessions.map((s) => s.client.auth.signOut({ scope: "local" })));
  console.log(`\nTest data removed.\nResult: ${state.passed} passed, ${state.failed} failed`);
  process.exit(state.failed ? 1 : 0);
}

function addDays(d, n) {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}
