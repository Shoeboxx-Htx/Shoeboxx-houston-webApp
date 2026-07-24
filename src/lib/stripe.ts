import "server-only";
import Stripe from "stripe";
import { getStripeEnv } from "@/lib/env";

let cached: Stripe | null = null;

/** Server-only Stripe client. Uses the account's default API version. */
export function getStripe(): Stripe {
  if (cached) return cached;
  const { STRIPE_SECRET_KEY } = getStripeEnv();
  cached = new Stripe(STRIPE_SECRET_KEY, { typescript: true });
  return cached;
}
