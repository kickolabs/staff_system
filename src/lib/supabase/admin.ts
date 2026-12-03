import "server-only";

import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";
import { publicEnv } from "@/lib/env";

/**
 * Service-role client. BYPASSES Row Level Security.
 * Use only in server code AFTER verifying the caller is Super Admin
 * (e.g. creating auth users for new staff). Never import from client code.
 */
export function createAdminClient() {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured on the server.");
  }
  return createClient<Database>(publicEnv.supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
