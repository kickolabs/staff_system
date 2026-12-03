"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BellRing, BellOff, Loader2, Play, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { removePushSubscription, runDeliveryNow, savePushSubscription, sendTestNotification } from "@/app/(app)/settings/delivery-actions";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/**
 * Enables Web Push on THIS device (plan §15.11). Asks for permission only
 * when the person clicks – never automatically.
 */
export function PushToggle({ vapidPublicKey }: { vapidPublicKey: string | null }) {
  const router = useRouter();
  const [support, setSupport] = useState<"checking" | "unsupported" | "denied" | "ready">("checking");
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return setSupport("unsupported");
      if (Notification.permission === "denied") return setSupport("denied");
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = await reg?.pushManager.getSubscription();
      setEndpoint(sub?.endpoint ?? null);
      setSupport("ready");
    })().catch(() => setSupport("unsupported"));
  }, []);

  if (!vapidPublicKey) return <p className="text-xs text-muted-foreground">Push is not connected on the server yet (VAPID keys missing).</p>;
  if (support === "checking") return null;
  if (support === "unsupported") return <p className="text-xs text-muted-foreground">This browser does not support push notifications. On iPhone, add MG-OCC to the Home Screen first.</p>;
  if (support === "denied") return <p className="text-xs text-status-pending">Notifications are blocked for this site in the browser settings.</p>;

  async function enable() {
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        toast.error("Permission was not granted.");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidPublicKey!) });
      const res = await savePushSubscription(sub.toJSON(), navigator.userAgent);
      if (res.ok) {
        setEndpoint(sub.endpoint);
        toast.success(res.message ?? "Enabled");
        router.refresh();
      } else toast.error(res.error);
    } catch (e) {
      toast.error(`Could not enable push: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await removePushSubscription(sub.endpoint);
      await sub.unsubscribe();
    }
    setEndpoint(null);
    setBusy(false);
    toast.success("Push notifications turned off on this device");
    router.refresh();
  }

  return endpoint ? (
    <Button type="button" size="sm" variant="outline" disabled={busy} onClick={disable}>
      {busy ? <Loader2 className="animate-spin" /> : <BellOff />} Turn off push on this device
    </Button>
  ) : (
    <Button type="button" size="sm" variant="outline" disabled={busy} onClick={enable}>
      {busy ? <Loader2 className="animate-spin" /> : <BellRing />} Enable push on this device
    </Button>
  );
}

export function DeliveryButtons() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [which, setWhich] = useState<string | null>(null);
  const run = (name: string, fn: typeof sendTestNotification) => {
    setWhich(name);
    start(async () => {
      const res = await fn();
      setWhich(null);
      if (res.ok) toast.success(res.message ?? "Done");
      else toast.error(res.error);
      router.refresh();
    });
  };
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" disabled={pending} onClick={() => run("test", sendTestNotification)} className="bg-brand-gradient text-white hover:opacity-95">
        {which === "test" ? <Loader2 className="animate-spin" /> : <Send />} Send test notification
      </Button>
      <Button size="sm" variant="outline" disabled={pending} onClick={() => run("run", runDeliveryNow)}>
        {which === "run" ? <Loader2 className="animate-spin" /> : <Play />} Run delivery now
      </Button>
    </div>
  );
}
