import { Types } from "mongoose";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { Vault } from "@/models/Vault";
import { fail, handleError, ok, readJson, requireUser } from "@/lib/api";
import { rotateSchema } from "@/lib/validation";
import { logAudit } from "@/lib/audit";

export async function POST(request: Request) {
  try {
    const session = await requireUser();
    const body = rotateSchema.parse(await readJson(request));
    await connectDB();

    const user = await User.findById(session.userId).select("+password");
    if (!user || !(await bcrypt.compare(body.currentPassword, user.password))) {
      return fail("Current master password is incorrect", 401);
    }

    const vaultIds = [...new Set(body.wraps.map((wrap) => wrap.vaultId))];
    if (vaultIds.length !== body.wraps.length) {
      return fail("A vault was listed more than once", 400);
    }
    const objectIds = vaultIds.map((id) => new Types.ObjectId(id));
    const owned = await Vault.countDocuments({
      _id: { $in: objectIds },
      "members.user": new Types.ObjectId(session.userId),
    });
    if (owned !== vaultIds.length) {
      return fail("One or more vaults are not available to you", 403);
    }

    const bulkOps = body.wraps.map((wrap) => ({
      updateOne: {
        filter: {
          _id: new Types.ObjectId(wrap.vaultId),
          "keyWraps.user": new Types.ObjectId(session.userId),
        },
        update: {
          $set: {
            "keyWraps.$.iv": wrap.iv,
            "keyWraps.$.ciphertext": wrap.ciphertext,
          },
        },
      },
    }));
    if (bulkOps.length) await Vault.bulkWrite(bulkOps);

    const set: Record<string, unknown> = {
      password: await bcrypt.hash(body.newPassword, 12),
      keyMaterial: body.keyMaterial,
    };
    if (body.escrow && user.emergencyContact) {
      set["emergencyContact.iv"] = body.escrow.iv;
      set["emergencyContact.wrappedKey"] = body.escrow.ciphertext;
      set["emergencyContact.ephemeralPublic"] = body.escrow.ephemeralPublic;
    }
    await User.updateOne({ _id: session.userId }, { $set: set });
    await logAudit({
      actor: session.userId,
      action: "auth.password_rotated",
      meta: { count: vaultIds.length, method: "client-side" },
    });

    return ok({ ok: true, rewrappedVaults: vaultIds.length });
  } catch (error) {
    return handleError(error);
  }
}
