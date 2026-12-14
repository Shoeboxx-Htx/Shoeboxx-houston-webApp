"use client";

import type { ClientEventType } from "@/lib/constants";

export interface TrackPayload {
  type: ClientEventType;
  productId?: string;
  unitId?: string;
  size?: string;
  brand?: string;
  query?: string;
  results?: number;
}

/** Fire-and-forget browsing signal (see /api/events). Never throws. */
export function track(p: TrackPayload): void {
  try {
    void fetch("/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(p),
      keepalive: true,
      credentials: "same-origin",
    }).catch(() => {});
  } catch {
    /* ignore */
  }
}
