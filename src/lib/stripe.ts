import "server-only";
import Stripe from "stripe";
import { getStripeEnv } from "@/lib/env";

let cached: Stripe | null = null;

/**
 * Server-only Stripe client. The API version is the one this SDK release was
 * built for (not the account default). Bounded waits: the SDK default of 80s
 * per try would leave a buyer or the daily check staring at a blank page.
 */
export function getStripe(): Stripe {
  if (cached) return cached;
  const { STRIPE_SECRET_KEY } = getStripeEnv();
  cached = new Stripe(STRIPE_SECRET_KEY, { typescript: true, timeout: 20_000, maxNetworkRetries: 1 });
  return cached;
}
