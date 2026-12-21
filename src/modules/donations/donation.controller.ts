import type { RequestHandler } from "express";
import { ObjectId } from "mongodb";
import { authDatabase } from "../../config/mongodb.js";
import DonationRequest from "./donation-request.model.js";
const VALID_BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

type DonationStatus = "pending" | "inprogress" | "done" | "canceled";

const VALID_DONATION_STATUSES: DonationStatus[] = [
  "pending",
  "inprogress",
  "done",
  "canceled",
];

// Status changes allowed for admins and volunteers. Donors accept pending
// requests (pending -> inprogress) and can only move in-progress requests to
// done or canceled, so admin/volunteer transitions follow the same lifecycle.
const ALLOWED_STATUS_TRANSITIONS: Record<DonationStatus, DonationStatus[]> = {
  pending: ["canceled"],
  inprogress: ["done", "canceled", "pending"],
  done: ["pending"],
  canceled: ["pending"],
};

function validateStatusTransition(
  currentStatus: DonationStatus,
  nextStatus: DonationStatus,
): string | null {
  if (currentStatus === nextStatus) return null;

  if (!ALLOWED_STATUS_TRANSITIONS[currentStatus]?.includes(nextStatus)) {
    return `Donation status cannot be changed from "${currentStatus}" to "${nextStatus}".`;
  }

  return null;
}

// Create Donation Request
export const createDonationRequest: RequestHandler = async (req, res) => {
  try {
    const user = res.locals.user;

    if (!user?.id) {
      res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
      return;
    }

    const {
      recipientName,
      bloodGroup,
      district,
      upazila,
      hospitalName,
      fullAddress,
      donationDate,
      donationTime,
      requestMessage,
    } = req.body;

    const requiredFields = {
      recipientName,
      bloodGroup,
      district,
      upazila,
      hospitalName,
      fullAddress,
      donationDate,
      donationTime,
      requestMessage,
    };

    const missingFields = Object.entries(requiredFields)
      .filter(([, value]) => typeof value !== "string" || !value.trim())
      .map(([field]) => field);

    if (missingFields.length > 0) {
      res.status(400).json({
        success: false,
        message: "Please provide all required fields.",
        missingFields,
      });
      return;
    }

    if (!VALID_BLOOD_GROUPS.includes(bloodGroup)) {
      res.status(400).json({
        success: false,
        message: "Invalid blood group.",
      });
      return;
    }

    const parsedDate = new Date(`${donationDate}T00:00:00.000Z`);

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(donationDate) ||
      Number.isNaN(parsedDate.getTime()) ||
      parsedDate.toISOString().slice(0, 10) !== donationDate ||
      parsedDate < today
    ) {
      res.status(400).json({
        success: false,
        message: "Please provide a valid future or current donation date.",
      });
      return;
    }

    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(donationTime)) {
      res.status(400).json({
        success: false,
        message: "Invalid donation time. Use HH:mm format.",
      });
      return;
    }

    const createdRequest = await DonationRequest.create({
      requesterId: user.id,
      recipientName: recipientName.trim(),
      bloodGroup,
      district: district.trim(),
      upazila: upazila.trim(),
      hospitalName: hospitalName.trim(),
      fullAddress: fullAddress.trim(),
      donationDate: parsedDate,
      donationTime,
      requestMessage: requestMessage.trim(),
      status: "pending",
    });

    res.status(201).json({
      success: true,
      message: "Donation request created successfully.",
      data: {
        ...createdRequest.toObject(),
        requesterName: user.name,
      },
    });
  } catch (error) {
    console.error("Create donation request error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to create donation request.",
    });
  }
};

