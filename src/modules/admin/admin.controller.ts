
import type { RequestHandler } from "express";
import { authDatabase } from "../../config/mongodb.js";
import DonationRequest from "../donations/donation-request.model.js";

const BLOOD_GROUPS = [
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "O+",
  "O-",
];

export const getAdminDashboardStats: RequestHandler = async (
  _req,
  res
) => {
  try {
    const usersCollection = authDatabase.collection("user");
    const fundingCollection = authDatabase.collection(
      "funding_contributions"
    );

    const [
      totalUsers,
      totalDonors,
      totalVolunteers,
      totalAdmins,
      totalRequests,
      statusCounts,
      bloodGroupCounts,
      recentRequests,
      fundingTotals,
    ] = await Promise.all([
      usersCollection.countDocuments(),
      usersCollection.countDocuments({ role: "donor" }),
      usersCollection.countDocuments({ role: "volunteer" }),
      usersCollection.countDocuments({ role: "admin" }),

      DonationRequest.countDocuments(),

      DonationRequest.aggregate<{
        _id: string;
        count: number;
      }>([
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
          },
        },
      ]),

      DonationRequest.aggregate<{
        _id: string;
        count: number;
      }>([
        {
          $group: {
            _id: "$bloodGroup",
            count: { $sum: 1 },
          },
        },
      ]),

      DonationRequest.find()
        .sort({ createdAt: -1 })
        .limit(5)
        .select(
          "recipientName bloodGroup district upazila donationDate status createdAt"
        )
        .lean(),

      fundingCollection
        .aggregate<{ _id: null; totalAmount: number }>([
          {
            $group: {
              _id: null,
              totalAmount: { $sum: "$amount" },
            },
          },
        ])
        .toArray(),
    ]);

    const totalFunding = fundingTotals[0]?.totalAmount ?? 0;

    const byStatus = {
      pending: 0,
      inprogress: 0,
      done: 0,
      canceled: 0,
    };

    for (const item of statusCounts) {
      if (item._id in byStatus) {
        byStatus[item._id as keyof typeof byStatus] = item.count;
      }
    }

    const byBloodGroup = BLOOD_GROUPS.map((group) => ({
      group,
      count:
        bloodGroupCounts.find((item) => item._id === group)?.count ?? 0,
    }));

    res.status(200).json({
      success: true,
      message: "Admin dashboard statistics retrieved successfully.",
      data: {
        totalUsers,
        totalDonors,
        totalVolunteers,
        totalAdmins,
        totalRequests,
        totalFunding,
        byStatus,
        byBloodGroup,
        recentRequests,
      },
    });
  } catch (error) {
    console.error("Admin dashboard statistics error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to load admin dashboard statistics.",
    });
  }
};
