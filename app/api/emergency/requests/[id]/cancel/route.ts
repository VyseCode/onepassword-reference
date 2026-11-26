import { Types } from "mongoose";
import { EmergencyRequest } from "@/models/EmergencyRequest";
import { fail, handleError, ok, requireUser } from "@/lib/api";
import { logAudit } from "@/lib/audit";

export async function POST(
  _request: Request,
  context: RouteContext<"/api/emergency/requests/[id]/cancel">,
) {
  try {
    const session = await requireUser();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) return fail("Request not found", 404);
    const request = (await EmergencyRequest.findById(id).select("owner status").lean()) as {
      owner: Types.ObjectId;
      status: string;
    } | null;
    if (!request) return fail("Request not found", 404);
    if (request.owner.toString() !== session.userId) {
      return fail("Only the account owner can cancel this request", 403);
    }
    if (request.status !== "pending") {
      return fail("Only a pending request can be cancelled", 409);
    }
    await EmergencyRequest.updateOne(
      { _id: id, status: "pending" },
      { $set: { status: "cancelled" } },
    );
    await logAudit({
      actor: session.userId,
      action: "emergency.cancelled",
      meta: { result: "cancelled" },
    });
    return ok({ ok: true });
  } catch (error) {
    return handleError(error);
  }
}
