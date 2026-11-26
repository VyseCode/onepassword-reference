import { Types } from "mongoose";
import { ApiError } from "@/lib/api";

export type PageParams = { limit: number; cursor: string | null };

export function parsePage(params: URLSearchParams): PageParams {
  const raw = params.get("limit");
  const limit = raw === null ? 20 : Number(raw);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new ApiError("limit must be an integer between 1 and 100", 400);
  }
  const cursor = params.get("cursor");
  if (cursor && !Types.ObjectId.isValid(cursor)) {
    throw new ApiError("Invalid cursor", 400);
  }
  return { limit, cursor: cursor ?? null };
}

export function cursorFilter(cursor: string | null): Record<string, unknown> {
  return cursor ? { _id: { $lt: new Types.ObjectId(cursor) } } : {};
}

export function pageOf<T extends { _id: Types.ObjectId }>(docs: T[], limit: number) {
  const hasMore = docs.length > limit;
  const items = docs.slice(0, limit);
  return {
    items,
    nextCursor: hasMore ? items[items.length - 1]._id.toString() : null,
  };
}
