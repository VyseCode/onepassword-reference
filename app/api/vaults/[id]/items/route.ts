import { Types } from "mongoose";
import { z } from "zod";
import { getVaultAccess } from "@/lib/access";
import { Item } from "@/models/Item";
import { connectDB } from "@/lib/db";
import { handleError, ok, readJson, requireUser } from "@/lib/api";
import { cursorFilter, pageOf, parsePage } from "@/lib/queries";
import { createItemSchema } from "@/lib/validation";
import { logAudit } from "@/lib/audit";

const typeFilter = z.enum(["login", "note", "card"]);

export async function GET(request: Request, context: RouteContext<"/api/vaults/[id]/items">) {
  try {
    const session = await requireUser();
    const { id } = await context.params;
    await getVaultAccess(id, session.userId);
    const params = new URL(request.url).searchParams;
    const { limit, cursor } = parsePage(params);
    const rawType = params.get("type");
    const type = rawType ? typeFilter.parse(rawType) : null;

    const docs = (await Item.find({
      $and: [
        { vault: new Types.ObjectId(id) },
        ...(type ? [{ type }] : []),
        cursorFilter(cursor),
      ],
    })
      .select("vault type iv ciphertext version author createdAt updatedAt")
      .sort({ _id: -1 })
      .limit(limit + 1)
      .lean()) as unknown as Array<{
      _id: Types.ObjectId;
      vault: Types.ObjectId;
      type: "login" | "note" | "card";
      iv: string;
      ciphertext: string;
      version: number;
      author: Types.ObjectId;
      createdAt: Date;
      updatedAt: Date;
    }>;

    const page = pageOf(docs, limit);
    return ok({
      items: page.items.map((item) => ({
        id: item._id.toString(),
        vault: item.vault.toString(),
        type: item.type,
        iv: item.iv,
        ciphertext: item.ciphertext,
        version: item.version,
        author: item.author.toString(),
        createdAt: item.createdAt.toISOString(),
        updatedAt: item.updatedAt.toISOString(),
      })),
      nextCursor: page.nextCursor,
    });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request, context: RouteContext<"/api/vaults/[id]/items">) {
  try {
    const session = await requireUser();
    const { id } = await context.params;
    const vault = await getVaultAccess(id, session.userId, "write");
    const body = createItemSchema.parse(await readJson(request));
    await connectDB();

    const item = await Item.create({
      vault: vault._id,
      type: body.type,
      iv: body.iv,
      ciphertext: body.ciphertext,
      version: 1,
      author: session.userId,
    });
    await logAudit({
      actor: session.userId,
      action: "item.created",
      vault: id,
      item: item._id.toString(),
      meta: { itemType: body.type },
    });
    return ok(
      {
        item: {
          id: item._id.toString(),
          vault: id,
          type: item.type,
          iv: item.iv,
          ciphertext: item.ciphertext,
          version: item.version,
          createdAt: item.createdAt.toISOString(),
          updatedAt: item.updatedAt.toISOString(),
        },
      },
      201,
    );
  } catch (error) {
    return handleError(error);
  }
}
