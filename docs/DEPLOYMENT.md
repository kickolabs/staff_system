# MG-OCC – Deployment, operations and backup guide

Target: **https://staff.maverickghouse.com** (Vercel) with the existing Supabase project.
Owner of every account below: **Management – Maverick Ghouse** (plan §19).

> Nothing in this guide is "done" until you have done it and checked it.
> Each step ends with a **Check** you can verify yourself.

---

## 0. Accounts Management must own

| What | Where | Notes |
| --- | --- | --- |
| Source code | GitHub, **private** repository under a Management-owned account or organisation | Give developers access as collaborators; never transfer ownership |
| Database, auth, files | Supabase project (already in use) | Management is the project owner; add others as members only |
| Hosting | Vercel project under a Management account or team | Connected to the GitHub repository |
| Domain | Registrar / DNS provider of `maverickghouse.com` | Only one record is needed (see step 4) |
| WhatsApp (later) | Meta Business account + WhatsApp Business number | See step 7 |

---

## 1. Push the code to GitHub

The code is committed locally on the branch `mg-occ-v1`. Create an **empty private** repository on GitHub (no README, no .gitignore), then in this folder:

```bash
git remote add origin https://github.com/<management-account>/mg-occ.git
git push -u origin mg-occ-v1
# Make it the production branch:
git checkout -b main && git push -u origin main
```

`.env.local`, `backups/` and test screenshots are excluded by `.gitignore`. **Never commit `.env.local`.**

**Check:** the repository on GitHub shows `src/`, `supabase/migrations/` and `docs/`, and has **no** `.env.local` file.

---

## 2. Supabase production settings

In the Supabase dashboard for the project:

1. **Disable public sign-up (required).** Authentication → Sign In / Providers → turn **off** "Allow new users to sign up".
   Staff accounts are created by Management in MG-OCC (Staff Management), which keeps working with sign-up disabled.
   *(As of 3 Dec 2026 this is ON. The data is protected anyway, because accounts without a staff profile see nothing, but it should be off.)*
2. **URL configuration.** Authentication → URL Configuration:
   - Site URL: `https://staff.maverickghouse.com`
   - Redirect URLs: `https://staff.maverickghouse.com/**`
3. **Extensions.** Database → Extensions: `pg_cron` is enabled (already); enable **`pg_net`**.
4. **Migrations** are already applied (13 files in `supabase/migrations`). For future changes run `pnpm db:push` from a machine with `SUPABASE_DB_URL` in `.env.local`, **before** deploying code that needs them.
5. **Backups:** see step 9.

**Check:** run this in a terminal on this PC. It should print `disable_signup: true`.

```bash
node --env-file=.env.local -e "fetch(process.env.NEXT_PUBLIC_SUPABASE_URL+'/auth/v1/settings',{headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY}}).then(r=>r.json()).then(s=>console.log('disable_signup:',s.disable_signup))"
```

---

## 3. Create the Vercel project

1. Vercel → **Add New → Project → Import** the GitHub repository.
2. Framework: **Next.js** (detected). Build command and output: leave the defaults (`pnpm build`).
3. **Environment variables** (Production). Add these and nothing else:

| Variable | Value | Secret? |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | same as `.env.local` | no |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | same as `.env.local` | no (public, protected by RLS) |
| `NEXT_PUBLIC_SITE_URL` | `https://staff.maverickghouse.com` | no |
| `SUPABASE_SERVICE_ROLE_KEY` | same as `.env.local` | **yes** |
| `CRON_SECRET` | a new random value, see below | **yes** |

