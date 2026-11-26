import { Types } from "mongoose";
import { Invite } from "@/models/Invite";
import { Vault } from "@/models/Vault";
import { connectDB } from "@/lib/db";
import { ok, handleError, requireUser } from "@/lib/api";
import { cursorFilter, pageOf, parsePage } from "@/lib/queries";

export async function GET(request: Request) {
  try {
    const session = await requireUser();
    const { limit, cursor } = parsePage(new URL(request.url).searchParams);
    await connectDB();
    const userId = new Types.ObjectId(session.userId);
    const direction = new URL(request.url).searchParams.get("direction");
    const ownerFilter =
      direction === "outgoing"
        ? { invitedBy: userId }
        : direction === "incoming"
          ? { recipient: userId }
          : { $or: [{ recipient: userId }, { invitedBy: userId }] };

    const docs = (await Invite.find({
      $and: [ownerFilter, cursorFilter(cursor)],
    })
      .select("vault recipient invitedBy role status iv wrappedKey ephemeralPublic createdAt")
      .sort({ _id: -1 })
      .limit(limit + 1)
      .lean()) as Array<{
      _id: Types.ObjectId;
      vault: Types.ObjectId;
      recipient: Types.ObjectId;
      invitedBy: Types.ObjectId;
      role: "editor" | "viewer";
      status: "pending" | "accepted" | "declined" | "revoked";
      iv: string;
      wrappedKey: string;
      ephemeralPublic: string;
      createdAt: Date;
    }>;

    const page = pageOf(docs, limit);
    const vaultIds = [...new Set(page.items.map((invite) => invite.vault.toString()))];
    const vaults = (await Vault.find({ _id: { $in: vaultIds } })
      .select("name")
      .lean()) as Array<{ _id: Types.ObjectId; name: string }>;
    const names = new Map(vaults.map((vault) => [vault._id.toString(), vault.name]));

    return ok({
      invites: page.items.map((invite) => ({
        id: invite._id.toString(),
        vaultId: invite.vault.toString(),
        vaultName: names.get(invite.vault.toString()) ?? "Deleted vault",
        role: invite.role,
        status: invite.status,
        direction: invite.recipient.toString() === session.userId ? "incoming" : "outgoing",
        canAccept:
          invite.status === "pending" && invite.recipient.toString() === session.userId,
        wrappedKey:
          invite.recipient.toString() === session.userId
            ? {
                iv: invite.iv,
                ciphertext: invite.wrappedKey,
                ephemeralPublic: invite.ephemeralPublic,
              }
            : null,
        createdAt: invite.createdAt.toISOString(),
      })),
      nextCursor: page.nextCursor,
    });
  } catch (error) {
    return handleError(error);
  }
}
