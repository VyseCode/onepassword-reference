import { Types } from "mongoose";
import { connectDB } from "@/lib/db";
import { Vault } from "@/models/Vault";
import { Item } from "@/models/Item";
import { fail, handleError, ok, readJson, requireUser } from "@/lib/api";
import { cursorFilter, pageOf, parsePage } from "@/lib/queries";
import { createVaultSchema } from "@/lib/validation";
import { logAudit } from "@/lib/audit";
import type { VaultRole } from "@/models/Vault";

export async function GET(request: Request) {
  try {
    const session = await requireUser();
    const { limit, cursor } = parsePage(new URL(request.url).searchParams);
    await connectDB();
    const userId = new Types.ObjectId(session.userId);
    const docs = (await Vault.find({
      $and: [
        { $or: [{ owner: userId }, { "members.user": userId }] },
        cursorFilter(cursor),
      ],
    })
      .select("owner name members keyWraps createdAt updatedAt")
      .sort({ _id: -1 })
      .limit(limit + 1)
      .lean()) as unknown as Array<{
      _id: Types.ObjectId;
      owner: Types.ObjectId;
      name: string;
      members: Array<{ user: Types.ObjectId; role: VaultRole }>;
      keyWraps: Array<{ user: Types.ObjectId; iv: string; ciphertext: string }>;
      createdAt: Date;
      updatedAt: Date;
    }>;

    const page = pageOf(docs, limit);
    const counts = (await Item.aggregate<{ _id: Types.ObjectId; count: number }>([
      { $match: { vault: { $in: page.items.map((vault) => vault._id) } } },
      { $group: { _id: "$vault", count: { $sum: 1 } } },
    ])) as Array<{ _id: Types.ObjectId; count: number }>;
    const byVault = new Map(counts.map((row) => [row._id.toString(), row.count]));

    return ok({
      vaults: page.items.map((vault) => ({
        id: vault._id.toString(),
        name: vault.name,
        role:
          vault.owner.toString() === session.userId
            ? "owner"
            : (vault.members.find((member) => member.user.toString() === session.userId)?.role ?? "viewer"),
        itemCount: byVault.get(vault._id.toString()) ?? 0,
        memberCount: vault.members.length,
        keyWrap: vault.keyWraps.find((wrap) => wrap.user.toString() === session.userId) ?? null,
        createdAt: vault.createdAt.toISOString(),
        updatedAt: vault.updatedAt.toISOString(),
      })),
      nextCursor: page.nextCursor,
    });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireUser();
    const body = createVaultSchema.parse(await readJson(request));
    await connectDB();
    if (await Vault.exists({ owner: session.userId, name: body.name })) {
      return fail("You already have a vault with that name", 409);
    }

    const vault = await Vault.create({
      owner: session.userId,
      name: body.name,
      members: [{ user: session.userId, role: "owner" }],
      keyWraps: [
        {
          user: session.userId,
          iv: body.wrappedKey.iv,
          ciphertext: body.wrappedKey.ciphertext,
        },
      ],
    });
    await logAudit({
      actor: session.userId,
      action: "vault.created",
      vault: vault._id.toString(),
    });
    return ok(
      {
        vault: {
          id: vault._id.toString(),
          name: vault.name,
          role: "owner",
          itemCount: 0,
          memberCount: 1,
          keyWrap: body.wrappedKey,
          createdAt: vault.createdAt.toISOString(),
          updatedAt: vault.updatedAt.toISOString(),
        },
      },
      201,
    );
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      return fail("You already have a vault with that name", 409);
    }
    return handleError(error);
  }
}