// Get Public Pending Donation Requests
export const getPublicDonationRequests: RequestHandler = async (req, res) => {
  try {
    const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
    const limit = Math.min(
      50,
      Math.max(1, Math.floor(Number(req.query.limit) || 6)),
    );

    const bloodGroup =
      typeof req.query.bloodGroup === "string"
        ? req.query.bloodGroup
        : undefined;

    const district =
      typeof req.query.district === "string"
        ? req.query.district.trim()
        : undefined;

    if (bloodGroup && !VALID_BLOOD_GROUPS.includes(bloodGroup)) {
      res.status(400).json({
        success: false,
        message: "Invalid blood group filter.",
      });
      return;
    }

    const filter: Record<string, unknown> = {
      status: "pending",
    };

    if (bloodGroup) {
      filter.bloodGroup = bloodGroup;
    }

    if (district) {
      filter.district = district;
    }

    const totalRequests = await DonationRequest.countDocuments(filter);

    const requests = await DonationRequest.find(filter)
      .select(
        "recipientName bloodGroup district upazila hospitalName fullAddress donationDate donationTime requestMessage status createdAt",
      )
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    const formattedRequests = requests.map((request) => ({
      ...request,
      id: request._id.toString(),
    }));

    res.status(200).json({
      success: true,
      message: "Donation requests fetched successfully.",
      data: formattedRequests,
      pagination: {
        currentPage: page,
        limit,
        totalRequests,
        totalPages: Math.ceil(totalRequests / limit),
      },
    });
  } catch (error) {
    console.error("Get donation requests error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch donation requests.",
    });
  }
};

// Get Public Donation Statistics
export const getPublicDonationStats: RequestHandler = async (_req, res) => {
  try {
    const [completedDonations, activeDonors] = await Promise.all([
      DonationRequest.countDocuments({ status: "done" }),
      authDatabase
        .collection("user")
        .countDocuments({ role: "donor", status: { $ne: "blocked" } }),
    ]);

    res.status(200).json({
      success: true,
      message: "Public donation statistics fetched successfully.",
      data: {
        livesSaved: completedDonations,
        registeredDonors: activeDonors,
        requestsFulfilled: completedDonations,
      },
    });
  } catch (error) {
    console.error("Get public donation stats error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch donation statistics.",
    });
  }
};

// Get Logged-in Donor's Own Donation Requests
export const getMyDonationRequests: RequestHandler = async (req, res) => {
  try {
    const user = res.locals.user;

    if (!user?.id) {
      res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
      return;
    }

    const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
    const limit = Math.min(
      50,
      Math.max(1, Math.floor(Number(req.query.limit) || 6)),
    );

    const validStatuses = ["pending", "inprogress", "done", "canceled"];

    const status =
      typeof req.query.status === "string" ? req.query.status : undefined;

    if (status && !validStatuses.includes(status)) {
      res.status(400).json({
        success: false,
        message: "Invalid donation request status.",
      });
      return;
    }

    const filter: Record<string, unknown> = {
      requesterId: user.id,
    };

    if (status) {
      filter.status = status;
    }

    const totalRequests = await DonationRequest.countDocuments(filter);

    const requests = await DonationRequest.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    // Collect accepted donor IDs.
    const donorIds = [
      ...new Set(
        requests
          .filter(
            (request) =>
              request.status === "inprogress" &&
              typeof request.donorId === "string" &&
              ObjectId.isValid(request.donorId),
          )
          .map((request) => request.donorId as string),
      ),
    ];

    // Fetch accepted donor information from Better Auth users.
    const donorUsers =
      donorIds.length > 0
        ? await authDatabase
            .collection("user")
            .find({
              _id: {
                $in: donorIds.map((id) => new ObjectId(id)),
              },
            })
            .project<{
              _id: ObjectId;
              name?: string;
              email?: string;
            }>({
              name: 1,
              email: 1,
            })
            .toArray()
        : [];

    const donorMap = new Map(
      donorUsers.map((donor) => [donor._id.toString(), donor]),
    );

    const formattedRequests = requests.map((request) => {
      const donor =
        request.status === "inprogress" && request.donorId
          ? donorMap.get(request.donorId)
          : undefined;

      return {
        ...request,
        id: request._id.toString(),
        requesterName: user.name,
        donorName: donor?.name || undefined,
        donorEmail: donor?.email || undefined,
      };
    });

    res.status(200).json({
      success: true,
      message: "Your donation requests fetched successfully.",
      data: formattedRequests,
      pagination: {
        currentPage: page,
        limit,
        totalRequests,
        totalPages: Math.ceil(totalRequests / limit),
      },
    });
  } catch (error) {
    console.error("Get my donation requests error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch your donation requests.",
    });
  }
};

