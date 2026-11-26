import { z } from "zod";
import { MAX_CIPHERTEXT_BYTES } from "@/lib/crypto/core";

const base64 = z
  .string()
  .regex(/^[A-Za-z0-9+/]+={0,2}$/, "Invalid encrypted payload")
  .min(16);

export const encryptedSchema = z.object({
  iv: base64.max(24),
  ciphertext: base64.max(90_000).refine(
    (value) => Math.ceil((value.length * 3) / 4) <= MAX_CIPHERTEXT_BYTES,
    "Encrypted note exceeds the storage limit",
  ),
});

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string().min(8, "Password must be at least 8 characters").max(100),
  keyMaterial: z.object({
    salt: z.string().min(16).max(32),
    iterations: z.number().int().min(100_000).max(1_000_000),
    accountKeyIv: base64.max(24),
    accountKeyEncrypted: base64.max(256),
    privateKeyIv: base64.max(24),
    privateKeyEncrypted: base64.max(4096),
    publicKey: z.string().min(100).max(512),
    verifierIv: base64.max(24),
    verifierCiphertext: base64.max(256),
  }),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string().min(1, "Enter your password").max(100),
});

export const rotateSchema = z.object({
  currentPassword: z.string().min(1).max(100),
  newPassword: z.string().min(8).max(100),
  keyMaterial: registerSchema.shape.keyMaterial,
  wraps: z
    .array(
      z.object({
        vaultId: z.string().regex(/^[a-f\d]{24}$/i),
        iv: base64.max(24),
        ciphertext: base64.max(256),
      }),
    )
    .max(100),
  escrow: z
    .object({
      iv: base64.max(24),
      ciphertext: base64.max(256),
      ephemeralPublic: z.string().min(100).max(512),
    })
    .optional(),
});

export const createVaultSchema = z.object({
  name: z.string().trim().min(2, "Vault name must be at least 2 characters").max(80),
  wrappedKey: encryptedSchema,
});

export const renameVaultSchema = z.object({
  name: z.string().trim().min(2).max(80),
});

export const createItemSchema = z.object({
  type: z.enum(["login", "note", "card"]),
  ...encryptedSchema.shape,
});

export const updateItemSchema = z.object({
  ...encryptedSchema.shape,
  expectedVersion: z.number().int().min(1),
});

export const restoreItemSchema = z.object({
  version: z.number().int().min(1),
});

export const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  role: z.enum(["editor", "viewer"]),
  iv: base64.max(24),
  wrappedKey: base64.max(256),
  ephemeralPublic: z.string().min(100).max(512),
});

export const acceptInviteSchema = z.object({
  iv: base64.max(24),
  ciphertext: base64.max(256),
});

export const emergencyContactSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  iv: base64.max(24),
  wrappedKey: base64.max(256),
  ephemeralPublic: z.string().min(100).max(512),
});
