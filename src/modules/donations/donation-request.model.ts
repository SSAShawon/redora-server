
import mongoose, { Schema, type Document, type Model } from "mongoose";

export type DonationRequestStatus =
  | "pending"
  | "inprogress"
  | "done"
  | "canceled";

export interface IDonationRequest extends Document {
  requesterId: string;
  donorId?: string | null;

  recipientName: string;
  bloodGroup: string;

  district: string;
  upazila: string;

  hospitalName: string;
  fullAddress: string;

  donationDate: Date;
  donationTime: string;

  requestMessage: string;

  status: DonationRequestStatus;

  createdAt: Date;
  updatedAt: Date;
}

const donationRequestSchema = new Schema<IDonationRequest>(
  {
    requesterId: {
      type: String,
      required: true,
      index: true,
    },

    donorId: {
      type: String,
      default: null,
      index: true,
    },

    recipientName: {
      type: String,
      required: true,
      trim: true,
    },

    bloodGroup: {
      type: String,
      required: true,
      enum: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"],
    },

    district: {
      type: String,
      required: true,
      trim: true,
    },

    upazila: {
      type: String,
      required: true,
      trim: true,
    },

    hospitalName: {
      type: String,
      required: true,
      trim: true,
    },

    fullAddress: {
      type: String,
      required: true,
      trim: true,
    },

    donationDate: {
      type: Date,
      required: true,
    },

    donationTime: {
      type: String,
      required: true,
    },

    requestMessage: {
      type: String,
      required: true,
      trim: true,
    },

    status: {
      type: String,
      enum: ["pending", "inprogress", "done", "canceled"],
      default: "pending",
      index: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

const DonationRequest: Model<IDonationRequest> =
  mongoose.models.DonationRequest ||
  mongoose.model<IDonationRequest>(
    "DonationRequest",
    donationRequestSchema
  );

export default DonationRequest;
