import { Types } from "mongoose";
import { getVaultAccess } from "@/lib/access";
import { Vault } from "@/models/Vault";
import { fail, handleError, ok, requireUser } from "@/lib/api";
import { logAudit } from "@/lib/audit";

export async function POST(_request: Request, context: RouteContext<"/api/vaults/[id]/leave">) {
  try {
    const session = await requireUser();
    const { id } = await context.params;
    const vault = await getVaultAccess(id, session.userId);
    if (vault.role === "owner") {
      return fail("The owner cannot leave a vault. Delete it or transfer ownership.", 403);
    }
    const userId = new Types.ObjectId(session.userId);
    const result = await Vault.updateOne(
      { _id: vault._id, "members.user": userId },
      {
        $pull: {
          members: { user: userId },
          keyWraps: { user: userId },
        },
      },
    );
    if (result.modifiedCount === 0) return fail("You are no longer a member", 409);
    await logAudit({ actor: session.userId, action: "vault.left", vault: id });
    return ok({ ok: true });
  } catch (error) {
    return handleError(error);
  }
}
