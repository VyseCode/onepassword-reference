import { Schema, model, models, type Model, type Types } from "mongoose";

export interface IItemVersion {
  _id: Types.ObjectId;
  item: Types.ObjectId;
  vault: Types.ObjectId;
  version: number;
  iv: string;
  ciphertext: string;
  changedBy: Types.ObjectId;
  createdAt: Date;
}

const itemVersionSchema = new Schema<IItemVersion>(
  {
    item: { type: Schema.Types.ObjectId, ref: "Item", required: true },
    vault: { type: Schema.Types.ObjectId, ref: "Vault", required: true },
    version: { type: Number, required: true, min: 1 },
    iv: { type: String, required: true },
    ciphertext: { type: String, required: true },
    changedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

itemVersionSchema.index({ item: 1, version: -1 }, { unique: true });
itemVersionSchema.index({ vault: 1, createdAt: -1 });

export const ItemVersion: Model<IItemVersion> =
  (models.ItemVersion as Model<IItemVersion>) ||
  model<IItemVersion>("ItemVersion", itemVersionSchema);
