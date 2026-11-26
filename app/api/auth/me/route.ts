import { Types } from "mongoose";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { fail, handleError, ok, requireUser } from "@/lib/api";

export async function GET() {
  try {
    const session = await requireUser();
    if (!Types.ObjectId.isValid(session.userId)) return fail("Invalid session", 401);
    await connectDB();
    const user = (await User.findById(session.userId)
      .select("name email createdAt keyMaterial")
      .lean()) as {
      _id: Types.ObjectId;
      name: string;
      email: string;
      createdAt: Date;
      keyMaterial: unknown;
    } | null;
    if (!user) return fail("Account not found", 401);
    return ok({
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        createdAt: user.createdAt.toISOString(),
      },
      keyMaterial: user.keyMaterial,
    });
  } catch (error) {
    return handleError(error);
  }
}
