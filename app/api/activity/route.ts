import { Types } from "mongoose";
import { AuditEvent } from "@/models/AuditEvent";
import { Vault } from "@/models/Vault";
import { User } from "@/models/User";
import { connectDB } from "@/lib/db";
import { ApiError, ok, handleError, requireUser } from "@/lib/api";
import { cursorFilter, pageOf, parsePage } from "@/lib/queries";
import { z } from "zod";

const actions = z.enum([
  "auth.register",
  "auth.login",
  "auth.password_rotated",
  "vault.created",
  "vault.renamed",
  "vault.deleted",
  "vault.shared",
  "vault.member_revoked",
  "vault.left",
  "item.created",
  "item.updated",
  "item.deleted",
  "item.restored",
  "invite.accepted",
  "invite.declined",
  "emergency.contact_set",
  "emergency.contact_removed",
  "emergency.requested",
  "emergency.cancelled",
  "emergency.access_claimed",
]);

export async function GET(request: Request) {
  try {
    const session = await requireUser();
    const params = new URL(request.url).searchParams;
    const { limit, cursor } = parsePage(params);
    const action = params.get("action") ? actions.parse(params.get("action")) : null;
    const vaultId = params.get("vaultId");
    if (vaultId && !Types.ObjectId.isValid(vaultId)) {
      throw new ApiError("Invalid vault filter", 400);
    }
    await connectDB();

    const userId = new Types.ObjectId(session.userId);
    const visible = (await Vault.find({
      $or: [{ owner: userId }, { "members.user": userId }],
    })
      .select("_id name")
      .sort({ _id: -1 })
      .limit(500)
      .lean()) as Array<{ _id: Types.ObjectId; name: string }>;
    const visibleIds = visible.map((vault) => vault._id);
    const names = new Map(visible.map((vault) => [vault._id.toString(), vault.name]));

    const filter: Record<string, unknown> = {
      $or: [{ actor: userId }, { vault: { $in: visibleIds } }],
      ...(action ? { action } : {}),
      ...(vaultId ? { vault: new Types.ObjectId(vaultId) } : {}),
    };
    const docs = (await AuditEvent.find({ $and: [filter, cursorFilter(cursor)] })
      .select("actor action vault item meta createdAt")
      .sort({ _id: -1 })
      .limit(limit + 1)
      .lean()) as Array<{
      _id: Types.ObjectId;
      actor: Types.ObjectId;
      action: string;
      vault?: Types.ObjectId;
      item?: Types.ObjectId;
      meta: Record<string, string | number>;
      createdAt: Date;
    }>;

    const page = pageOf(docs, limit);
    const actorIds = [...new Set(page.items.map((event) => event.actor.toString()))];
    const actors = (await User.find({ _id: { $in: actorIds } })
      .select("name")
      .lean()) as Array<{ _id: Types.ObjectId; name: string }>;
    const actorNames = new Map(actors.map((actor) => [actor._id.toString(), actor.name]));

    return ok({
      events: page.items.map((event) => ({
        id: event._id.toString(),
        action: event.action,
        actor: actorNames.get(event.actor.toString()) ?? "Former member",
        vaultId: event.vault?.toString() ?? null,
        vaultName: event.vault ? (names.get(event.vault.toString()) ?? "Vault") : null,
        itemId: event.item?.toString() ?? null,
        meta: event.meta,
        createdAt: event.createdAt.toISOString(),
      })),
      nextCursor: page.nextCursor,
    });
  } catch (error) {
    return handleError(error);
  }
}
