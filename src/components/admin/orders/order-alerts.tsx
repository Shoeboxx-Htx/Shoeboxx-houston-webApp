"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

let audioCtx: AudioContext | null = null;

/** A short two-tone chime (no audio file needed). */
export function playChime() {
  try {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    [880, 1320].forEach((freq, i) => {
      const osc = audioCtx!.createOscillator();
      const gain = audioCtx!.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + i * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.4, now + i * 0.18 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.18 + 0.35);
      osc.connect(gain).connect(audioCtx!.destination);
      osc.start(now + i * 0.18);
      osc.stop(now + i * 0.18 + 0.4);
    });
  } catch {
    /* sound is best-effort */
  }
}

/**
 * Live order alerts on every admin page (staff who handle orders): Supabase
 * Realtime pushes new paid orders and paid holds the moment the webhook saves
 * them -> chime + toast + the page refreshes. Browsers only allow sound after
 * a tap, so the first tap anywhere in the admin unlocks it.
 */
export function OrderAlertsListener() {
  const router = useRouter();
  const seen = useRef(new Set<string>());

  useEffect(() => {
    const unlock = () => {
      try {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return;
        audioCtx = audioCtx ?? new Ctx();
        void audioCtx.resume();
      } catch {
        /* ignore */
      }
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    const alert = (key: string, title: string, description: string) => {
      if (seen.current.has(key)) return;
      seen.current.add(key);
      playChime();
      if ("vibrate" in navigator) navigator.vibrate?.([80, 60, 80]);
      toast.success(title, {
        description,
        duration: 15000,
        action: { label: "Open", onClick: () => router.push("/admin/orders") },
      });
      router.refresh();
    };

    const channel = supabase
      .channel("order-queue")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "orders" }, (payload) => {
        const o = payload.new as { id: string; payment_status?: string; fulfillment_method?: string; amount?: number };
        if (o.payment_status !== "paid") return;
        if (o.fulfillment_method === "in_store") {
          alert(o.id, "Paid at the counter", "Hand it over.");
          return;
        }
        alert(
          o.id,
          o.fulfillment_method === "pickup" ? "New pickup order" : "New order to ship",
          o.amount != null ? `$${Number(o.amount).toFixed(2)}` : "",
        );
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "unit_holds" }, (payload) => {
        const h = payload.new as { id: string; status?: string; deposit?: number };
        if (h.status !== "active" || !Number(h.deposit)) return;
        alert(h.id, "New paid hold", `Deposit $${Number(h.deposit).toFixed(2)}`);
      })
      .subscribe();

    // Realtime needs the signed-in session for RLS.
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      if (session?.access_token) void supabase.realtime.setAuth(session.access_token);
    });

    return () => {
      sub.subscription.unsubscribe();
      void supabase.removeChannel(channel);
    };
  }, [router]);

  return null;
}
