import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { fail, handleError, ok, readJson } from "@/lib/api";
import { SESSION_COOKIE, sessionCookieOptions, signSession } from "@/lib/auth";
import { clientScope, rateLimit } from "@/lib/rate-limit";
import { loginSchema } from "@/lib/validation";
import { logAudit } from "@/lib/audit";

export async function POST(request: Request) {
  try {
    if (!rateLimit(clientScope(request, "login"), 20, 600_000)) {
      return fail("Too many sign-in attempts. Try again shortly.", 429);
    }
    const body = loginSchema.parse(await readJson(request));
    await connectDB();

    const user = await User.findOne({ email: body.email }).select("+password");
    if (!user || !(await bcrypt.compare(body.password, user.password))) {
      return fail("Invalid email or password", 401);
    }

    const token = await signSession({
      userId: user._id.toString(),
      email: user.email,
    });
    (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions());
    await logAudit({ actor: user._id.toString(), action: "auth.login" });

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
