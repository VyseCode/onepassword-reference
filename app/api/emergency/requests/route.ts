import { Types } from "mongoose";
import { z } from "zod";
import { EmergencyRequest } from "@/models/EmergencyRequest";
import { User } from "@/models/User";
import { connectDB } from "@/lib/db";
import { ApiError, fail, handleError, ok, readJson, requireUser } from "@/lib/api";
import { cursorFilter, pageOf, parsePage } from "@/lib/queries";
import { logAudit } from "@/lib/audit";
import { getDeliveryAdapter } from "@/lib/adapters/delivery";

const schema = z.object({ email: z.string().trim().toLowerCase().email() });

export async function GET(request: Request) {
  try {
    const session = await requireUser();
    const { limit, cursor } = parsePage(new URL(request.url).searchParams);
    await connectDB();
    const userId = new Types.ObjectId(session.userId);
    const docs = (await EmergencyRequest.find({
      $and: [
        { $or: [{ owner: userId }, { contact: userId }] },
        cursorFilter(cursor),
      ],
    })
      .select("owner contact status holdUntil createdAt")
      .sort({ _id: -1 })
      .limit(limit + 1)
      .lean()) as Array<{
      _id: Types.ObjectId;
      owner: Types.ObjectId;
      contact: Types.ObjectId;
      status: string;
      holdUntil: Date;
      createdAt: Date;
    }>;

    const page = pageOf(docs, limit);
    const ids = page.items.flatMap((request) => [request.owner.toString(), request.contact.toString()]);
    const people = (await User.find({ _id: { $in: [...new Set(ids)] } })
      .select("name email")
      .lean()) as Array<{ _id: Types.ObjectId; name: string; email: string }>;
    const peopleById = new Map(people.map((person) => [person._id.toString(), person]));

    return ok({
      requests: page.items.map((request) => {
        const isOwner = request.owner.toString() === session.userId;
        const otherId = isOwner ? request.contact : request.owner;
        const other = peopleById.get(otherId.toString());
        return {
          id: request._id.toString(),
          direction: isOwner ? "outgoing" : "incoming",
          status: request.status,
          holdUntil: request.holdUntil.toISOString(),
          createdAt: request.createdAt.toISOString(),
          otherParty: {
            id: otherId.toString(),
            name: other?.name ?? "Former member",
            email: other?.email ?? "",
          },
        };
      }),
      nextCursor: page.nextCursor,
    });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireUser();
    const body = schema.parse(await readJson(request));
    await connectDB();
    const user = (await User.findById(session.userId)
      .select("emergencyContact")
      .lean()) as { emergencyContact?: { userId: Types.ObjectId } | null } | null;
    if (!user?.emergencyContact) {
      throw new ApiError("Choose an emergency contact before requesting access", 400);
    }
    const contact = (await User.findOne({ email: body.email })
      .select("_id")
      .lean()) as { _id: Types.ObjectId } | null;
    if (!contact || contact._id.toString() !== user.emergencyContact.userId.toString()) {
      return fail("Your emergency contact must be that account", 400);
    }

    const holdSeconds = Number(process.env.EMERGENCY_HOLD_SECONDS ?? 604800);
    const hold = Number.isFinite(holdSeconds) && holdSeconds >= 0 ? holdSeconds : 604800;
    const requestDoc = await EmergencyRequest.create({
      owner: session.userId,
      contact: contact._id,
      status: "pending",
      holdUntil: new Date(Date.now() + hold * 1000),
    });
    await logAudit({
      actor: session.userId,
      action: "emergency.requested",
      meta: { result: "pending" },
    });
    await getDeliveryAdapter().deliver({
      kind: "emergency_request",
      to: body.email,
      ownerEmail: session.email,
      holdUntil: requestDoc.holdUntil.toISOString(),
    });
    return ok(
      {
        request: {
          id: requestDoc._id.toString(),
          status: requestDoc.status,
          holdUntil: requestDoc.holdUntil.toISOString(),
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
      return fail("A request is already pending", 409);
    }
    return handleError(error);
  }
}
