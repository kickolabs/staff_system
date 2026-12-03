// =============================================================================
// MG-OCC · Management-owned data backup (plan §19 "Backups")
// -----------------------------------------------------------------------------
// Read-only export of every business table (and optionally all uploaded files)
// to backups/<timestamp>/ as gzip-compressed JSON. Complements Supabase's own
// server-side backups; keep copies somewhere Management controls.
//
//   pnpm db:backup            → tables only
//   pnpm db:backup --files    → tables + every file in the private buckets
//
// The output contains personal and financial data: store it securely and
// never commit it (backups/ is git-ignored).
// =============================================================================
import { createClient } from "@supabase/supabase-js";
import { mkdirSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("✖ NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env.local");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const withFiles = process.argv.includes("--files");

const TABLES = [
  "profiles", "roles", "permissions", "role_permissions", "org_settings",
  "tasks", "task_messages", "task_attachments", "task_activity_logs",
  "attendance", "attendance_events",
  "financial_records", "financial_attachments",
  "meetings", "meeting_participants", "meeting_notes", "meeting_attachments",
  "b2b_partners", "b2b_activity_logs", "b2b_attachments",
  "announcements", "announcement_targets", "announcement_reads",
  "notification_preferences", "notification_templates", "notification_events",
  "notifications", "notification_deliveries", "notification_provider_logs", "push_subscriptions",
  "audit_logs",
];
const BUCKETS = ["task-attachments", "financial-receipts", "meeting-documents", "b2b-documents", "avatars"];

const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const dir = join("backups", stamp);
mkdirSync(dir, { recursive: true });
const manifest = { created_at: new Date().toISOString(), supabase_project: new URL(url).host, tables: {}, files: {} };

async function fetchAll(table) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(table).select("*").range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

async function listAll(bucket, prefix = "") {
  const out = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await db.storage.from(bucket).list(prefix, { limit: 100, offset });
    if (error) throw new Error(`${bucket}/${prefix}: ${error.message}`);
    for (const item of data) {
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null) out.push(...(await listAll(bucket, path))); // folder
      else out.push({ path, size: item.metadata?.size ?? null });
    }
    if (data.length < 100) return out;
  }
}

let failed = false;
for (const t of TABLES) {
  try {
    const rows = await fetchAll(t);
    writeFileSync(join(dir, `${t}.json.gz`), gzipSync(JSON.stringify(rows)));
    manifest.tables[t] = rows.length;
    console.log(`✔ ${t.padEnd(28)} ${rows.length} rows`);
  } catch (e) {
    failed = true;
    console.error(`✖ ${e.message}`);
  }
}

for (const b of BUCKETS) {
  try {
    const objects = await listAll(b);
    manifest.files[b] = objects.length;
    if (withFiles) {
      for (const o of objects) {
        const { data, error } = await db.storage.from(b).download(o.path);
        if (error) throw new Error(`${b}/${o.path}: ${error.message}`);
        const target = join(dir, "files", b, ...o.path.split("/"));
        mkdirSync(join(target, ".."), { recursive: true });
        writeFileSync(target, Buffer.from(await data.arrayBuffer()));
      }
    }
    console.log(`✔ bucket ${b.padEnd(21)} ${objects.length} files${withFiles ? " (downloaded)" : " (listed – add --files to download)"}`);
  } catch (e) {
    failed = true;
    console.error(`✖ ${e.message}`);
  }
}

writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
console.log(`\nBackup written to ${dir}${failed ? " (WITH ERRORS – see above)" : ""}`);
process.exit(failed ? 1 : 0);
