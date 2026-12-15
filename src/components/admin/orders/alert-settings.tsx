"use client";

import { useEffect, useState, useTransition } from "react";
import { Bell, BellOff, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { savePushSubscription, removePushSubscription, sendTestPush } from "@/lib/actions/push";
import { playChime } from "@/components/admin/orders/order-alerts";

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

type PushState = "unsupported" | "needs_install" | "off" | "on" | "denied" | "not_configured";

/**
 * Turn on alerts for this device: a test chime, and Web Push so orders arrive
 * even when the admin isn't open (installed app on iPhone, or any desktop
 * browser).
 */
export function AlertSettings({ vapidPublicKey }: { vapidPublicKey: string | null }) {
  const [state, setState] = useState<PushState>("off");
  const [pending, start] = useTransition();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let next: PushState;
      if (!vapidPublicKey) next = "not_configured";
      else if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
        const standalone = window.matchMedia("(display-mode: standalone)").matches;
        next = ios && !standalone ? "needs_install" : "unsupported";
      } else if (Notification.permission === "denied") next = "denied";
      else {
        const reg = await navigator.serviceWorker.getRegistration("/admin/");
        const sub = await reg?.pushManager.getSubscription();
        next = sub ? "on" : "off";
      }
      if (!cancelled) setState(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [vapidPublicKey]);

  const enable = () =>
    start(async () => {
      try {
        const perm = await Notification.requestPermission();
        if (perm !== "granted") {
          setState(perm === "denied" ? "denied" : "off");
          return;
        }
        const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/admin/" });
        await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey!),
        });
        const json = sub.toJSON();
        const res = await savePushSubscription({
          endpoint: json.endpoint ?? "",
          p256dh: json.keys?.p256dh ?? "",
          auth: json.keys?.auth ?? "",
          userAgent: navigator.userAgent.slice(0, 300),
        });
        if (!res.ok) throw new Error(res.message);
        setState("on");
        toast.success("Notifications are on for this device.");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Couldn't turn on notifications.");
      }
    });

  const disable = () =>
    start(async () => {
      const reg = await navigator.serviceWorker.getRegistration("/admin/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await removePushSubscription(sub.endpoint);
        await sub.unsubscribe();
      }
      setState("off");
    });

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border p-3 text-sm">
      <span className="mr-auto text-muted-foreground">
        New orders chime here live.
        {state === "needs_install" && " For alerts when the app is closed: tap Share → Add to Home Screen, open it from there, then turn on notifications."}
        {state === "denied" && " Notifications are blocked for this site in your browser settings."}
        {state === "not_configured" && " Push notifications need VAPID keys (see .env.example)."}
        {state === "unsupported" && " This browser can't do push notifications."}
      </span>
      <button type="button" onClick={() => playChime()} className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 hover:bg-secondary">
        <Volume2 className="size-4" /> Test sound
      </button>
      {state === "off" && (
        <button type="button" disabled={pending} onClick={enable} className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 font-medium text-primary-foreground disabled:opacity-50">
          <Bell className="size-4" /> Notify this device
        </button>
      )}
      {state === "on" && (
        <>
          <button
            type="button"
            disabled={pending}
            onClick={() => start(async () => { const r = await sendTestPush(); if (r.ok) toast.success(r.message ?? "Sent."); else toast.error(r.message ?? "Failed."); })}
            className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 hover:bg-secondary"
          >
            <Bell className="size-4" /> Send a test
          </button>
          <button type="button" disabled={pending} onClick={disable} className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-muted-foreground hover:bg-secondary">
            <BellOff className="size-4" /> Turn off
          </button>
        </>
      )}
    </div>
  );
}
