import type { RequestHandler } from "express";
import { authDatabase } from "../../config/mongodb.js";
import {
  getBdtPerUsd,
  getStripe,
  isStripeConfigured,
} from "../../config/stripe.js";

const fundingCollection = authDatabase.collection("funding_contributions");

const MIN_BDT_AMOUNT = 1;
const MAX_BDT_AMOUNT = 1_000_000;
const MAX_MESSAGE_LENGTH = 300;
// Stripe minimum charge is 0.50 USD (50 cents).
const MIN_USD_CENTS = 50;
const MAX_USD_CENTS = 99_999_999;

let indexSetupPromise: Promise<unknown> | null = null;

function ensureFundingIndexes() {
  if (!indexSetupPromise) {
    indexSetupPromise = fundingCollection
      .createIndexes([
        {
          key: { stripeSessionId: 1 },
          name: "stripeSessionId_unique",
          unique: true,
          sparse: true,
        },
      ])
      .catch((error) => {
        // Allow a later request to retry if index creation failed.
        indexSetupPromise = null;
        throw error;
      });
  }

  return indexSetupPromise;
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

interface FundingDocument {
  _id: { toString(): string };
  userId?: string;
  contributorName?: string;
  amount?: number;
  message?: string;
  createdAt?: Date;
  stripeSessionId?: string;
}

function serializeContribution(item: FundingDocument) {
  return {
    id: item._id.toString(),
    contributorName: item.contributorName || "REDORA Supporter",
    amount: Number(item.amount) || 0,
    message: item.message || "",
    createdAt: item.createdAt,
  };
}

async function getFundingSummary() {
  const [totals] = await fundingCollection
    .aggregate<{
      _id: null;
      totalAmount: number;
      totalContributions: number;
    }>([
      {
        $group: {
          _id: null,
          totalAmount: { $sum: "$amount" },
          totalContributions: { $sum: 1 },
        },
      },
    ])
    .toArray();

  const totalAmount = totals?.totalAmount ?? 0;
  const totalContributions = totals?.totalContributions ?? 0;

  return {
    totalAmount,
    totalContributions,
    averageContribution:
      totalContributions > 0
        ? Math.round(totalAmount / totalContributions)
        : 0,
  };
}

// GET /api/funding/stats (private: authenticated active users only)
export const getFundingStats: RequestHandler = async (_req, res) => {
  try {
    const summary = await getFundingSummary();

    const contributions = await fundingCollection
      .find(
        {},
        {
          projection: {
            contributorName: 1,
            amount: 1,
            message: 1,
            createdAt: 1,
          },
        },
      )
      .sort({ createdAt: -1 })
      .toArray();

    res.status(200).json({
      success: true,
      message: "Funding statistics retrieved successfully.",
      data: {
        ...summary,
        bdtPerUsd: getBdtPerUsd(),
        contributions: (contributions as FundingDocument[]).map(
          serializeContribution,
        ),
      },
    });
  } catch (error) {
    console.error("Get funding stats error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to load funding statistics.",
    });
  }
};

// POST /api/funding/checkout
// Creates a Stripe Checkout Session for a contribution and returns its URL.
export const createFundingCheckout: RequestHandler = async (req, res) => {
  try {
    const user = res.locals.user;

    if (!user?.id) {
      res.status(401).json({
        success: false,
        message: "Please log in to give fund.",
      });
      return;
    }

    if (!isStripeConfigured()) {
      res.status(503).json({
        success: false,
        message:
          "Online payment is not configured yet. Please try again later.",
      });
      return;
    }

    const { amount: rawAmount, message: rawMessage } = req.body as {
      amount?: unknown;
      message?: unknown;
    };

    const amount =
      typeof rawAmount === "number" ? rawAmount : Number(rawAmount);

    if (
      !Number.isFinite(amount) ||
      amount < MIN_BDT_AMOUNT ||
      amount > MAX_BDT_AMOUNT
    ) {
      res.status(400).json({
        success: false,
        message: `Contribution amount must be between ৳${MIN_BDT_AMOUNT} and ৳${MAX_BDT_AMOUNT.toLocaleString("en-US")}.`,
      });
      return;
    }

    if (
      rawMessage !== undefined &&
      (typeof rawMessage !== "string" ||
        rawMessage.trim().length > MAX_MESSAGE_LENGTH)
    ) {
      res.status(400).json({
        success: false,
        message: `Message must be ${MAX_MESSAGE_LENGTH} characters or fewer.`,
      });
      return;
    }

    const bdtPerUsd = getBdtPerUsd();
    const normalizedAmount = Math.round(amount * 100) / 100;
    const usdCents = Math.round((normalizedAmount / bdtPerUsd) * 100);

    if (usdCents < MIN_USD_CENTS) {
      const minimumBdt = Math.ceil(
        (MIN_USD_CENTS / 100) * bdtPerUsd,
      );
      res.status(400).json({
        success: false,
        message: `Minimum contribution is ৳${minimumBdt} (Stripe minimum charge is $0.50 USD).`,
      });
      return;
    }

    if (usdCents > MAX_USD_CENTS) {
      res.status(400).json({
        success: false,
        message: "Contribution amount exceeds the maximum online payment limit.",
      });
      return;
    }

    const message = typeof rawMessage === "string" ? rawMessage.trim() : "";
    const contributorName = user.name || "REDORA Supporter";
    const clientUrl = (
      process.env.CLIENT_URL || "http://localhost:3000"
    ).replace(/\/+$/, "");

    const stripe = getStripe();
    const checkoutSession = await stripe.checkout.sessions.create({
      mode: "payment",
      // Charge exactly in USD as shown in the Give Fund modal instead of
      // letting Stripe localize the presentment currency.
      adaptive_pricing: { enabled: false },
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: usdCents,
            product_data: {
              name: "REDORA Community Fund",
              description:
                "Contribution supporting REDORA blood donation operations",
            },
          },
        },
      ],
      ...(user.email ? { customer_email: user.email } : {}),
      metadata: {
        userId: String(user.id),
        contributorName,
        message,
        bdtAmount: normalizedAmount.toFixed(2),
        bdtPerUsd: String(bdtPerUsd),
        usdAmount: (usdCents / 100).toFixed(2),
      },
      success_url: `${clientUrl}/funding?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${clientUrl}/funding?payment=canceled`,
    });

    if (!checkoutSession.url) {
      res.status(502).json({
        success: false,
        message: "Stripe did not return a checkout URL. Please try again.",
      });
      return;
    }

    res.status(201).json({
      success: true,
      message: "Checkout session created successfully.",
      data: {
        sessionId: checkoutSession.id,
        url: checkoutSession.url,
        amount: normalizedAmount,
        usdAmount: usdCents / 100,
        currency: "usd",
        bdtPerUsd,
      },
    });
  } catch (error) {
    console.error("Create funding checkout error:", error);

    res.status(502).json({
      success: false,
      message: "Failed to start Stripe checkout. Please try again.",
    });
  }
};

