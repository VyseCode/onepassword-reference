import { Types } from "mongoose";
import { User } from "@/models/User";
import { connectDB } from "@/lib/db";
import { fail, handleError, ok, readJson, requireUser } from "@/lib/api";
import { emergencyContactSchema } from "@/lib/validation";
import { logAudit } from "@/lib/audit";

export async function GET() {
  try {
    const session = await requireUser();
    const user = (await User.findById(session.userId)
      .select("emergencyContact")
      .lean()) as {
      emergencyContact?: { userId: Types.ObjectId; createdAt: Date } | null;
    } | null;
    if (!user?.emergencyContact) return ok({ contact: null });
    const contact = (await User.findById(user.emergencyContact.userId)
      .select("name email")
      .lean()) as { _id: Types.ObjectId; name: string; email: string } | null;
    return ok({
      contact: {
        id: contact?._id.toString() ?? "",
        name: contact?.name ?? "Former member",
        email: contact?.email ?? "",
        createdAt: user.emergencyContact.createdAt.toISOString(),
      },
    });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireUser();
    const body = emergencyContactSchema.parse(await readJson(request));
    await connectDB();
    const contact = (await User.findOne({ email: body.email })
      .select("_id")
      .lean()) as { _id: Types.ObjectId } | null;
    if (!contact) return fail("No account was found for that address", 404);
    if (contact._id.toString() === session.userId) {
      return fail("You cannot be your own emergency contact", 400);
    }
    await User.updateOne(
      { _id: session.userId },
      {
        $set: {
          emergencyContact: {
            userId: contact._id,
            iv: body.iv,
            wrappedKey: body.wrappedKey,
            ephemeralPublic: body.ephemeralPublic,
            createdAt: new Date(),
          },
        },
      },
    );
    await logAudit({
      actor: session.userId,
      action: "emergency.contact_set",
      meta: { result: "active" },
    });
    return ok({ ok: true, contactId: contact._id.toString() });
  } catch (error) {
    return handleError(error);
  }
}

export async function DELETE() {
  try {
    const session = await requireUser();
    await User.updateOne({ _id: session.userId }, { $set: { emergencyContact: null } });
    await logAudit({
      actor: session.userId,
      action: "emergency.contact_removed",
      meta: { result: "removed" },
    });
    return ok({ ok: true });
  } catch (error) {
    return handleError(error);
  }
}
