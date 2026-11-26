import bcrypt from "bcryptjs";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { fail, handleError, ok, readJson, requireUser } from "@/lib/api";
import { clientScope, rateLimit } from "@/lib/rate-limit";

const schema = z.object({ password: z.string().min(1).max(100) });

export async function POST(request: Request) {
  try {
    if (!rateLimit(clientScope(request, "unlock"), 20, 600_000)) {
      return fail("Too many unlock attempts. Try again shortly.", 429);
    }
    const session = await requireUser();
    const body = schema.parse(await readJson(request));
    await connectDB();
    const user = await User.findById(session.userId).select("+password");
    if (!user || !(await bcrypt.compare(body.password, user.password))) {
      return fail("Invalid master password", 401);
    }
    return ok({ keyMaterial: user.keyMaterial });
  } catch (error) {
    return handleError(error);
  }
}
