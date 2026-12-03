/**
 * fetch wrapper for Supabase clients: retries requests that failed at the
 * NETWORK level (TypeError "fetch failed": dropped/reset connection, no HTTP
 * response at all). Seen intermittently between the server and Supabase.
 *
 * Only SAFE requests are retried, so nothing is ever written twice:
 *   - GET / HEAD (reads)
 *   - POST to read-only database functions listed below
 * HTTP error responses (4xx/5xx) are never retried – they are real answers.
 */
const READ_ONLY_RPC = /\/rest\/v1\/rpc\/(staff_directory|org_today|task_status_counts|finance_status_counts|scheduled_jobs_status|is_super_admin)(\?|$)/;
const DELAYS_MS = [150, 500];

function isRetryable(input: RequestInfo | URL, init?: RequestInit) {
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  if (method === "GET" || method === "HEAD") return true;
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  return method === "POST" && READ_ONLY_RPC.test(url);
}

export const fetchWithRetry: typeof fetch = async (input, init) => {
  const retryable = isRetryable(input, init);
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetch(input, init);
    } catch (error) {
      const network = error instanceof TypeError; // undici: "fetch failed"
      const aborted = init?.signal?.aborted;
      if (!network || aborted || !retryable || attempt >= DELAYS_MS.length) throw error;
      await new Promise((r) => setTimeout(r, DELAYS_MS[attempt]));
    }
  }
};
