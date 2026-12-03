"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

const INTERVAL_MS = 5 * 60 * 1000;

/**
 * Updates the user's "Last Active Time" (Employee Activity Monitor, §15A)
 * while MG-OCC is open and visible. Records portal activity only.
 */
export function ActivityHeartbeat() {
  useEffect(() => {
    const supabase = createClient();
    const beat = () => {
      if (document.visibilityState === "visible") void supabase.rpc("touch_last_active");
    };
    beat();
    const id = window.setInterval(beat, INTERVAL_MS);
    document.addEventListener("visibilitychange", beat);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", beat);
    };
  }, []);

  return null;
}
