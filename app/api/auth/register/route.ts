import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { fail, handleError, ok, readJson } from "@/lib/api";
import { SESSION_COOKIE, sessionCookieOptions, signSession } from "@/lib/auth";
import { clientScope, rateLimit } from "@/lib/rate-limit";
import { registerSchema } from "@/lib/validation";
import { logAudit } from "@/lib/audit";

export async function POST(request: Request) {
  try {
    if (!rateLimit(clientScope(request, "register"), 8, 600_000)) {
      return fail("Too many registration attempts. Try again shortly.", 429);
    }
    const body = registerSchema.parse(await readJson(request));
    await connectDB();

    if (await User.exists({ email: body.email })) {
      return fail("An account with that email already exists", 409);
    }

    const user = await User.create({
      name: body.name,
      email: body.email,
      password: await bcrypt.hash(body.password, 12),
      keyMaterial: body.keyMaterial,
    });

    const token = await signSession({
      userId: user._id.toString(),
      email: user.email,
    });
    (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions());
    await logAudit({ actor: user._id.toString(), action: "auth.register" });

    return ok(
      {
        user: {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          createdAt: user.createdAt.toISOString(),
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
      return fail("An account with that email already exists", 409);
    }
    return handleError(error);
  }
}