// Get Single Donation Request Details
export const getDonationRequestById: RequestHandler = async (req, res) => {
  try {
    const id = req.params.id;
    const user = res.locals.user;

    if (typeof id !== "string" || !/^[0-9a-fA-F]{24}$/.test(id)) {
      res.status(400).json({
        success: false,
        message: "Invalid donation request ID.",
      });
      return;
    }

    if (!user) {
      res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
      return;
    }

    const request = await DonationRequest.findById(id).lean();

    if (!request) {
      res.status(404).json({
        success: false,
        message: "Donation request not found.",
      });
      return;
    }

    const isAdminOrVolunteer =
      user.role === "admin" || user.role === "volunteer";

    const isRequester = request.requesterId === user.id;
    const isAssignedDonor = request.donorId === user.id;
    const isActiveDonorViewingPending =
      user.role === "donor" &&
      user.status !== "blocked" &&
      request.status === "pending";

    if (
      !isAdminOrVolunteer &&
      !isRequester &&
      !isAssignedDonor &&
      !isActiveDonorViewingPending
    ) {
      res.status(403).json({
        success: false,
        message: "You are not allowed to view this donation request.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Donation request fetched successfully.",
      data: {
        ...request,
        id: request._id.toString(),
      },
    });
  } catch (error) {
    console.error("Get donation request details error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch donation request.",
    });
  }
};

// Update Own Donation Request
export const updateMyDonationRequest: RequestHandler = async (req, res) => {
  try {
    const user = res.locals.user;
    const id = req.params.id;

    if (typeof id !== "string" || !/^[0-9a-fA-F]{24}$/.test(id)) {
      res.status(400).json({
        success: false,
        message: "Invalid donation request ID.",
      });
      return;
    }

    const allowedFields = [
      "recipientName",
      "bloodGroup",
      "district",
      "upazila",
      "hospitalName",
      "fullAddress",
      "donationDate",
      "donationTime",
      "requestMessage",
    ];

    const updates: Record<string, unknown> = {};

    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        const value = req.body[field];

        if (typeof value !== "string" || !value.trim()) {
          res.status(400).json({
            success: false,
            message: `Invalid value for ${field}.`,
          });
          return;
        }

        updates[field] = value.trim();
      }
    }

    if (Object.keys(updates).length === 0) {
      res.status(400).json({
        success: false,
        message: "No valid fields provided for update.",
      });
      return;
    }

    if (
      updates.bloodGroup &&
      !VALID_BLOOD_GROUPS.includes(updates.bloodGroup as string)
    ) {
      res.status(400).json({
        success: false,
        message: "Invalid blood group.",
      });
      return;
    }

    if (updates.donationDate) {
      const dateValue = updates.donationDate as string;
      const parsedDate = new Date(`${dateValue}T00:00:00.000Z`);

      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);

      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(dateValue) ||
        Number.isNaN(parsedDate.getTime()) ||
        parsedDate.toISOString().slice(0, 10) !== dateValue ||
        parsedDate < today
      ) {
        res.status(400).json({
          success: false,
          message: "Invalid donation date. Past dates are not allowed.",
        });
        return;
      }

      updates.donationDate = parsedDate;
    }

    if (
      updates.donationTime &&
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(updates.donationTime as string)
    ) {
      res.status(400).json({
        success: false,
        message: "Invalid donation time. Use HH:mm format.",
      });
      return;
    }

    const updatedRequest = await DonationRequest.findOneAndUpdate(
      {
        _id: id,
        requesterId: user.id,
      },
      { $set: updates },
      {
        new: true,
        runValidators: true,
      },
    ).lean();

    if (!updatedRequest) {
      res.status(404).json({
        success: false,
        message: "Donation request not found or you do not own this request.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Donation request updated successfully.",
      data: {
        ...updatedRequest,
        id: updatedRequest._id.toString(),
      },
    });
  } catch (error) {
    console.error("Update donation request error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to update donation request.",
    });
  }
};

// Delete Own Donation Request
export const deleteMyDonationRequest: RequestHandler = async (req, res) => {
  try {
    const user = res.locals.user;
    const id = req.params.id;

    if (typeof id !== "string" || !/^[0-9a-fA-F]{24}$/.test(id)) {
      res.status(400).json({
        success: false,
        message: "Invalid donation request ID.",
      });
      return;
    }

    const deletedRequest = await DonationRequest.findOneAndDelete({
      _id: id,
      requesterId: user.id,
    });

    if (!deletedRequest) {
      res.status(404).json({
        success: false,
        message: "Donation request not found or you do not own this request.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Donation request deleted successfully.",
    });
  } catch (error) {
    console.error("Delete donation request error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to delete donation request.",
    });
  }
};

