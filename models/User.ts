import { Schema, model, models, type Model, type Types } from "mongoose";

export interface IKeyMaterial {
  salt: string;
  iterations: number;
  accountKeyIv: string;
  accountKeyEncrypted: string;
  privateKeyIv: string;
  privateKeyEncrypted: string;
  publicKey: string;
  verifierIv: string;
  verifierCiphertext: string;
}

export interface IEmergencyContact {
  userId: Types.ObjectId;
  iv: string;
  wrappedKey: string;
  ephemeralPublic: string;
  createdAt: Date;
}

export interface IUser {
  _id: Types.ObjectId;
  name: string;
  email: string;
  password: string;
  keyMaterial: IKeyMaterial;
  emergencyContact?: IEmergencyContact | null;
  createdAt: Date;
  updatedAt: Date;
}

const keyMaterialSchema = new Schema<IKeyMaterial>(
  {
    salt: { type: String, required: true },
    iterations: { type: Number, required: true, min: 100_000, max: 1_000_000 },
    accountKeyIv: { type: String, required: true },
    accountKeyEncrypted: { type: String, required: true },
    privateKeyIv: { type: String, required: true },
    privateKeyEncrypted: { type: String, required: true },
    publicKey: { type: String, required: true },
    verifierIv: { type: String, required: true },
    verifierCiphertext: { type: String, required: true },
  },
  { _id: false },
);

const emergencyContactSchema = new Schema<IEmergencyContact>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    iv: { type: String, required: true },
    wrappedKey: { type: String, required: true },
    ephemeralPublic: { type: String, required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 160,
    },
    password: { type: String, required: true, select: false },
    keyMaterial: { type: keyMaterialSchema, required: true },
    emergencyContact: { type: emergencyContactSchema, default: null },
  },
  { timestamps: true },
);

export const User: Model<IUser> =
  (models.User as Model<IUser>) || model<IUser>("User", userSchema);
