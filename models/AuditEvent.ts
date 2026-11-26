import { Schema, model, models, type Model, type Types } from "mongoose";

export type AuditAction =
  | "auth.register"
  | "auth.login"
  | "auth.password_rotated"
  | "vault.created"
  | "vault.renamed"
  | "vault.deleted"
  | "vault.shared"
  | "vault.member_revoked"
  | "vault.left"
  | "item.created"
  | "item.updated"
  | "item.deleted"
  | "item.restored"
  | "invite.accepted"
  | "invite.declined"
  | "emergency.contact_set"
  | "emergency.contact_removed"
  | "emergency.requested"
  | "emergency.cancelled"
  | "emergency.access_claimed";

export interface IAuditEvent {
  _id: Types.ObjectId;
  actor: Types.ObjectId;
  action: AuditAction;
  vault?: Types.ObjectId;
  item?: Types.ObjectId;
  meta: Record<string, string | number>;
  createdAt: Date;
}

const auditSchema = new Schema<IAuditEvent>(
  {
    actor: { type: Schema.Types.ObjectId, ref: "User", required: true },
    action: { type: String, required: true },
    vault: { type: Schema.Types.ObjectId, ref: "Vault" },
    item: { type: Schema.Types.ObjectId, ref: "Item" },
    meta: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

auditSchema.index({ createdAt: -1, _id: -1 });
auditSchema.index({ vault: 1, createdAt: -1, _id: -1 });
auditSchema.index({ actor: 1, createdAt: -1, _id: -1 });

export const AuditEvent: Model<IAuditEvent> =
  (models.AuditEvent as Model<IAuditEvent>) ||
  model<IAuditEvent>("AuditEvent", auditSchema);
