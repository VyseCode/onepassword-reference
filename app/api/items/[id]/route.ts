import { Types } from "mongoose";
import { getVaultAccess } from "@/lib/access";
import { Item } from "@/models/Item";
import { ItemVersion } from "@/models/ItemVersion";
import { fail, handleError, ok, readJson, requireUser } from "@/lib/api";
import { updateItemSchema } from "@/lib/validation";
import { logAudit } from "@/lib/audit";

type Context = RouteContext<"/api/items/[id]">;

async function loadItem(id: string) {
  if (!Types.ObjectId.isValid(id)) return null;
  const doc = await Item.findById(id)
    .select("vault type iv ciphertext version")
    .lean();
  return doc as unknown as {
    _id: Types.ObjectId;
    vault: Types.ObjectId;
    type: "login" | "note" | "card";
    iv: string;
    ciphertext: string;
    version: number;
  } | null;
}

export async function GET(_request: Request, context: Context) {
  try {
    const session = await requireUser();
    const { id } = await context.params;
    const item = await loadItem(id);
    if (!item) return fail("Item not found", 404);
    await getVaultAccess(item.vault.toString(), session.userId);
    return ok({ item });
  } catch (error) {
    return handleError(error);
  }
}

export async function PATCH(request: Request, context: Context) {
  try {
    const session = await requireUser();
    const { id } = await context.params;
    const item = await loadItem(id);
    if (!item) return fail("Item not found", 404);
    await getVaultAccess(item.vault.toString(), session.userId, "write");
    const body = updateItemSchema.parse(await readJson(request));

    const updated = await Item.findOneAndUpdate(
      { _id: item._id, version: body.expectedVersion },
      { $set: { iv: body.iv, ciphertext: body.ciphertext }, $inc: { version: 1 } },
      { returnDocument: "after" },
    )
      .select("version iv ciphertext updatedAt")
      .lean();
    if (!updated) {
      return fail("This item changed since you opened it. Reload and try again.", 409);
    }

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
    await logAudit({
      actor: session.userId,
      action: "item.updated",
      vault: item.vault.toString(),
      item: id,
      meta: { itemType: item.type, version: updated.version },
    });
    return ok({ item: { id, version: updated.version, iv: updated.iv, ciphertext: updated.ciphertext } });
  } catch (error) {
    return handleError(error);
  }
}

export async function DELETE(_request: Request, context: Context) {
  try {
    const session = await requireUser();
    const { id } = await context.params;
    const item = await loadItem(id);
    if (!item) return fail("Item not found", 404);
    await getVaultAccess(item.vault.toString(), session.userId, "write");
    await Promise.all([
      Item.deleteOne({ _id: item._id }),
      ItemVersion.deleteMany({ item: item._id }),
    ]);
    await logAudit({
      actor: session.userId,
      action: "item.deleted",
      vault: item.vault.toString(),
      item: id,
      meta: { itemType: item.type },
    });
    return ok({ ok: true });
  } catch (error) {
    return handleError(error);
  }
}
