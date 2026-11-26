import { Types } from "mongoose";
import { getVaultAccess } from "@/lib/access";
import { User } from "@/models/User";
import { Vault } from "@/models/Vault";
import { Item } from "@/models/Item";
import { ItemVersion } from "@/models/ItemVersion";
import { Invite } from "@/models/Invite";
import { AuditEvent } from "@/models/AuditEvent";
import { fail, handleError, ok, readJson, requireUser } from "@/lib/api";
import { renameVaultSchema } from "@/lib/validation";
import { logAudit } from "@/lib/audit";

type Context = RouteContext<"/api/vaults/[id]">;

export async function GET(_request: Request, context: Context) {
  try {
    const session = await requireUser();
    const { id } = await context.params;
    const vault = await getVaultAccess(id, session.userId);
    const memberIds = vault.members.map((member) => member.user);
    const users = (await User.find({ _id: { $in: memberIds } })
      .select("name email")
      .lean()) as Array<{ _id: Types.ObjectId; name: string; email: string }>;
    const byId = new Map(users.map((user) => [user._id.toString(), user]));

    return ok({
      vault: {
        id: vault._id.toString(),
        name: vault.name,
        role: vault.role,
        createdAt: vault.createdAt.toISOString(),
        updatedAt: vault.updatedAt.toISOString(),
        members: vault.members.map((member) => ({
          id: member.user.toString(),
          name: byId.get(member.user.toString())?.name ?? "Former member",
          email: byId.get(member.user.toString())?.email ?? "",
          role: member.role,
        })),
        keyWrap:
          vault.keyWraps.find((wrap) => wrap.user.toString() === session.userId) ?? null,
      },
    });
  } catch (error) {
    return handleError(error);
  }
}

export async function PATCH(request: Request, context: Context) {
  try {
    const session = await requireUser();
    const { id } = await context.params;
    const vault = await getVaultAccess(id, session.userId, "manage");
    const body = renameVaultSchema.parse(await readJson(request));
    if (body.name === vault.name) return ok({ vault: { id, name: vault.name } });
    if (await Vault.exists({ owner: vault.owner, name: body.name, _id: { $ne: vault._id } })) {
      return fail("You already have a vault with that name", 409);
    }
    await Vault.updateOne({ _id: vault._id }, { $set: { name: body.name } });
    await logAudit({
      actor: session.userId,
      action: "vault.renamed",
      vault: id,
      meta: { result: "renamed" },
    });
    return ok({ vault: { id, name: body.name } });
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

export async function DELETE(_request: Request, context: Context) {
  try {
    const session = await requireUser();
    const { id } = await context.params;
    const vault = await getVaultAccess(id, session.userId, "manage");
    const itemCount = await Item.countDocuments({ vault: vault._id });
    await Promise.all([
      ItemVersion.deleteMany({ vault: vault._id }),
      Item.deleteMany({ vault: vault._id }),
      Invite.deleteMany({ vault: vault._id }),
      AuditEvent.deleteMany({ vault: vault._id }),
    ]);
    await Vault.deleteOne({ _id: vault._id });
    await logAudit({
      actor: session.userId,
      action: "vault.deleted",
      meta: { count: itemCount },
    });
    return ok({ ok: true });
  } catch (error) {
    return handleError(error);
  }
}
