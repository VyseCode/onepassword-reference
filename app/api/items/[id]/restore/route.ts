import { Types } from "mongoose";
import { getVaultAccess } from "@/lib/access";
import { Item } from "@/models/Item";
import { ItemVersion } from "@/models/ItemVersion";
import { fail, handleError, ok, readJson, requireUser } from "@/lib/api";
import { restoreItemSchema } from "@/lib/validation";
import { logAudit } from "@/lib/audit";

export async function POST(request: Request, context: RouteContext<"/api/items/[id]/restore">) {
  try {
    const session = await requireUser();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) return fail("Item not found", 404);
    const body = restoreItemSchema.parse(await readJson(request));

    const item = (await Item.findById(id)
      .select("vault version iv ciphertext type")
      .lean()) as {
      _id: Types.ObjectId;
      vault: Types.ObjectId;
      version: number;
      iv: string;
      ciphertext: string;
      type: "login" | "note" | "card";
    } | null;
    if (!item) return fail("Item not found", 404);
    await getVaultAccess(item.vault.toString(), session.userId, "write");

    const target = (await ItemVersion.findOne({ item: id, version: body.version })
      .select("iv ciphertext version")
      .lean()) as { iv: string; ciphertext: string; version: number } | null;
    if (!target) return fail("That version does not exist", 404);

    await ItemVersion.updateOne(
      { item: item._id, version: item.version },
      {
        $setOnInsert: {
          item: item._id,
          vault: item.vault,
          version: item.version,
          iv: item.iv,
          ciphertext: item.ciphertext,
          changedBy: session.userId,
        },
      },
      { upsert: true },
    );

    const restored = await Item.findOneAndUpdate(
      { _id: item._id, version: item.version },
      { $set: { iv: target.iv, ciphertext: target.ciphertext }, $inc: { version: 1 } },
      { returnDocument: "after" },
    )
      .select("version iv ciphertext")
      .lean();
    if (!restored) return fail("The item changed. Reload and try again.", 409);

    await ItemVersion.updateOne(
      { item: item._id, version: restored.version },
      {
        $setOnInsert: {
          item: item._id,
          vault: item.vault,
          version: restored.version,
          iv: target.iv,
          ciphertext: target.ciphertext,
          changedBy: session.userId,
        },
      },
      { upsert: true },
    );
    await logAudit({
      actor: session.userId,
      action: "item.restored",
      vault: item.vault.toString(),
      item: id,
      meta: {
        itemType: item.type,
        version: restored.version,
        previousVersion: target.version,
      },
    });
    return ok({ item: { id, version: restored.version, iv: restored.iv, ciphertext: restored.ciphertext } });
  } catch (error) {
    return handleError(error);
  }
}
