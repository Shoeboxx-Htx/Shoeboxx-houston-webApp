"use client";

import { useEffect, useState } from "react";

/** The real end of the early-access window (never a fake timer). */
export function EarlyAccessCountdown({ until }: { until: string }) {
  const end = new Date(until).getTime();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, end - now);
  const m = Math.floor(left / 60000);
  const s = Math.floor((left % 60000) / 1000);
  const clock = new Date(end).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return (
    <span className="tabular-nums">
      {clock}
      {left > 0 ? ` (${m}:${String(s).padStart(2, "0")} left)` : " (ended)"}
    </span>
  );
}
