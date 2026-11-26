import { Types } from "mongoose";
import { ApiError } from "@/lib/api";
import { Vault } from "@/models/Vault";
import type { IKeyWrap, IMember, VaultRole } from "@/models/Vault";

export type VaultAccess = {
  _id: Types.ObjectId;
  owner: Types.ObjectId;
  name: string;
  members: IMember[];
  keyWraps: IKeyWrap[];
  createdAt: Date;
  updatedAt: Date;
  role: VaultRole;
};

const rank: Record<VaultRole, number> = { owner: 3, editor: 2, viewer: 1 };

export async function getVaultAccess(
  vaultId: string,
  userId: string,
  minimum: "read" | "write" | "manage" = "read",
): Promise<VaultAccess> {
  if (!Types.ObjectId.isValid(vaultId)) throw new ApiError("Vault not found", 404);
  const vault = (await Vault.findById(vaultId)
    .select("owner name members keyWraps createdAt updatedAt")
    .lean()) as unknown as Omit<VaultAccess, "role"> | null;
  if (!vault) throw new ApiError("Vault not found", 404);

  const role =
    vault.owner.toString() === userId
      ? "owner"
      : vault.members.find((member) => member.user.toString() === userId)?.role;
  if (!role) throw new ApiError("You do not have access to this vault", 403);

  const required = minimum === "manage" ? 3 : minimum === "write" ? 2 : 1;
  if (rank[role] < required) {
    throw new ApiError("Your role does not allow this action", 403);
  }
  return { ...vault, role };
}
