import { Schema, model, models, type Model, type Types } from "mongoose";

export type ItemType = "login" | "note" | "card";

export interface IItem {
  _id: Types.ObjectId;
  vault: Types.ObjectId;
  type: ItemType;
  iv: string;
  ciphertext: string;
  version: number;
  author: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const itemSchema = new Schema<IItem>(
  {
    vault: {
      type: Schema.Types.ObjectId,
      ref: "Vault",
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ["login", "note", "card"],
      required: true,
    },
    iv: { type: String, required: true },
    ciphertext: { type: String, required: true },
    version: { type: Number, required: true, default: 1, min: 1 },
    author: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

itemSchema.index({ vault: 1, updatedAt: -1, _id: -1 });
itemSchema.index({ vault: 1, _id: -1 });
itemSchema.index({ vault: 1, type: 1, updatedAt: -1, _id: -1 });
itemSchema.index({ vault: 1, type: 1, _id: -1 });
itemSchema.index({ author: 1, createdAt: -1, _id: -1 });

export const Item: Model<IItem> =
  (models.Item as Model<IItem>) || model<IItem>("Item", itemSchema);
