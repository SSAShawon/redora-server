
import type { RequestHandler } from "express";
import { ObjectId, type Document } from "mongodb";
import { authDatabase } from "../../config/mongodb.js";

const usersCollection = authDatabase.collection("user");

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

// GET /api/profile
export const getMyProfile: RequestHandler = async (_req, res) => {
  try {
    const user = res.locals.user;

    if (!user?.id || !ObjectId.isValid(user.id) || user.id.length !== 24) {
      res.status(401).json({
        success: false,
        message: "Invalid user session.",
      });
      return;
    }

    const profile = await usersCollection.findOne(
      { _id: new ObjectId(user.id) },
      {
        projection: {
          name: 1,
          email: 1,
          image: 1,
          role: 1,
          status: 1,
          bloodGroup: 1,
          district: 1,
          upazila: 1,
        },
      }
    );

    if (!profile) {
      res.status(404).json({
        success: false,
        message: "Profile not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Profile retrieved successfully.",
      data: {
        id: String(profile._id),
        name: profile.name || "",
        email: profile.email || "",
        image: profile.image || "",
        role: profile.role || "donor",
        status: profile.status || "active",
        bloodGroup: profile.bloodGroup || "",
        district: profile.district || "",
        upazila: profile.upazila || "",
      },
    });
  } catch (error) {
    console.error("Get profile error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to retrieve profile.",
    });
  }
};

// PATCH /api/profile
export const updateMyProfile: RequestHandler = async (req, res) => {
  try {
    const user = res.locals.user;

    if (!user?.id || !ObjectId.isValid(user.id) || user.id.length !== 24) {
      res.status(401).json({
        success: false,
        message: "Invalid user session.",
      });
      return;
    }

    const {
      name,
      bloodGroup,
      district,
      upazila,
      image,
    } = req.body as {
      name?: string;
      bloodGroup?: string;
      district?: string;
      upazila?: string;
      image?: string;
    };

    if (
      typeof name !== "string" ||
      name.trim().length < 2 ||
      name.trim().length > 100
    ) {
      res.status(400).json({
        success: false,
        message: "Name must be between 2 and 100 characters.",
      });
      return;
    }

    if (
      typeof bloodGroup !== "string" ||
      !VALID_BLOOD_GROUPS.includes(bloodGroup)
    ) {
      res.status(400).json({
        success: false,
        message: "Please provide a valid blood group.",
      });
      return;
    }

    if (
      typeof district !== "string" ||
      !district.trim() ||
      district.trim().length > 100
    ) {
      res.status(400).json({
        success: false,
        message: "Please provide a valid district.",
      });
      return;
    }

    if (
      typeof upazila !== "string" ||
      !upazila.trim() ||
      upazila.trim().length > 100
    ) {
      res.status(400).json({
        success: false,
        message: "Please provide a valid upazila.",
      });
      return;
    }

    let normalizedImage: string | undefined;

    if (image !== undefined) {
      if (typeof image !== "string") {
        res.status(400).json({
          success: false,
          message: "Invalid avatar image.",
        });
        return;
      }

      const trimmedImage = image.trim();

      if (trimmedImage.length > 0) {
        const dataImagePattern =
          /^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/]+=*$/;
        const httpUrlPattern = /^https?:\/\/[^\s]+$/i;

        const isAllowedDataImage =
          dataImagePattern.test(trimmedImage) &&
          trimmedImage.length <= 1_500_000;
        const isAllowedUrl =
          httpUrlPattern.test(trimmedImage) && trimmedImage.length <= 2048;

        if (!isAllowedDataImage && !isAllowedUrl) {
          res.status(400).json({
            success: false,
            message:
              "Avatar must be a valid image under 1.5 MB or a valid image URL.",
          });
          return;
        }
      }

      normalizedImage = trimmedImage;
    }

    const updateFields: Record<string, unknown> = {
      name: name.trim(),
      bloodGroup,
      district: district.trim(),
      upazila: upazila.trim(),
      updatedAt: new Date(),
    };

    if (normalizedImage !== undefined) {
      updateFields.image = normalizedImage;
    }

    const result = await usersCollection.findOneAndUpdate(
      { _id: new ObjectId(user.id) },
      {
        $set: updateFields,
      },
      {
        returnDocument: "after",
        projection: {
          name: 1,
          email: 1,
          image: 1,
          role: 1,
          status: 1,
          bloodGroup: 1,
          district: 1,
          upazila: 1,
        },
      }
    );

    const updatedProfile = result;

    if (!updatedProfile) {
      res.status(404).json({
        success: false,
        message: "Profile not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Profile updated successfully.",
      data: {
        id: String(updatedProfile._id),
        name: updatedProfile.name || "",
        email: updatedProfile.email || "",
        image: updatedProfile.image || "",
        role: updatedProfile.role || "donor",
        status: updatedProfile.status || "active",
        bloodGroup: updatedProfile.bloodGroup || "",
        district: updatedProfile.district || "",
        upazila: updatedProfile.upazila || "",
      },
    });
  } catch (error) {
    console.error("Update profile error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to update profile.",
    });
  }
};
