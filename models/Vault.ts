import { Schema, model, models, type Model, type Types } from "mongoose";

export type VaultRole = "owner" | "editor" | "viewer";

export interface IMember {
  user: Types.ObjectId;
  role: VaultRole;
  addedAt: Date;
}

export interface IKeyWrap {
  user: Types.ObjectId;
  iv: string;
  ciphertext: string;
}

export interface IVault {
  _id: Types.ObjectId;
  owner: Types.ObjectId;
  name: string;
  members: IMember[];
  keyWraps: IKeyWrap[];
  createdAt: Date;
  updatedAt: Date;
}

const memberSchema = new Schema<IMember>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    role: {
      type: String,
      enum: ["owner", "editor", "viewer"],
      required: true,
    },
    addedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const keyWrapSchema = new Schema<IKeyWrap>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    iv: { type: String, required: true },
    ciphertext: { type: String, required: true },
  },
  { _id: false },
);

const vaultSchema = new Schema<IVault>(
  {
    owner: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    members: { type: [memberSchema], default: [] },
    keyWraps: { type: [keyWrapSchema], default: [] },
  },
  { timestamps: true },
);

vaultSchema.index({ owner: 1, name: 1 }, { unique: true });
vaultSchema.index({ "members.user": 1, updatedAt: -1, _id: -1 });
vaultSchema.index({ "members.user": 1, _id: -1 });
vaultSchema.index({ owner: 1, createdAt: -1, _id: -1 });
vaultSchema.index({ owner: 1, _id: -1 });

export const Vault: Model<IVault> =
  (models.Vault as Model<IVault>) || model<IVault>("Vault", vaultSchema);
