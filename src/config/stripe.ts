import "dotenv/config";
import Stripe from "stripe";

let stripeClient: Stripe | null = null;

const DEFAULT_BDT_PER_USD = 120;

export function isStripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
}

// Lazily create the Stripe client so environment variables are always loaded
// before the SDK is initialised.
export function getStripe(): Stripe {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();

  if (!secretKey) {
    throw new Error("STRIPE_SECRET_KEY is not configured.");
  }

  if (!stripeClient) {
    stripeClient = new Stripe(secretKey);
  }

  return stripeClient;
}

// Fixed ledger conversion rate: how many BDT equal 1 USD for Stripe charges.
export function getBdtPerUsd(): number {
  const parsed = Number(process.env.BDT_PER_USD);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_BDT_PER_USD;
}
