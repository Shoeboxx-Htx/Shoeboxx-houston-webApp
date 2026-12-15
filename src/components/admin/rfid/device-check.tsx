"use client";

import { useSyncExternalStore } from "react";
import { CheckCircle2, Info } from "lucide-react";
import { supportsSerial } from "@/lib/rfid/devices";

type Kind = "iphone" | "android" | "computer";

interface DeviceInfo {
  kind: Kind;
  fastLink: boolean;
}

const noop = () => () => {};

function detect(): string {
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac; touch points give it away.
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const kind: Kind = ios ? "iphone" : /Android/.test(ua) ? "android" : "computer";
  return JSON.stringify({ kind, fastLink: supportsSerial() } satisfies DeviceInfo);
}

/**
 * "What works on this device" for RFID, in plain words. Everything runs in
 * the browser: no app to install, nothing to wait on from an app store.
 */
export function DeviceCheck({ compact = false }: { compact?: boolean }) {
  const raw = useSyncExternalStore(noop, detect, () => "");
  if (!raw) return null;
  const d = JSON.parse(raw) as DeviceInfo;

  const lines: { ok: boolean; text: React.ReactNode }[] = [
    {
      ok: true,
      text: (
        <>
          <b>Keyboard mode works here.</b> Pair the reader over Bluetooth as a keyboard: each tag types into the scan
          box. Right for receiving, selling, look-ups and small counts.
        </>
      ),
    },
  ];
  if (d.fastLink) {
    lines.push({
      ok: true,
      text: (
        <>
          <b>Fast link works here.</b> Tap <b>Fast link</b> under the scan box and pick the reader
          {d.kind === "android" ? " (paired over Bluetooth)" : " (USB or Bluetooth)"}. Hundreds of tags a second: use
          this for full-store counts.
        </>
      ),
    });
  } else if (d.kind === "iphone") {
    lines.push({
      ok: false,
      text: (
        <>
          <b>Fast counts need another device.</b> Apple doesn&rsquo;t let iPhone or iPad browsers connect to a reader
          directly, so on this phone counts go at keyboard speed. For a full-store count, open this same page in Chrome
          on the MacBook, a Windows laptop or any Android phone. No app needed on any of them.
        </>
      ),
    });
  } else {
    lines.push({
      ok: false,
      text: (
        <>
          <b>Fast link isn&rsquo;t available in this browser.</b> Open this page in Chrome or Edge (Android phones need
          Chrome 137 or newer) to count at full speed.
        </>
      ),
    });
  }

  return (
    <div className={compact ? "space-y-1.5 text-xs" : "space-y-2 rounded-xl border border-border bg-card p-3 text-sm"}>
      {!compact && <p className="font-medium text-foreground">On this device</p>}
      {lines.map((l, i) => (
        <p key={i} className="flex gap-2 text-muted-foreground">
          {l.ok ? (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
          ) : (
            <Info className="mt-0.5 size-4 shrink-0 text-amber-600" />
          )}
          <span>{l.text}</span>
        </p>
      ))}
    </div>
  );
}
