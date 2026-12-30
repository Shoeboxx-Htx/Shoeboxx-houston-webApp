import "server-only";
import { headers } from "next/headers";
import type Stripe from "stripe";
import { getStripe } from "@/lib/stripe";
import { getCheckoutFlags, getSiteUrl } from "@/lib/env";
import { THREE_DS_THRESHOLD_USD } from "@/lib/constants";

type SessionParams = Stripe.Checkout.SessionCreateParams;

/** Stripe refuses the Terms checkbox until a Terms URL is saved in its Dashboard. */
export function isTermsUrlError(err: unknown): boolean {
  const e = err as { param?: unknown; message?: unknown } | null;
  return /consent_collection|terms_of_service|terms of service/i.test(`${e?.param ?? ""} ${e?.message ?? ""}`);
}

/**
 * Create a Checkout Session. If the Terms URL isn't set in Stripe yet, sell
 * without Stripe's checkbox instead of failing every checkout: "all sales
 * final" still shows above the Pay button, and Settings > Setup check tells
 * the owner to add the URL.
 */
export async function createCheckoutSession(params: SessionParams): Promise<Stripe.Checkout.Session> {
  const sessions = getStripe().checkout.sessions;
  try {
    return await sessions.create(params);
  } catch (err) {
    if (!params.consent_collection || !isTermsUrlError(err)) throw err;
    console.error("[checkout] no Terms URL in Stripe (Settings > Public details); selling without the checkbox");
    const { consent_collection: _consent, custom_text, ...rest } = params;
    void _consent;
    return sessions.create({ ...rest, ...(custom_text?.submit ? { custom_text: { submit: custom_text.submit } } : {}) });
  }
}

/**
 * Fraud and dispute protection shared by every Checkout Session (Payments &
 * Fraud plan): card-only payments, full billing address, a required Terms
 * checkbox, forced 3D Secure at or above the threshold, Stripe Tax when it's
 * set up, and the buyer's IP / browser saved as dispute evidence.
 */
export async function protectedCheckoutParams(opts: {
  amountUsd: number;
  submitMessage: string;
}): Promise<{
  params: Pick<
    SessionParams,
    | "payment_method_types"
    | "billing_address_collection"
    | "consent_collection"
    | "automatic_tax"
    | "payment_method_options"
    | "custom_text"
  >;
  evidenceMetadata: Record<string, string>;
  /** Stripe Tax is on: prices and shipping need a tax behavior. */
  automaticTax: boolean;
}> {
  const flags = getCheckoutFlags();
  const site = getSiteUrl();
  const h = await headers();
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim();
  const userAgent = (h.get("user-agent") ?? "").slice(0, 450);

  return {
    params: {
      // Card only (Apple Pay / Google Pay ride on card). Delayed methods such
      // as bank debits confirm days later, after the hold has lapsed.
      payment_method_types: ["card"],
      // Billing address = dispute evidence, and lets staff spot a shipping
      // address that doesn't match on high-value orders.
      billing_address_collection: "required",
      ...(flags.requireTerms
        ? { consent_collection: { terms_of_service: "required" as const } }
        : {}),
      ...(flags.automaticTax ? { automatic_tax: { enabled: true } } : {}),
      ...(opts.amountUsd >= THREE_DS_THRESHOLD_USD
        ? { payment_method_options: { card: { request_three_d_secure: "any" as const } } }
        : {}),
      custom_text: {
        submit: { message: opts.submitMessage },
        ...(flags.requireTerms
          ? {
              terms_of_service_acceptance: {
                message: `I agree to the [Terms of Sale](${site}/terms), including that all sales are final.`,
              },
            }
          : {}),
      },
    },
    evidenceMetadata: {
      ...(ip ? { client_ip: ip.slice(0, 100) } : {}),
      ...(userAgent ? { user_agent: userAgent } : {}),
    },
    automaticTax: flags.automaticTax,
  };
}
