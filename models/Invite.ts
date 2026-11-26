import { Schema, model, models, type Model, type Types } from "mongoose";

export type InviteStatus = "pending" | "accepted" | "declined" | "revoked";

export interface IInvite {
  _id: Types.ObjectId;
  vault: Types.ObjectId;
  recipient: Types.ObjectId;
  invitedBy: Types.ObjectId;
  role: "editor" | "viewer";
  status: InviteStatus;
  iv: string;
  wrappedKey: string;
  ephemeralPublic: string;
  createdAt: Date;
  updatedAt: Date;
}

const inviteSchema = new Schema<IInvite>(
  {
    vault: { type: Schema.Types.ObjectId, ref: "Vault", required: true },
    recipient: { type: Schema.Types.ObjectId, ref: "User", required: true },
    invitedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    role: { type: String, enum: ["editor", "viewer"], required: true },
    status: {
      type: String,
      enum: ["pending", "accepted", "declined", "revoked"],
      default: "pending",
    },
    iv: { type: String, required: true },
    wrappedKey: { type: String, required: true },
    ephemeralPublic: { type: String, required: true },
  },
  { timestamps: true },
);

inviteSchema.index({ recipient: 1, status: 1, createdAt: -1, _id: -1 });
inviteSchema.index({ vault: 1, status: 1, createdAt: -1, _id: -1 });
inviteSchema.index(
  { vault: 1, recipient: 1 },
  { unique: true, partialFilterExpression: { status: "pending" } },
);

export const Invite: Model<IInvite> =
  (models.Invite as Model<IInvite>) || model<IInvite>("Invite", inviteSchema);
