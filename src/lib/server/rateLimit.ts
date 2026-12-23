import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingSchemaError } from "@/lib/server/diamondSettlement";

export interface RateLimitRule {
  key: string;
  limit: number;
  windowSeconds: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

interface MemoryBucket {
  windowStart: number;
  count: number;
}

const memoryBuckets = new Map<string, MemoryBucket>();

function memoryRateLimit(rule: RateLimitRule): RateLimitResult {
  const now = Date.now();
  const windowMs = rule.windowSeconds * 1000;
  const windowStart = Math.floor(now / windowMs) * windowMs;
  const current = memoryBuckets.get(rule.key);

  let count: number;
  if (!current || current.windowStart !== windowStart) {
    count = 1;
    memoryBuckets.set(rule.key, { windowStart, count });
  } else {
    count = current.count + 1;
    current.count = count;
  }

  if (memoryBuckets.size > 5000) {
    for (const [key, bucket] of memoryBuckets) {
      if (Date.now() - bucket.windowStart > windowMs * 2) {
        memoryBuckets.delete(key);
      }
    }
  }

  const allowed = count <= rule.limit;
  const retryAfterSeconds = allowed
    ? 0
    : Math.max(1, Math.ceil((windowStart + windowMs - now) / 1000));

  return {
    allowed,
    limit: rule.limit,
    remaining: Math.max(0, rule.limit - count),
    retryAfterSeconds,
  };
}

function parseLimitResult(
  data: unknown,
  fallback: RateLimitRule
): RateLimitResult {
  if (data && typeof data === "object") {
    const record = data as Record<string, unknown>;
    const allowed = Boolean(record.allowed);
    const remaining = Number(record.remaining);
    const retry = Number(record.retry_after_seconds);
    return {
      allowed,
      limit: Number.isFinite(Number(record.limit)) ? Number(record.limit) : fallback.limit,
      remaining: Number.isFinite(remaining) ? Math.max(0, remaining) : 0,
      retryAfterSeconds:
        !allowed && Number.isFinite(retry) ? Math.max(1, retry) : 0,
    };
  }
  return memoryRateLimit(fallback);
}

/**
 * Basic fixed-window limiter. Uses the database counter when the settlement
 * migration is applied (shared across serverless instances) and falls back to
 * an in-process bucket so routes stay protected before the migration runs.
 */
export async function enforceRateLimit(
  admin: SupabaseClient | null,
  rule: RateLimitRule
): Promise<RateLimitResult> {
  if (admin) {
    try {
      const { data, error } = await admin.rpc("consume_rate_limit", {
        p_key: rule.key,
        p_limit: rule.limit,
        p_window_seconds: rule.windowSeconds,
      });
      if (!error && data) {
        return parseLimitResult(data, rule);
      }
      if (error && !isMissingSchemaError(error)) {
        console.error("[rate-limit] rpc failed, using memory fallback", {
          code: error.code,
          message: error.message,
        });
      }
    } catch (error) {
      console.error("[rate-limit] unexpected rpc error, using memory fallback", error);
    }
  }
  return memoryRateLimit(rule);
}

export function rateLimitResponseHeaders(
  result: RateLimitResult
): Record<string, string> {
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(result.limit),
    "X-RateLimit-Remaining": String(result.remaining),
  };
  if (!result.allowed && result.retryAfterSeconds > 0) {
    headers["Retry-After"] = String(result.retryAfterSeconds);
  }
  return headers;
}
