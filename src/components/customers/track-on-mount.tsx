"use client";

import { useEffect, useRef } from "react";
import { track, type TrackPayload } from "@/lib/track";

/** Logs one browsing event when it mounts (e.g. a product view). Renders nothing. */
export function TrackOnMount(props: TrackPayload) {
  const sent = useRef<string | null>(null);
  const key = JSON.stringify(props);
  useEffect(() => {
    if (sent.current === key) return;
    sent.current = key;
    track(JSON.parse(key) as TrackPayload);
  }, [key]);
  return null;
}
