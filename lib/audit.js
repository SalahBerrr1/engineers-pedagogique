import { prisma } from "@/lib/prisma";

/**
 * RG-16 Audit Trail helper.
 * Never throws so an audit write failure cannot break the primary business action.
 */
export async function writeAudit({
  actor,
  actorId = null,
  actorRole = "SYSTEM",
  action,
  objectType,
  objectId = null,
  before = null,
  after = null,
  reason = null,
}) {
  try {
    const resolvedActorId = actor?.id ?? actorId ?? null;
    const resolvedRole = String(actor?.role || actorRole || "SYSTEM");
    await prisma.auditLog.create({
      data: {
        actorId: Number.isInteger(resolvedActorId) ? resolvedActorId : null,
        actorRole: resolvedRole,
        action: String(action || "UNKNOWN"),
        objectType: String(objectType || "UNKNOWN"),
        objectId: objectId !== null && objectId !== undefined ? String(objectId) : null,
        before: before ?? undefined,
        after: after ?? undefined,
        reason: reason ? String(reason).trim() : null,
      },
    });
  } catch (err) {
    console.error("[Audit] writeAudit failed:", err?.message || "Unknown error");
  }
}
