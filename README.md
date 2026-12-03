# MG-OCC – Maverick Ghouse Operations Control Centre

Internal staff portal for Maverick Ghouse (Education Immigration and Legal Consultancy Services).
Target URL: **https://staff.maverickghouse.com**. The full specification is in [plan.md](plan.md).

## Stack

| Layer    | Technology                                                                         |
| -------- | ---------------------------------------------------------------------------------- |
| Frontend | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, shadcn/ui (Base UI), Framer Motion, Lucide |
| Backend  | Supabase: Auth, PostgreSQL with Row Level Security, Storage, Realtime, pg_cron      |
| Hosting  | Vercel (web) + Supabase (backend)                                                  |
| Tooling  | pnpm, Supabase CLI (dev dependency), ESLint                                        |

## First-time setup

1. **Environment.** Copy `.env.example` to `.env.local` and fill in the Supabase values
   (Dashboard → Project Settings → API and → Database → Connection string, using the URI for the *Session pooler*).
   Never commit `.env.local`.
2. **Enable pg_cron** (Dashboard → Database → Extensions). This powers the missing-attendance alerts.
3. **Apply the database migrations:** `pnpm db:push`
4. **Regenerate the database types:** `pnpm db:types`
5. **Create the three initial accounts** (Management, Ajay, Bibin). Fill in the `SEED_*` lines in `.env.local`, then run
   `pnpm setup:users`
6. **Run the access tests against the real database:** `pnpm test:rls`
7. **Remove the `SEED_*_PASSWORD` lines** from `.env.local`.
8. **Start the app:** `pnpm dev`, then open http://localhost:3000

## Scripts

| Command            | Purpose                                                          |
| ------------------ | ---------------------------------------------------------------- |
| `pnpm dev`         | Development server                                               |
| `pnpm build`       | Production build                                                 |
| `pnpm typecheck`   | TypeScript check                                                 |
| `pnpm lint`        | ESLint                                                           |
| `pnpm db:push`     | Apply `supabase/migrations` to the database in `SUPABASE_DB_URL` |
| `pnpm db:backup`   | Read-only export of all tables (add `--files` for uploads) to `backups/` |
| `pnpm db:types`    | Regenerate `src/lib/types/database.ts` from the live schema      |
| `pnpm setup:users` | Create the initial Management, Ajay and Bibin accounts (idempotent) |
| `pnpm test:rls`    | Role-based access tests (creates and cleans up `[RLS-TEST]` rows) |
| `pnpm test:smoke`  | Renders pages as each role against the running dev server (no passwords needed) |
| `pnpm test:tasks`  | Task module: creation, statuses, messages, filters, search, attachments, isolation |
| `pnpm test:attendance` | Attendance: sequence rules, server timestamps, display, verification lock, missing-attendance alerts |
| `pnpm test:finance` | Financial records: submit/review cycle, no-delete, receipts, filters, CSV export |
| `pnpm test:phase8` | Meetings (invites, notes, cancel, documents) and B2B partners (assignment, follow-ups, history) |
| `pnpm test:phase9` | Staff accounts (create, deactivate, reactivate), news, notification centre, activity monitor, settings |
| `pnpm test:reports` | Reports: every count checked against the database, periods, isolation, CSV, print preview |
| `pnpm test:delivery` | Delivery engine with fake providers: send, retry, fallback, webhooks, duplicates, number change |
| `pnpm test:ui`     | Headless browser: every page × 3 roles × phone/tablet/desktop, real form submissions |
| `pnpm test:all`    | All of the above (dev server must be running)                    |

Test scripts sign in through one-time magic-link tokens created with the service-role key. No passwords are needed and no emails are sent. Scripts sign out with `scope: "local"`, so people using the app aren't logged out by a test run.

> Don't run `pnpm build` while `pnpm dev` is running: both use `.next`, and the dev server breaks.

## Security model

- **Roles:** `super_admin` (Management) and `employee` (Ajay, Bibin and any future staff).
  Employees are isolated from each other by row ownership, so Ajay can never read Bibin's records and Bibin can never read Ajay's.
- **Enforced in the database:**
  - Row Level Security is enabled on every table.
  - Guard triggers enforce field-level rules. For example, employees can't change their role, reassign tasks,
    approve their own expenses or edit attendance.
  - Hiding buttons in the UI is never the only protection.
- **Attendance** can only be recorded through the `record_attendance()` function. It uses the database clock in the
  organisation's timezone (default Asia/Kolkata) and enforces the order Check-in → Lunch Out → Lunch In → Check-out.
- **Financial records** have no DELETE policy, so nobody can delete them.
- **Audit:** every change to a business table is written to `audit_logs`.
- **Secrets:** the service-role key and notification provider credentials are server-only environment variables,
  never stored in the database or sent to the browser.
- **Files** go to private Storage buckets with type and size limits. Access to a file follows access to its parent record.

## Project layout

```
supabase/migrations/   Database schema, RLS, triggers, notification system, storage
scripts/               Account setup, RLS tests, database helpers
src/app/login          Sign-in (server action, zod validation)
src/app/(app)/         Authenticated area (server-checked session)
src/components/layout  App shell: sidebar, top bar, notification bell, profile menu
src/lib/               Supabase clients, auth guards, navigation, formatting, types
```

## Implementation status

| Phase | Scope                                 | Status                                                    |
| ----- | ------------------------------------- | --------------------------------------------------------- |
| 1     | Audit and foundation                  | Done                                                      |
| 2     | Design system, authentication, layout | Done                                                      |
| 3     | Database, RLS, security               | Done (50/50 access tests)                                 |
| 4     | Dashboards (Management, Ajay, Bibin)  | Done (32/32 smoke checks)                                 |
| 5     | Task management                       | Done (66/66 task tests)                                   |
| 6     | Attendance                            | Done (48/48 attendance tests; pg_cron monitor verified)   |
| 7     | Financial records                     | Done (40/40 finance tests)                                |
| 8     | Meetings & B2B partners               | Done (56/56 Phase 8 tests)                                |
| 9     | Staff management, news, notification centre, activity monitor, profile, settings | Done (51/51 Phase 9 tests) |
| 10    | Reports (6 periods, counts, details, CSV, print, print preview) | Done (36/36 report tests) |
| 11    | Notification delivery engine + full testing (browser, mobile, roles, errors) | Done (delivery 43/43, browser 99/99) |
| 12    | Deployment preparation (hardening, icons, scheduler, backups, guide) | Prepared – follow [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md); go-live steps need Management accounts |
