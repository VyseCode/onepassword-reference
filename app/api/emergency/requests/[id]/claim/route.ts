import { Types } from "mongoose";
import { EmergencyRequest } from "@/models/EmergencyRequest";
import { User } from "@/models/User";
import { Vault } from "@/models/Vault";
import { connectDB } from "@/lib/db";
import { fail, handleError, ok, requireUser } from "@/lib/api";
import { logAudit } from "@/lib/audit";

export async function POST(
  _request: Request,
  context: RouteContext<"/api/emergency/requests/[id]/claim">,
) {
  try {
    const session = await requireUser();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) return fail("Request not found", 404);
    await connectDB();

    const request = (await EmergencyRequest.findById(id)
      .select("owner contact status holdUntil")
      .lean()) as {
      owner: Types.ObjectId;
      contact: Types.ObjectId;
      status: string;
      holdUntil: Date;
    } | null;
    if (!request) return fail("Request not found", 404);
    if (request.contact.toString() !== session.userId) {
      return fail("Only the designated contact can claim this request", 403);
    }
    if (request.status === "cancelled") {
      return fail("This request was cancelled", 403);
    }
    if (request.status === "pending" && Date.now() < request.holdUntil.getTime()) {
      return fail("The safety hold period is still active", 409);
    }

    const owner = (await User.findById(request.owner)
      .select("name email emergencyContact")
      .lean()) as {
      _id: Types.ObjectId;
      name: string;
      email: string;
      emergencyContact?: { userId: Types.ObjectId } | null;
    } | null;
    if (!owner || !owner.emergencyContact ||
        owner.emergencyContact.userId.toString() !== session.userId) {
      return fail("The encrypted escrow is no longer available", 403);
    }

    const vaults = (await Vault.find({
      $or: [{ owner: request.owner }, { "members.user": request.owner }],
    })
      .select("name keyWraps")
      .sort({ _id: -1 })
      .limit(100)
      .lean()) as Array<{
      _id: Types.ObjectId;
      name: string;
      keyWraps: Array<{ user: Types.ObjectId; iv: string; ciphertext: string }>;
    }>;

    const firstClaim = request.status === "pending";
    if (firstClaim) {
      await EmergencyRequest.updateOne(
        { _id: id, status: "pending" },
        { $set: { status: "available" } },
      );
      await logAudit({
        actor: session.userId,
        action: "emergency.access_claimed",
        meta: { result: "available" },
      });
    }

    return ok({
      owner: { id: owner._id.toString(), name: owner.name, email: owner.email },
      escrow: owner.emergencyContact,
      vaults: vaults.map((vault) => ({
        id: vault._id.toString(),
        name: vault.name,
        keyWrap:
          vault.keyWraps.find((wrap) => wrap.user.toString() === request.owner.toString()) ?? null,
      })),
    });
  } catch (error) {
    return handleError(error);
  }
}
