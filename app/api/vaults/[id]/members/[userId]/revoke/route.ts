import { Types } from "mongoose";
import { getVaultAccess } from "@/lib/access";
import { Vault } from "@/models/Vault";
import { fail, handleError, ok, requireUser } from "@/lib/api";
import { logAudit } from "@/lib/audit";

export async function POST(
  _request: Request,
  context: RouteContext<"/api/vaults/[id]/members/[userId]/revoke">,
) {
  try {
    const session = await requireUser();
    const { id, userId } = await context.params;
    const vault = await getVaultAccess(id, session.userId, "manage");
    if (!Types.ObjectId.isValid(userId)) return fail("Member not found", 404);
    if (userId === session.userId) return fail("You cannot revoke yourself", 400);
    if (!vault.members.some((member) => member.user.toString() === userId)) {
      return fail("That account is not a member of this vault", 404);
    }
    const target = new Types.ObjectId(userId);
    const result = await Vault.updateOne(
      { _id: vault._id },
      { $pull: { members: { user: target }, keyWraps: { user: target } } },
    );
    if (result.modifiedCount === 0) return fail("Membership already removed", 409);
    await logAudit({
      actor: session.userId,
      action: "vault.member_revoked",
      vault: id,
      meta: { role: "viewer" },
    });
    return ok({ ok: true });
  } catch (error) {
    return handleError(error);
  }
}
