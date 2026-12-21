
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

// All time buckets are calculated in Bangladesh time so "today" and "this
// month" line up with the community the dashboard is reporting on.
const DHAKA_TIME_ZONE = "Asia/Dhaka";
const DAY_MS = 24 * 60 * 60 * 1000;

interface RequestActivityPoint {
  key: string;
  label: string;
  fullLabel: string;
  count: number;
}

const dhakaDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: DHAKA_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function toDhakaDateKey(date: Date): string {
  // en-CA formats as YYYY-MM-DD.
  return dhakaDateFormatter.format(date);
}

function dateKeyToUtcDate(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function addUtcDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

function toUtcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function formatDayLabel(date: Date): string {
  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  });
}

function formatDayFullLabel(date: Date): string {
  return date.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function buildRequestActivity(createdDates: Date[], now: Date) {
  const todayUtc = dateKeyToUtcDate(toDhakaDateKey(now));
  const currentWeekStartUtc = addUtcDays(todayUtc, -todayUtc.getUTCDay());

  // Daily: the last 7 days, today included.
  const dailyKeys: string[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    dailyKeys.push(toUtcDateKey(addUtcDays(todayUtc, -offset)));
  }

  // Weekly: the last 8 weeks, current week included (weeks start on Sunday).
  const weeklyStarts: Date[] = [];
  for (let offset = 7; offset >= 0; offset -= 1) {
    weeklyStarts.push(addUtcDays(currentWeekStartUtc, -offset * 7));
  }

  // Monthly: the last 6 months, current month included.
  const monthlyStarts: Date[] = [];
  for (let offset = 5; offset >= 0; offset -= 1) {
    monthlyStarts.push(
      new Date(
        Date.UTC(
          todayUtc.getUTCFullYear(),
          todayUtc.getUTCMonth() - offset,
          1
        )
      )
    );
  }

  const dailyCounts = new Map(dailyKeys.map((key) => [key, 0]));
  const weeklyCounts = new Map(weeklyStarts.map((d) => [toUtcDateKey(d), 0]));
  const monthlyCounts = new Map(
    monthlyStarts.map((d) => [toUtcDateKey(d).slice(0, 7), 0])
  );

  for (const createdAt of createdDates) {
    const dayKey = toDhakaDateKey(createdAt);

    if (dailyCounts.has(dayKey)) {
      dailyCounts.set(dayKey, (dailyCounts.get(dayKey) ?? 0) + 1);
    }

    const dayUtc = dateKeyToUtcDate(dayKey);
    const weekKey = toUtcDateKey(
      addUtcDays(dayUtc, -dayUtc.getUTCDay())
    );

    if (weeklyCounts.has(weekKey)) {
      weeklyCounts.set(weekKey, (weeklyCounts.get(weekKey) ?? 0) + 1);
    }

    const monthKey = dayKey.slice(0, 7);

    if (monthlyCounts.has(monthKey)) {
      monthlyCounts.set(monthKey, (monthlyCounts.get(monthKey) ?? 0) + 1);
    }
  }

  const daily: RequestActivityPoint[] = dailyKeys.map((key) => {
    const date = dateKeyToUtcDate(key);
    return {
      key,
      label: formatDayLabel(date),
      fullLabel: formatDayFullLabel(date),
      count: dailyCounts.get(key) ?? 0,
    };
  });

  const weekly: RequestActivityPoint[] = weeklyStarts.map((date) => {
    const key = toUtcDateKey(date);
    return {
      key,
      label: formatDayLabel(date),
      fullLabel: `Week of ${formatDayFullLabel(date)}`,
      count: weeklyCounts.get(key) ?? 0,
    };
  });

  const monthly: RequestActivityPoint[] = monthlyStarts.map((date) => {
    const key = toUtcDateKey(date).slice(0, 7);
    return {
      key,
      label: date.toLocaleDateString("en-GB", {
        month: "short",
        timeZone: "UTC",
      }),
      fullLabel: date.toLocaleDateString("en-GB", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }),
      count: monthlyCounts.get(key) ?? 0,
    };
  });

  return { daily, weekly, monthly };
}

export const getAdminDashboardStats: RequestHandler = async (
  _req,
  res
) => {
  try {
    const usersCollection = authDatabase.collection("user");
    const fundingCollection = authDatabase.collection(
      "funding_contributions"
    );

    const now = new Date();
    // One month of headroom covers the 6-month window even across time zones.
    const activitySince = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 6, 1)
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
      activityRequests,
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

      DonationRequest.find({ createdAt: { $gte: activitySince } })
        .select("createdAt")
        .lean(),
    ]);

    const totalFunding = fundingTotals[0]?.totalAmount ?? 0;

    const requestActivity = buildRequestActivity(
      activityRequests.map((request) => request.createdAt),
      now
    );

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
        requestActivity,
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
