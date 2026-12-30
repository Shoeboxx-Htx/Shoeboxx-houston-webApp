"use server";

import { z } from "zod";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/env";
import { RESERVATION_MINUTES } from "@/lib/constants";
import { createCheckoutSession, protectedCheckoutParams } from "@/lib/checkout-options";
import { pairTitle } from "@/lib/product-name";

type Result = { ok: true; url: string } | { ok: false; error: string };

const schema = z.object({ releaseId: z.string().uuid(), size: z.string().trim().min(1) });

/**
 * Pre-order checkout: pay in full now for an upcoming drop, pick up in store.
 * Not one-of-one, so no unit reservation — the paid pre-order is recorded from
 * the webhook.
 */
export async function createPreorderCheckoutAction(input: {
  releaseId: string;
  size: string;
}): Promise<Result> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const { releaseId, size } = parsed.data;

  const supabase = createSupabasePublicClient();
  const { data: release } = await supabase
    .from("releases_public")
    .select("id, brand, model, colorway, price, sizes, status, slug, image_url")
    .eq("id", releaseId)
    .maybeSingle();

  if (!release) return { ok: false, error: "This drop isn't available." };
  if (release.status === "closed") return { ok: false, error: "Pre-orders for this drop are closed." };
  if (!release.sizes.includes(size)) return { ok: false, error: "Pick an available size." };

  const server = await createSupabaseServerClient();
  const {
    data: { user },
  } = await server.auth.getUser();

  const site = getSiteUrl();
  const title = pairTitle(release);

  const protection = await protectedCheckoutParams({
    amountUsd: Number(release.price),
    submitMessage: "Pre-order — pay in full now, pick up in store when it drops. All sales final.",
  });

  try {
    const session = await createCheckoutSession({
      mode: "payment",
      ...protection.params,
      expires_at: Math.floor(Date.now() / 1000) + RESERVATION_MINUTES * 60,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: Math.round(Number(release.price) * 100),
            ...(protection.automaticTax ? { tax_behavior: "exclusive" as const } : {}),
            product_data: { name: `PRE-ORDER · ${title}`, description: `Size ${size} · in-store pickup` },
          },
        },
      ],
      phone_number_collection: { enabled: true },
      ...(user?.email ? { customer_email: user.email } : {}),
      metadata: {
        type: "preorder",
        release_id: release.id,
        size,
        customer_id: user?.id ?? "",
        ...protection.evidenceMetadata,
      },
      payment_intent_data: { metadata: { type: "preorder", release_id: release.id } },
      success_url: `${site}/account?preorder=1`,
      cancel_url: `${site}/drops/${release.slug}`,
    });
    if (!session.url) return { ok: false, error: "Could not start checkout." };
    return { ok: true, url: session.url };
  } catch (err) {
    console.error("[preorder] session create failed:", err);
    return { ok: false, error: "Payment could not be started. Try again." };
  }
}
