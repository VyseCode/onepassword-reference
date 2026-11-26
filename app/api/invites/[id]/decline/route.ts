import { Types } from "mongoose";
import { Invite } from "@/models/Invite";
import { fail, handleError, ok, requireUser } from "@/lib/api";
import { logAudit } from "@/lib/audit";

export async function POST(_request: Request, context: RouteContext<"/api/invites/[id]/decline">) {
  try {
    const session = await requireUser();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) return fail("Invitation not found", 404);
    const invite = (await Invite.findById(id).select("recipient status vault").lean()) as {
      recipient: Types.ObjectId;
      status: string;
      vault: Types.ObjectId;
    } | null;
    if (!invite) return fail("Invitation not found", 404);
    if (invite.recipient.toString() !== session.userId) {
      return fail("This invitation is for another account", 403);
    }
    if (invite.status !== "pending") {
      return fail("This invitation is no longer pending", 409);
    }
    await Invite.updateOne({ _id: id, status: "pending" }, { $set: { status: "declined" } });
    await logAudit({
      actor: session.userId,
      action: "invite.declined",
      vault: invite.vault.toString(),
    });
    return ok({ ok: true });
  } catch (error) {
    return handleError(error);
  }
}
