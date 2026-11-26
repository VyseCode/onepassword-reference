import { Types } from "mongoose";
import { getVaultAccess } from "@/lib/access";
import { Item } from "@/models/Item";
import { ItemVersion } from "@/models/ItemVersion";
import { fail, handleError, ok, requireUser } from "@/lib/api";
import { cursorFilter, pageOf, parsePage } from "@/lib/queries";

export async function GET(request: Request, context: RouteContext<"/api/items/[id]/versions">) {
  try {
    const session = await requireUser();
    const { id } = await context.params;
    const item = (await Item.findById(id).select("vault").lean()) as {
      vault: { toString(): string };
    } | null;
    if (!item) return fail("Item not found", 404);
    await getVaultAccess(item.vault.toString(), session.userId);
    const { limit, cursor } = parsePage(new URL(request.url).searchParams);

    const docs = (await ItemVersion.find({
      $and: [{ item: id }, cursorFilter(cursor)],
    })
      .select("version iv ciphertext changedBy createdAt")
      .sort({ _id: -1 })
      .limit(limit + 1)
      .lean()) as Array<{
      _id: Types.ObjectId;
      version: number;
      iv: string;
      ciphertext: string;
      changedBy: Types.ObjectId;
      createdAt: Date;
    }>;

    const page = pageOf(docs, limit);
    return ok({
      versions: page.items.map((version) => ({
        id: version._id.toString(),
        version: version.version,
        iv: version.iv,
        ciphertext: version.ciphertext,
        changedBy: version.changedBy.toString(),
        createdAt: version.createdAt.toISOString(),
      })),
      nextCursor: page.nextCursor,
    });
  } catch (error) {
    return handleError(error);
  }
}
