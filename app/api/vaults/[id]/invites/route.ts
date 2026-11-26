import { Types } from "mongoose";
import { getVaultAccess } from "@/lib/access";
import { User } from "@/models/User";
import { Invite } from "@/models/Invite";
import { fail, handleError, ok, readJson, requireUser } from "@/lib/api";
import { inviteSchema } from "@/lib/validation";
import { logAudit } from "@/lib/audit";
import { getDeliveryAdapter } from "@/lib/adapters/delivery";

export async function POST(request: Request, context: RouteContext<"/api/vaults/[id]/invites">) {
  try {
    const session = await requireUser();
    const { id } = await context.params;
    const vault = await getVaultAccess(id, session.userId, "manage");
    const body = inviteSchema.parse(await readJson(request));

    const recipient = await User.findOne({ email: body.email })
      .select("_id name email keyMaterial.publicKey")
      .lean() as {
      _id: Types.ObjectId;
      name: string;
      email: string;
      keyMaterial: { publicKey: string };
    } | null;
    if (!recipient) return fail("No account was found for that address", 404);
    if (recipient._id.toString() === session.userId) {
      return fail("You already have access to this vault", 400);
    }
    if (vault.members.some((member) => member.user.toString() === recipient._id.toString())) {
      return fail("That person is already a member of this vault", 409);
    }
    if (await Invite.exists({ vault: vault._id, recipient: recipient._id, status: "pending" })) {
      return fail("An invitation is already pending", 409);
    }

    const invite = await Invite.create({
      vault: vault._id,
      recipient: recipient._id,
      invitedBy: session.userId,
      role: body.role,
      status: "pending",
      iv: body.iv,
      wrappedKey: body.wrappedKey,
      ephemeralPublic: body.ephemeralPublic,
    });
    await logAudit({
      actor: session.userId,
      action: "vault.shared",
      vault: id,
      meta: { role: body.role },
    });
    await getDeliveryAdapter().deliver({
      kind: "vault_invite",
      to: recipient.email,
      vaultName: vault.name,
      role: body.role,
      vaultId: id,
    });
    return ok(
      {
        invite: {
          id: invite._id.toString(),
          vaultId: id,
          recipient: {
            id: recipient._id.toString(),
            name: recipient.name,
            email: recipient.email,
          },
          role: invite.role,
          status: invite.status,
          createdAt: invite.createdAt.toISOString(),
        },
      },
      201,
    );
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      return fail("An invitation is already pending", 409);
    }
    return handleError(error);
  }
}