// Accept a Donation Request
export const acceptDonationRequest: RequestHandler = async (req, res) => {
  try {
    const user = res.locals.user;
    const id = req.params.id;

    if (typeof id !== "string" || !/^[0-9a-fA-F]{24}$/.test(id)) {
      res.status(400).json({
        success: false,
        message: "Invalid donation request ID.",
      });
      return;
    }

    const existingRequest = await DonationRequest.findById(id).lean();

    if (!existingRequest) {
      res.status(404).json({
        success: false,
        message: "Donation request not found.",
      });
      return;
    }

    if (existingRequest.requesterId === user.id) {
      res.status(403).json({
        success: false,
        message: "You cannot donate to your own request.",
      });
      return;
    }

    // Atomic update: Only one donor can accept a pending request.
    const acceptedRequest = await DonationRequest.findOneAndUpdate(
      {
        _id: id,
        status: "pending",
        donorId: null,
      },
      {
        $set: {
          status: "inprogress",
          donorId: user.id,
        },
      },
      {
        new: true,
        runValidators: true,
      },
    ).lean();

    if (!acceptedRequest) {
      res.status(409).json({
        success: false,
        message:
          "This donation request has already been accepted or is no longer available.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "You have successfully accepted this donation request.",
      data: {
        ...acceptedRequest,
        id: acceptedRequest._id.toString(),
      },
    });
  } catch (error) {
    console.error("Accept donation request error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to accept donation request.",
    });
  }
};

// Update Accepted Donation Status
export const updateAcceptedDonationStatus: RequestHandler = async (
  req,
  res,
) => {
  try {
    const user = res.locals.user;
    const id = req.params.id;
    const { status } = req.body;

    if (typeof id !== "string" || !/^[0-9a-fA-F]{24}$/.test(id)) {
      res.status(400).json({
        success: false,
        message: "Invalid donation request ID.",
      });
      return;
    }

    if (typeof status !== "string" || !["done", "canceled"].includes(status)) {
      res.status(400).json({
        success: false,
        message: "Status must be either done or canceled.",
      });
      return;
    }

    // The requester (donor dashboard) or the assigned donor (public request
    // page) can move an in-progress request to done or canceled.
    const updatedRequest = await DonationRequest.findOneAndUpdate(
      {
        _id: id,
        $or: [{ requesterId: user.id }, { donorId: user.id }],
        status: "inprogress",
      },
      {
        $set: { status },
      },
      {
        new: true,
        runValidators: true,
      },
    ).lean();

    if (!updatedRequest) {
      res.status(404).json({
        success: false,
        message:
          "Donation request not found, is no longer in progress, or you do not have access to update it.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: `Donation request marked as ${status}.`,
      data: {
        ...updatedRequest,
        id: updatedRequest._id.toString(),
      },
    });
  } catch (error) {
    console.error("Update accepted donation status error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to update donation status.",
    });
  }
};

// Get All Donation Requests (Admin & Volunteer)

export const getAllDonationRequests: RequestHandler = async (req, res) => {
  try {
    const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
    const limit = Math.min(
      50,
      Math.max(1, Math.floor(Number(req.query.limit) || 10)),
    );

    const validStatuses = ["pending", "inprogress", "done", "canceled"];

    const status =
      typeof req.query.status === "string" ? req.query.status : undefined;

    const bloodGroup =
      typeof req.query.bloodGroup === "string"
        ? req.query.bloodGroup
        : undefined;

    const district =
      typeof req.query.district === "string"
        ? req.query.district.trim()
        : undefined;

    if (status && !validStatuses.includes(status)) {
      res.status(400).json({
        success: false,
        message: "Invalid status filter.",
      });
      return;
    }

    if (bloodGroup && !VALID_BLOOD_GROUPS.includes(bloodGroup)) {
      res.status(400).json({
        success: false,
        message: "Invalid blood group filter.",
      });
      return;
    }

    const filter: Record<string, unknown> = {};

    if (status) filter.status = status;
    if (bloodGroup) filter.bloodGroup = bloodGroup;
    if (district) filter.district = district;

    const totalRequests = await DonationRequest.countDocuments(filter);

    const requests = await DonationRequest.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    // Collect requester and donor IDs.
    const userIds = [
      ...new Set(
        requests.flatMap((request) =>
          [request.requesterId, request.donorId].filter(
            (id): id is string =>
              typeof id === "string" &&
              id.length === 24 &&
              ObjectId.isValid(id),
          ),
        ),
      ),
    ];

    // Fetch corresponding Better Auth users.
    const users =
      userIds.length > 0
        ? await authDatabase
            .collection("user")
            .find({
              _id: {
                $in: userIds.map((id) => new ObjectId(id)),
              },
            })
            .project<{
              _id: ObjectId;
              name?: string;
              email?: string;
            }>({
              name: 1,
              email: 1,
            })
            .toArray()
        : [];

    const userMap = new Map(users.map((user) => [user._id.toString(), user]));

    const isAdmin = res.locals.user?.role === "admin";

    const formattedRequests = requests.map((request) => {
      const requesterId = String(request.requesterId ?? "");
      const donorId = String(request.donorId ?? "");

      const requester = userMap.get(requesterId);
      // Donor contact details are only exposed while a donation is in
      // progress, matching the donor-facing "My Donation Requests" payload.
      const donor =
        request.status === "inprogress" && donorId
          ? userMap.get(donorId)
          : undefined;

      return {
        ...request,
        id: request._id.toString(),
        requesterName: requester?.name || "Requester",
        requesterEmail: isAdmin ? requester?.email || "" : "",
        donorName: donor?.name || undefined,
        donorEmail: donor?.email || undefined,
      };
    });

    res.status(200).json({
      success: true,
      message: "All donation requests fetched successfully.",
      data: formattedRequests,
      pagination: {
        currentPage: page,
        limit,
        totalRequests,
        totalPages: Math.ceil(totalRequests / limit),
      },
    });
  } catch (error) {
    console.error("Get all donation requests error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch donation requests.",
    });
  }
};

