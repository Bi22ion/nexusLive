import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingSchemaError } from "@/lib/server/diamondSettlement";

export type AuditSeverity = "info" | "warn" | "error" | "critical";

export interface AuditLogEntry {
  actorUserId?: string | null;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  severity?: AuditSeverity;
  requestId?: string | null;
  ipHash?: string | null;
  metadata?: Record<string, unknown>;
}

const SENSITIVE_KEY_PATTERN =
  /(phone|secret|signature|token|authorization|password|payload|account)/i;

function sanitizeMetadata(
  value: unknown,
  depth = 0
): unknown {
  if (depth > 3) return "[truncated]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return value.length > 300 ? `${value.slice(0, 300)}…` : value;
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) {
    return value.slice(0, 25).map((item) => sanitizeMetadata(item, depth + 1));
  }
  if (typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (key === "settlement_phone" || key === "settlementPhone") {
        result[key] = "[redacted]";
        continue;
      }
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        result[key] = "[redacted]";
        continue;
      }
      result[key] = sanitizeMetadata(item, depth + 1);
    }
    return result;
  }
  return String(value);
}

/**
 * Writes a row to public.audit_logs. Falls back to a structured server log
 * before the settlement migration is applied so failures are still traceable.
 * Never throws: audit logging must not break a payment response.
 */
export async function writeAuditLog(
  admin: SupabaseClient | null,
  entry: AuditLogEntry
): Promise<void> {
  const row = {
    actor_user_id: entry.actorUserId ?? null,
    action: entry.action,
    entity_type: entry.entityType ?? null,
    entity_id: entry.entityId ?? null,
    severity: entry.severity ?? "info",
    request_id: entry.requestId ?? null,
    ip_hash: entry.ipHash ?? null,
    metadata: sanitizeMetadata(entry.metadata ?? {}) as Record<string, unknown>,
  };

  if (admin) {
    try {
      const { error } = await admin.from("audit_logs").insert(row);
      if (!error) return;
      if (!isMissingSchemaError(error)) {
        console.error("[audit] insert failed", {
          code: error.code,
          message: error.message,
          action: row.action,
        });
      }
    } catch (error) {
      console.error("[audit] unexpected insert error", error);
    }
  }

  console.error(
    JSON.stringify({
      at: "nexuslive.audit",
      created_at: new Date().toISOString(),
      ...row,
    })
  );
}
