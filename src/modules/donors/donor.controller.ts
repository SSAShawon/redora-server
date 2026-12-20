import type { RequestHandler } from "express";
import type { Document, Filter } from "mongodb";
import { authDatabase } from "../../config/mongodb.js";

const VALID_BLOOD_GROUPS = [
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "O+",
  "O-",
];

// GET /api/donors - public active donor directory (no private fields)
export const getPublicDonors: RequestHandler = async (req, res) => {
  try {
    const bloodGroup =
      typeof req.query.bloodGroup === "string"
        ? req.query.bloodGroup.trim()
        : "";
    const district =
      typeof req.query.district === "string"
        ? req.query.district.trim()
        : "";
    const upazila =
      typeof req.query.upazila === "string"
        ? req.query.upazila.trim()
        : "";

    if (bloodGroup && !VALID_BLOOD_GROUPS.includes(bloodGroup)) {
      res.status(400).json({
        success: false,
        message: "Invalid blood group filter.",
      });
      return;
    }

    const filter: Filter<Document> = {
      role: "donor",
      status: { $ne: "blocked" },
      bloodGroup: { $exists: true, $nin: ["", null] },
      district: { $exists: true, $nin: ["", null] },
    };

    if (bloodGroup) filter.bloodGroup = bloodGroup;
    if (district) filter.district = district;
    if (upazila) filter.upazila = upazila;

    const donors = await authDatabase
      .collection("user")
      .find(filter)
      .project<{
        _id: unknown;
        name?: string;
        bloodGroup?: string;
        district?: string;
        upazila?: string;
      }>({
        name: 1,
        bloodGroup: 1,
        district: 1,
        upazila: 1,
      })
      .limit(100)
      .toArray();

    res.status(200).json({
      success: true,
      message: "Donors fetched successfully.",
      data: donors.map((donor) => ({
        id: String(donor._id),
        name: donor.name || "Anonymous Donor",
        bloodGroup: donor.bloodGroup || "",
        district: donor.district || "",
        upazila: donor.upazila || "",
      })),
    });
  } catch (error) {
    console.error("Get public donors error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch donors.",
    });
  }
};