// Admin: Update Any Donation Request

export const adminUpdateDonationRequest: RequestHandler = async (req, res) => {
  try {
    const id = req.params.id;

    if (typeof id !== "string" || !/^[0-9a-fA-F]{24}$/.test(id)) {
      res.status(400).json({
        success: false,
        message: "Invalid donation request ID.",
      });
      return;
    }

    const allowedFields = [
      "recipientName",
      "bloodGroup",
      "district",
      "upazila",
      "hospitalName",
      "fullAddress",
      "donationDate",
      "donationTime",
      "requestMessage",
      "status",
    ];

    const updates: Record<string, unknown> = {};

    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        const value = req.body[field];

        if (typeof value !== "string" || !value.trim()) {
          res.status(400).json({
            success: false,
            message: `Invalid value for ${field}.`,
          });
          return;
        }

        updates[field] = value.trim();
      }
    }

    if (Object.keys(updates).length === 0) {
      res.status(400).json({
        success: false,
        message: "No valid fields provided for update.",
      });
      return;
    }

    if (
      updates.bloodGroup &&
      !VALID_BLOOD_GROUPS.includes(updates.bloodGroup as string)
    ) {
      res.status(400).json({
        success: false,
        message: "Invalid blood group.",
      });
      return;
    }

    if (
      updates.status &&
      !VALID_DONATION_STATUSES.includes(updates.status as DonationStatus)
    ) {
      res.status(400).json({
        success: false,
        message: "Invalid donation request status.",
      });
      return;
    }

    if (updates.donationDate) {
      const dateValue = updates.donationDate as string;
      const parsedDate = new Date(`${dateValue}T00:00:00.000Z`);

      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(dateValue) ||
        Number.isNaN(parsedDate.getTime()) ||
        parsedDate.toISOString().slice(0, 10) !== dateValue
      ) {
        res.status(400).json({
          success: false,
          message: "Invalid donation date.",
        });
        return;
      }

      updates.donationDate = parsedDate;
    }

    if (
      updates.donationTime &&
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(updates.donationTime as string)
    ) {
      res.status(400).json({
        success: false,
        message: "Invalid donation time. Use HH:mm format.",
      });
      return;
    }

    if (updates.status) {
      const nextStatus = updates.status as DonationStatus;

      const existingRequest = await DonationRequest.findById(id)
        .select({ status: 1, donorId: 1 })
        .lean();

      if (!existingRequest) {
        res.status(404).json({
          success: false,
          message: "Donation request not found.",
        });
        return;
      }

      const currentStatus = existingRequest.status as DonationStatus;

      if (nextStatus !== currentStatus) {
        // In-progress requests must already have an assigned donor.
        if (nextStatus === "inprogress" && !existingRequest.donorId) {
          res.status(409).json({
            success: false,
            message:
              "A donor must accept this request before it can be marked in progress.",
          });
          return;
        }

        const transitionError = validateStatusTransition(
          currentStatus,
          nextStatus,
        );

        if (transitionError) {
          res.status(400).json({
            success: false,
            message: transitionError,
          });
          return;
        }
      }
    }

    // Reset donor assignment when returning to pending.
    if (updates.status === "pending") {
      updates.donorId = null;
    }

    // In-progress requests must already have an assigned donor.
    const filter: Record<string, unknown> = { _id: id };

    if (updates.status === "inprogress") {
      filter.donorId = {
        $exists: true,
        $nin: [null, ""],
      };
    }

    const updatedRequest = await DonationRequest.findOneAndUpdate(
      filter,
      { $set: updates },
      {
        new: true,
        runValidators: true,
      },
    ).lean();

    if (!updatedRequest) {
      res.status(409).json({
        success: false,
        message:
          updates.status === "inprogress"
            ? "A donor must accept this request before it can be marked in progress."
            : "Donation request not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Donation request updated successfully by Admin.",
      data: {
        ...updatedRequest,
        id: updatedRequest._id.toString(),
      },
    });
  } catch (error) {
    console.error("Admin update donation request error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to update donation request.",
    });
  }
};