// POST /api/funding/confirm
// Verifies a paid Stripe Checkout Session and records the contribution once.
export const confirmFundingCheckout: RequestHandler = async (req, res) => {
  try {
    const user = res.locals.user;

    if (!user?.id) {
      res.status(401).json({
        success: false,
        message: "Please log in to confirm your contribution.",
      });
      return;
    }

    if (!isStripeConfigured()) {
      res.status(503).json({
        success: false,
        message:
          "Online payment is not configured yet. Please try again later.",
      });
      return;
    }

    const { sessionId: rawSessionId } = req.body as { sessionId?: unknown };

    if (
      typeof rawSessionId !== "string" ||
      !rawSessionId.trim() ||
      !rawSessionId.startsWith("cs_")
    ) {
      res.status(400).json({
        success: false,
        message: "A valid Stripe checkout session ID is required.",
      });
      return;
    }

    const sessionId = rawSessionId.trim();

    await ensureFundingIndexes();

    // Idempotent: if this session was already recorded, return the entry.
    const existing = await fundingCollection.findOne<FundingDocument>({
      stripeSessionId: sessionId,
    });

    if (existing) {
      if (existing.userId !== user.id) {
        res.status(403).json({
          success: false,
          message: "This payment belongs to a different account.",
        });
        return;
      }

      res.status(200).json({
        success: true,
        message: "Contribution already recorded.",
        data: {
          alreadyRecorded: true,
          contribution: serializeContribution(existing),
        },
      });
      return;
    }

    const stripe = getStripe();
    const session = await stripe.checkout.sessions.retrieve(sessionId);

    if (session.mode !== "payment" || session.payment_status !== "paid") {
      res.status(400).json({
        success: false,
        message: "Payment has not been completed yet.",
      });
      return;
    }

    if (session.metadata?.userId !== String(user.id)) {
      res.status(403).json({
        success: false,
        message: "This payment does not belong to your account.",
      });
      return;
    }

    const amountFromMetadata = Number(session.metadata?.bdtAmount);
    const paidCurrency = (session.currency || "usd").toLowerCase();
    const paidAmount = session.amount_total ? session.amount_total / 100 : 0;
    const amount =
      Number.isFinite(amountFromMetadata) && amountFromMetadata > 0
        ? Math.round(amountFromMetadata * 100) / 100
        : paidCurrency === "usd"
          ? Math.round(paidAmount * getBdtPerUsd() * 100) / 100
          : Math.round(paidAmount * 100) / 100;

    if (amount <= 0) {
      res.status(400).json({
        success: false,
        message: "Payment amount could not be verified.",
      });
      return;
    }

    const paymentIntent = session.payment_intent;
    const stripePaymentIntentId =
      typeof paymentIntent === "string"
        ? paymentIntent
        : paymentIntent?.id ?? null;

    const doc = {
      userId: String(user.id),
      contributorName:
        session.metadata?.contributorName || user.name || "REDORA Supporter",
      amount,
      message: session.metadata?.message || "",
      stripeSessionId: session.id,
      stripePaymentIntentId,
      paidAmount,
      paidCurrency,
      createdAt: new Date(),
    };

    try {
      const result = await fundingCollection.insertOne(doc);

      res.status(201).json({
        success: true,
        message: "Contribution recorded successfully.",
        data: {
          alreadyRecorded: false,
          contribution: {
            id: result.insertedId.toString(),
            contributorName: doc.contributorName,
            amount: doc.amount,
            message: doc.message,
            createdAt: doc.createdAt,
          },
        },
      });
    } catch (error) {
      // Concurrent confirm requests: another request inserted it first.
      if (isDuplicateKeyError(error)) {
        const duplicate = await fundingCollection.findOne<FundingDocument>({
          stripeSessionId: sessionId,
        });

        if (duplicate) {
          res.status(200).json({
            success: true,
            message: "Contribution already recorded.",
            data: {
              alreadyRecorded: true,
              contribution: serializeContribution(duplicate),
            },
          });
          return;
        }
      }

      throw error;
    }
  } catch (error) {
    console.error("Confirm funding checkout error:", error);

    res.status(502).json({
      success: false,
      message: "Failed to verify your Stripe payment. Please try again.",
    });
  }
};
