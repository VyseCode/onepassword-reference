import { z } from "zod";
import { Types } from "mongoose";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { fail, handleError, ok, requireUser } from "@/lib/api";
import { clientScope, rateLimit } from "@/lib/rate-limit";

const schema = z
  .object({
    email: z.string().trim().toLowerCase().email().optional(),
    userId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  })
  .refine((value) => Boolean(value.email || value.userId), "Provide an email or user id");

export async function GET(request: Request) {
  try {
    await requireUser();
    if (!rateLimit(clientScope(request, "lookup"), 30, 600_000)) {
      return fail("Too many lookups. Try again shortly.", 429);
    }
    const params = new URL(request.url).searchParams;
    const query = schema.parse({
      email: params.get("email") ?? undefined,
      userId: params.get("userId") ?? undefined,
    });
    await connectDB();
    const filter = query.email
      ? { email: query.email }
      : { _id: new Types.ObjectId(query.userId as string) };
    const user = (await User.findOne(filter)
      .select("name email keyMaterial.publicKey")
      .lean()) as {
      _id: Types.ObjectId;
      name: string;
      email: string;
      keyMaterial: { publicKey: string };
    } | null;
    if (!user) return fail("No account was found for that address", 404);
    return ok({
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        publicKey: user.keyMaterial.publicKey,
      },
    });
  } catch (error) {
    return handleError(error);
  }
}