// Admin: Delete Any Donation Request
export const adminDeleteDonationRequest: RequestHandler = async (req, res) => {
  try {
    const id = req.params.id;

    if (typeof id !== "string" || !/^[0-9a-fA-F]{24}$/.test(id)) {
      res.status(400).json({
        success: false,
        message: "Invalid donation request ID.",
      });
      return;
    }

    const deletedRequest = await DonationRequest.findByIdAndDelete(id);

    if (!deletedRequest) {
      res.status(404).json({
        success: false,
        message: "Donation request not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Donation request deleted successfully by Admin.",
    });
  } catch (error) {
    console.error("Admin delete donation request error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to delete donation request.",
    });
  }
};

// Volunteer: Update Donation Request Status

export const volunteerUpdateDonationStatus: RequestHandler = async (
  req,
  res,
) => {
  try {
    const id = req.params.id;
    const { status } = req.body;

    if (typeof id !== "string" || !/^[0-9a-fA-F]{24}$/.test(id)) {
      res.status(400).json({
        success: false,
        message: "Invalid donation request ID.",
      });
      return;
    }

    if (
      typeof status !== "string" ||
      !VALID_DONATION_STATUSES.includes(status as DonationStatus)
    ) {
      res.status(400).json({
        success: false,
        message: "Invalid donation request status.",
      });
      return;
    }

    const nextStatus = status as DonationStatus;

    const updates: Record<string, unknown> = { status: nextStatus };

    const existingRequest = await DonationRequest.findById(id)
      .select({ status: 1, donorId: 1 })
      .lean();

    if (!existingRequest) {
      res.status(404).json({
        success: false,
        message: "Donation request not found.",
      });
      return;
    }

    const currentStatus = existingRequest.status as DonationStatus;

    if (nextStatus !== currentStatus) {
      // A donor must already be assigned before in-progress status.
      if (nextStatus === "inprogress" && !existingRequest.donorId) {
        res.status(409).json({
          success: false,
          message:
            "A donor must accept this request before it can be marked in progress.",
        });
        return;
      }

      const transitionError = validateStatusTransition(
        currentStatus,
        nextStatus,
      );

      if (transitionError) {
        res.status(400).json({
          success: false,
          message: transitionError,
        });
        return;
      }
    }

    const filter: Record<string, unknown> = { _id: id };

    // A donor must already be assigned before in-progress status.
    if (nextStatus === "inprogress") {
      filter.donorId = {
        $exists: true,
        $nin: [null, ""],
      };
    }

    // Clear donor assignment when returning to pending.
    if (nextStatus === "pending") {
      updates.donorId = null;
    }

    const updatedRequest = await DonationRequest.findOneAndUpdate(
      filter,
      { $set: updates },
      {
        new: true,
        runValidators: true,
      },
    ).lean();

    if (!updatedRequest) {
      res.status(409).json({
        success: false,
        message:
          nextStatus === "inprogress"
            ? "A donor must accept this request before it can be marked in progress."
            : "Donation request not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Donation request status updated successfully.",
      data: {
        ...updatedRequest,
        id: updatedRequest._id.toString(),
      },
    });
  } catch (error) {
    console.error("Volunteer update donation status error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to update donation request status.",
    });
  }
};
