import type { RequestHandler } from "express";
import { authDatabase } from "../../config/mongodb.js";

const fundingCollection = authDatabase.collection("funding_contributions");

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

// GET /api/funding/stats
export const getFundingStats: RequestHandler = async (_req, res) => {
  try {
    const summary = await getFundingSummary();

    const recentContributions = await fundingCollection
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
      .limit(5)
      .toArray();

    res.status(200).json({
      success: true,
      message: "Funding statistics retrieved successfully.",
      data: {
        ...summary,
        recentContributions: recentContributions.map((item) => ({
          id: item._id.toString(),
          contributorName: item.contributorName || "REDORA Supporter",
          amount: item.amount,
          message: item.message || "",
          createdAt: item.createdAt,
        })),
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

// POST /api/funding
export const createFundingContribution: RequestHandler = async (req, res) => {
  try {
    const user = res.locals.user;

    if (!user?.id) {
      res.status(401).json({
        success: false,
        message: "Please log in to record a contribution.",
      });
      return;
    }

    const { amount: rawAmount, message: rawMessage } = req.body as {
      amount?: unknown;
      message?: unknown;
    };

    const amount =
      typeof rawAmount === "number" ? rawAmount : Number(rawAmount);

    if (!Number.isFinite(amount) || amount < 1 || amount > 1_000_000) {
      res.status(400).json({
        success: false,
        message: "Contribution amount must be between ৳1 and ৳1,000,000.",
      });
      return;
    }

    if (
      rawMessage !== undefined &&
      (typeof rawMessage !== "string" || rawMessage.trim().length > 300)
    ) {
      res.status(400).json({
        success: false,
        message: "Message must be 300 characters or fewer.",
      });
      return;
    }

    const normalizedAmount = Math.round(amount * 100) / 100;
    const message =
      typeof rawMessage === "string" ? rawMessage.trim() : "";

    const doc = {
      userId: user.id,
      contributorName: user.name || "REDORA Supporter",
      amount: normalizedAmount,
      message,
      createdAt: new Date(),
    };

    const result = await fundingCollection.insertOne(doc);

    res.status(201).json({
      success: true,
      message: "Contribution recorded successfully.",
      data: {
        id: result.insertedId.toString(),
        contributorName: doc.contributorName,
        amount: normalizedAmount,
        message,
        createdAt: doc.createdAt,
      },
    });
  } catch (error) {
    console.error("Create funding contribution error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to record your contribution.",
    });
  }
};
