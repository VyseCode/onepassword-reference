import { Types } from "mongoose";
import { getVaultAccess } from "@/lib/access";
import { Invite } from "@/models/Invite";
import { Vault } from "@/models/Vault";
import { fail, handleError, ok, requireUser } from "@/lib/api";
import { logAudit } from "@/lib/audit";

export async function POST(_request: Request, context: RouteContext<"/api/invites/[id]/revoke">) {
  try {
    const session = await requireUser();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) return fail("Invitation not found", 404);
    const invite = (await Invite.findById(id)
      .select("vault recipient status role")
      .lean()) as {
      vault: Types.ObjectId;
      recipient: Types.ObjectId;
      status: string;
      role: string;
    } | null;
    if (!invite) return fail("Invitation not found", 404);
    await getVaultAccess(invite.vault.toString(), session.userId, "manage");
    if (invite.status === "revoked") return ok({ ok: true, already: true });
    if (invite.status === "declined") return fail("That invitation was declined", 409);

    await Invite.updateOne({ _id: id }, { $set: { status: "revoked" } });
    if (invite.status === "accepted") {
      const userId = invite.recipient;
      await Vault.updateOne(
        { _id: invite.vault },
        { $pull: { members: { user: userId }, keyWraps: { user: userId } } },
      );
    }
    await logAudit({
      actor: session.userId,
      action: "vault.member_revoked",
      vault: invite.vault.toString(),
      meta: { role: invite.role },
    });
    return ok({ ok: true });
  } catch (error) {
    return handleError(error);
  }
}
