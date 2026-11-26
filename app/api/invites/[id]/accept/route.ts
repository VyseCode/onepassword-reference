import { Types } from "mongoose";
import { Invite } from "@/models/Invite";
import { Vault } from "@/models/Vault";
import { connectDB } from "@/lib/db";
import { fail, handleError, ok, readJson, requireUser } from "@/lib/api";
import { acceptInviteSchema } from "@/lib/validation";
import { logAudit } from "@/lib/audit";

export async function POST(request: Request, context: RouteContext<"/api/invites/[id]/accept">) {
  try {
    const session = await requireUser();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) return fail("Invitation not found", 404);
    const body = acceptInviteSchema.parse(await readJson(request));
    await connectDB();

    const invite = (await Invite.findById(id)
      .select("vault recipient role status")
      .lean()) as {
      vault: Types.ObjectId;
      recipient: Types.ObjectId;
      role: "editor" | "viewer";
      status: string;
    } | null;
    if (!invite) return fail("Invitation not found", 404);
    if (invite.recipient.toString() !== session.userId) {
      return fail("This invitation is for another account", 403);
    }
    if (invite.status !== "pending") {
      return fail("This invitation is no longer pending", 409);
    }

    const claimed = await Invite.updateOne(
      { _id: id, status: "pending" },
      { $set: { status: "accepted" } },
    );
    if (claimed.modifiedCount === 0) return fail("This invitation is no longer pending", 409);

    const userId = new Types.ObjectId(session.userId);
    const keyWrap = { user: userId, iv: body.iv, ciphertext: body.ciphertext };
    const isMember = await Vault.exists({ _id: invite.vault, "members.user": userId });
    const hasWrap = await Vault.exists({ _id: invite.vault, "keyWraps.user": userId });
    if (isMember) {
      if (hasWrap) {
        await Vault.updateOne(
          { _id: invite.vault, "keyWraps.user": userId },
          { $set: { "keyWraps.$.iv": body.iv, "keyWraps.$.ciphertext": body.ciphertext } },
        );
      } else {
        await Vault.updateOne({ _id: invite.vault }, { $push: { keyWraps: keyWrap } });
      }
    } else {
      await Vault.updateOne(
        { _id: invite.vault, "members.user": { $ne: userId } },
        {
          $push: {
            members: { user: userId, role: invite.role, addedAt: new Date() },
            keyWraps: keyWrap,
          },
        },
      );
    }

    await logAudit({
      actor: session.userId,
      action: "invite.accepted",
      vault: invite.vault.toString(),
      meta: { role: invite.role },
    });
    return ok({ ok: true, vaultId: invite.vault.toString() });
  } catch (error) {
    return handleError(error);
  }
}
