import { Schema, model, models, type Model, type Types } from "mongoose";

export type EmergencyStatus = "pending" | "available" | "cancelled" | "completed";

export interface IEmergencyRequest {
  _id: Types.ObjectId;
  owner: Types.ObjectId;
  contact: Types.ObjectId;
  status: EmergencyStatus;
  holdUntil: Date;
  createdAt: Date;
  updatedAt: Date;
}

const emergencyRequestSchema = new Schema<IEmergencyRequest>(
  {
    owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
    contact: { type: Schema.Types.ObjectId, ref: "User", required: true },
    status: {
      type: String,
      enum: ["pending", "available", "cancelled", "completed"],
      default: "pending",
    },
    holdUntil: { type: Date, required: true },
  },
  { timestamps: true },
);

emergencyRequestSchema.index({ owner: 1, status: 1, createdAt: -1, _id: -1 });
emergencyRequestSchema.index({ contact: 1, status: 1, createdAt: -1, _id: -1 });
emergencyRequestSchema.index(
  { owner: 1, contact: 1 },
  { unique: true, partialFilterExpression: { status: "pending" } },
);

export const EmergencyRequest: Model<IEmergencyRequest> =
  (models.EmergencyRequest as Model<IEmergencyRequest>) ||
  model<IEmergencyRequest>("EmergencyRequest", emergencyRequestSchema);