Generate `CRON_SECRET` once and keep it in a password manager (it's needed again in step 5):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

**Do not** add `SUPABASE_DB_URL` or any `SEED_*` values to Vercel; the app doesn't use them at runtime.
WhatsApp, Push, SMS and Email variables are added later (steps 7–8).

4. Deploy. `vercel.json` pins the servers to Tokyo (`hnd1`), next to the Supabase database, for fast pages.

**Check:** open the `*.vercel.app` address Vercel shows. You get the MG-OCC sign-in page, and Management can sign in.

---

## 4. Connect staff.maverickghouse.com

1. Vercel → Project → Settings → **Domains** → add `staff.maverickghouse.com`.
2. At your DNS provider, add the record Vercel shows. It's normally:

| Type | Name / Host | Value | TTL |
| --- | --- | --- | --- |
| CNAME | `staff` | `cname.vercel-dns.com` | Auto / 3600 |

Use the exact value Vercel displays if it differs. Don't change any other records (the main website stays as it is).
3. Wait until Vercel shows **Valid Configuration**. HTTPS certificates are issued automatically.

**Check:** `https://staff.maverickghouse.com` opens the sign-in page with a valid padlock, and the browser shows the MG icon.

---

## 5. Turn on scheduled notification delivery

In-app notifications work immediately. External channels (Push, WhatsApp, SMS, Email) are sent by a worker that must run every minute:

1. Supabase → SQL Editor → open `supabase/setup/schedule-delivery.sql`.
2. Replace `PASTE_THE_SAME_CRON_SECRET_AS_IN_VERCEL` with the **same** `CRON_SECRET` as in Vercel.
3. Run it. The secret is stored encrypted in Supabase Vault, not in the code.

**Check:** MG-OCC → Settings → Channels & delivery lists **notification delivery – every minute** as active. In the SQL Editor, `select status_code from net._http_response order by created desc limit 3;` shows `200`.

---

## 6. After-deployment checks

Sign in as each role on desktop **and** a phone:

- [ ] **Management:** dashboard cards open the right lists; Staff Management, Settings and Activity Monitor are available.
- [ ] **Ajay and Bibin:** each sees only their own tasks, attendance and finance; `/settings` shows "Access restricted".
- [ ] **Attendance:** Check-in shows the exact time; Management sees it in Daily view and in the bell.
- [ ] **Tasks:** create a task with a customer message; Management opens **View Customer Message**.
- [ ] **Reports:** Download CSV opens in Excel; Print preview → Save as PDF works.
- [ ] **Security headers:** at https://securityheaders.com, `staff.maverickghouse.com` scores A or better.
- [ ] **Search engines:** `https://staff.maverickghouse.com/robots.txt` shows `Disallow: /`.
- [ ] Delete any test records created during these checks.

Optional, automated: from this PC (it uses the service-role key in `.env.local`, creates temporary test data and removes it):

```bash
SMOKE_BASE_URL=https://staff.maverickghouse.com pnpm test:smoke
```

---

## 7. WhatsApp Business go-live (plan §15.2 / §15B)

WhatsApp messages are **queued, never faked**, until all of this is done:

1. **Provider:** WhatsApp Business **Cloud API** by Meta (official). Create or choose a Meta Business account, then a WhatsApp Business app at developers.facebook.com.
2. **Number:** add and verify the official MG-OCC WhatsApp Business number (not a personal number). Display name: *MG-OCC – Maverick Ghouse Operations Control Centre*.
3. **Credentials:** create a **System User** permanent access token with `whatsapp_business_messaging`. Note the **Phone number ID** and **WhatsApp Business Account ID**.
4. **Template:** in WhatsApp Manager create a **Utility** template, e.g. name `mgocc_alert`, language English, body:
   ```
   {{1}}

   {{2}}

   Open MG-OCC: {{3}}
   ```
   Wait until its status is **Approved**.
5. **Vercel environment variables:** `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID`, `WHATSAPP_TEMPLATE_NAME=mgocc_alert`, `WHATSAPP_TEMPLATE_LANG=en`, `WHATSAPP_APP_SECRET` (App → Settings → Basic), and `WHATSAPP_WEBHOOK_VERIFY_TOKEN` (any random value you choose). Then redeploy.
6. **Webhook:** in the Meta app, set Callback URL `https://staff.maverickghouse.com/api/webhooks/whatsapp`, Verify token = `WHATSAPP_WEBHOOK_VERIFY_TOKEN`, and subscribe to **messages**.
7. **Recipient:** MG-OCC → Settings → Notifications: enter the Super Admin WhatsApp number (e.g. `+919876543210`), tick WhatsApp, and save.
8. **Test:** Settings → Channels & delivery → **Send test notification**. The Delivery history should show **Sent**, then **Delivered**/**Read** once Meta confirms. The number is then shown as verified.

Until step 8 shows **Delivered**, treat WhatsApp as **not working**.

---

## 8. Optional channels

- **Browser / mobile push:** run `npx web-push generate-vapid-keys`, then add `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT=mailto:<management email>` in Vercel and redeploy. Then Settings → Notifications → **Enable push on this device**. On iPhone, first add MG-OCC to the Home Screen.
- **SMS (backup):** Twilio, with India DLT registration (entity and template). Set `SMS_PROVIDER=twilio`, `SMS_API_KEY=<AccountSID>:<AuthToken>` and `SMS_SENDER_ID`.
- **Email (backup):** Resend, with a verified sending domain. Set `EMAIL_PROVIDER=resend`, `EMAIL_API_KEY` and `EMAIL_FROM`.

---

## 9. Backups

1. **Supabase (server side):** on the **Pro** plan Supabase keeps daily backups (7 days). Add **Point-in-Time Recovery** for minute-level restore. The Free plan has no restorable backups, so upgrading is recommended before go-live.
2. **Management's own copy (weekly, and before any big change):**
   ```bash
   pnpm db:backup --files
   ```
   This writes every table and every uploaded file to `backups/<date>/` (read-only export). Copy that folder to encrypted storage that Management controls, then delete the local copy. It contains personal and financial data.
3. **Code:** GitHub keeps the full history, and Vercel keeps every deployment (instant rollback).
4. **Restore test:** at least once, restore a Supabase backup into a *new* project and sign in to confirm the backups really work.

---

## 10. Access control and revoking access (plan §19)

- **Staff leaving:** MG-OCC → Staff Management → **Deactivate**. This signs them out immediately, blocks sign-in and removes all data access; history is kept.
- **Developers or admins leaving:** remove them from GitHub, Vercel and Supabase (Members), then **rotate** the secrets they could see:
  - Supabase → API → **Reset `service_role` key** (and the anon key if needed), and update Vercel.
  - Generate a new `CRON_SECRET`, update Vercel, and re-run `schedule-delivery.sql`.
  - Supabase → Database → reset the database password (update your local `.env.local`).
  - Regenerate the WhatsApp token, VAPID keys and SMS/Email keys if they were configured.
- **Audit:** Settings → Audit log shows who changed what and when.

---

## 11. Releasing changes

1. Develop and test locally (`pnpm dev`, `pnpm test:all` with the dev server running).
2. If there's a database change: `pnpm db:push`, then `pnpm db:types`.
3. `pnpm typecheck && pnpm lint && pnpm build`.
4. Commit and push to `main`; Vercel deploys automatically. Pull requests get preview URLs.
5. **Rollback:** Vercel → Deployments → previous deployment → **Promote to Production**. Database migrations only move forward, so fix them with a new migration rather than undoing one.
