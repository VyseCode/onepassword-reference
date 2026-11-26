import { Types } from "mongoose";
import { connectDB } from "@/lib/db";
import { AuditEvent, type AuditAction } from "@/models/AuditEvent";

const allowedMetaKeys = new Set([
  "role",
  "itemType",
  "version",
  "previousVersion",
  "result",
  "count",
  "method",
  "reason",
]);

export async function logAudit(input: {
  actor: string;
  action: AuditAction;
  vault?: string;
  item?: string;
  meta?: Record<string, string | number>;
}): Promise<void> {
  await connectDB();
  const meta: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(input.meta ?? {})) {
    if (!allowedMetaKeys.has(key)) continue;
    if (typeof value === "string") meta[key] = value.slice(0, 80);
    else if (typeof value === "number") meta[key] = value;
  }
  await AuditEvent.create({
    actor: new Types.ObjectId(input.actor),
    action: input.action,
    vault: input.vault ? new Types.ObjectId(input.vault) : undefined,
    item: input.item ? new Types.ObjectId(input.item) : undefined,
    meta,
  });
}
