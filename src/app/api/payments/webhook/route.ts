import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  creditDiamondTopup,
  isMissingSchemaError,
  SettlementUnavailableError,
} from "@/lib/server/diamondSettlement";
import { writeAuditLog } from "@/lib/server/auditLog";
import { enforceRateLimit, rateLimitResponseHeaders } from "@/lib/server/rateLimit";
import {
  getClientIp,
  getRequestId,
  hashIp,
  hashPayload,
} from "@/lib/server/requestContext";
import {
  getWebhookSecret,
  parseUgxAmount,
  readSignatureHeader,
  verifyWebhookSignature,
} from "@/lib/server/paymentWebhook";

export const dynamic = "force-dynamic";

const SUCCESS_STATUSES = new Set(["success", "successful", "completed", "paid", "settled"]);
const FAILURE_STATUSES = new Set([
  "failed",
  "failure",
  "cancelled",
  "canceled",
  "reversed",
  "rejected",
]);
const PENDING_STATUSES = new Set(["pending", "processing", "initiated"]);

const webhookSchema = z.object({
  provider: z.string().trim().min(1).max(40).optional(),
  eventId: z.string().trim().min(1).max(160).optional(),
  transactionId: z.string().trim().min(1).max(160),
  providerRef: z.string().trim().min(1).max(120).optional(),
  reference: z.string().trim().min(1).max(120).optional(),
  status: z.string().trim().min(1).max(40),
  amount: z.union([z.number(), z.string()]).optional(),
  value: z.union([z.number(), z.string()]).optional(),
  phoneNumber: z.string().trim().max(40).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

type TopupRow = {
  id: string;
  user_id: string;
  provider_ref: string | null;
  amount_ugx: number | string;
  diamonds_credited: number;
  status: string;
};

function metadataString(
  metadata: Record<string, unknown> | undefined,
  keys: string[]
): string | undefined {
  if (!metadata) return undefined;
  for (const key of keys) {
    const value = metadata[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return undefined;
}

export async function POST(request: Request) {
  const requestId = getRequestId(request);
  const ipHash = hashIp(getClientIp(request));
  const admin = createAdminClient();

  if (!admin) {
    return NextResponse.json(
      { error: "payment_verification_unavailable" },
      { status: 503 }
    );
  }

  const { secret, variable } = getWebhookSecret();
  if (!secret) {
    await writeAuditLog(admin, {
      action: "payment_webhook_rejected",
      entityType: "payment_webhook",
      severity: "critical",
      requestId,
      ipHash,
      metadata: { reason: "webhook_secret_missing", variable },
    });
    return NextResponse.json(
      {
        error: "webhook_verification_not_configured",
        message: `${variable} must be configured with at least 16 characters before payment webhooks are accepted.`,
      },
      { status: 503 }
    );
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  if (!verifyWebhookSignature(rawBody, readSignatureHeader(request), secret)) {
    await writeAuditLog(admin, {
      action: "payment_webhook_rejected",
      entityType: "payment_webhook",
      severity: "warn",
      requestId,
      ipHash,
      metadata: { reason: "invalid_signature" },
    });
    return NextResponse.json({ error: "invalid_signature" }, { status: 401 });
  }

  const limit = await enforceRateLimit(admin, {
    key: `webhook:${ipHash ?? "unknown"}`,
    limit: 240,
    windowSeconds: 60,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "rate_limited", retryAfterSeconds: limit.retryAfterSeconds },
      { status: 429, headers: rateLimitResponseHeaders(limit) }
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const parsed = webhookSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_payload" }, { status: 400 });
  }

  const payload = parsed.data;
  const provider = payload.provider || "mtn_momo";
  const normalizedStatus = payload.status.toLowerCase();
  const providerRef =
    payload.providerRef ||
    payload.reference ||
    metadataString(payload.metadata, ["providerRef", "provider_ref", "reference"]);
  const topupId = metadataString(payload.metadata, ["topupId", "topup_id"]);
  const eventId =
    payload.eventId || `txn:${payload.transactionId}:${normalizedStatus}`;
  const payloadHash = hashPayload(rawBody);

  let topup: TopupRow | null = null;

  if (providerRef) {
    const { data, error } = await admin
      .from("diamond_topups")
      .select("id, user_id, provider_ref, amount_ugx, diamonds_credited, status")
      .eq("provider_ref", providerRef)
      .maybeSingle();
    if (error && !isMissingSchemaError(error)) {
      console.error("[payments/webhook] topup lookup failed", error);
      return NextResponse.json({ error: "lookup_failed" }, { status: 500 });
    }
    topup = (data as TopupRow | null) ?? null;
  } else if (topupId) {
    const { data, error } = await admin
      .from("diamond_topups")
      .select("id, user_id, provider_ref, amount_ugx, diamonds_credited, status")
      .eq("id", topupId)
      .maybeSingle();
    if (error && !isMissingSchemaError(error)) {
      console.error("[payments/webhook] topup lookup by id failed", error);
      return NextResponse.json({ error: "lookup_failed" }, { status: 500 });
    }
    topup = (data as TopupRow | null) ?? null;
  } else {
    return NextResponse.json({ error: "provider_ref_required" }, { status: 400 });
  }

  if (!topup) {
    await writeAuditLog(admin, {
      action: "payment_webhook_topup_not_found",
      entityType: "payment_webhook",
      entityId: eventId,
      severity: "warn",
      requestId,
      ipHash,
      metadata: { provider, transactionId: payload.transactionId },
    });
    return NextResponse.json({ error: "topup_not_found" }, { status: 404 });
  }

  type WebhookEventRow = { id: string; status: string; topup_id: string | null };
  let eventRow: WebhookEventRow | null = null;

  const { data: insertedEvent, error: insertEventError } = await admin
    .from("payment_webhook_events")
    .insert({
      provider,
      provider_event_id: eventId,
      transaction_id: payload.transactionId,
      topup_id: topup.id,
      status: "received",
      payload_hash: payloadHash,
    })
    .select("id, status, topup_id")
    .single();

  if (insertEventError) {
    if (isMissingSchemaError(insertEventError)) {
      await writeAuditLog(admin, {
        action: "payment_webhook_rejected",
        entityType: "payment_webhook",
        entityId: eventId,
        severity: "error",
        requestId,
        ipHash,
        metadata: { reason: "settlement_schema_missing" },
      });
      return NextResponse.json(
        { error: "payment_verification_unavailable" },
        { status: 503 }
      );
    }
    if (insertEventError.code === "23505") {
      const { data: existing } = await admin
        .from("payment_webhook_events")
        .select("id, status, topup_id")
        .eq("provider", provider)
        .eq("provider_event_id", eventId)
        .maybeSingle();
      eventRow = (existing as WebhookEventRow | null) ?? null;
      if (!eventRow) {
        return NextResponse.json({ error: "event_lookup_failed" }, { status: 500 });
      }
      if (["processed", "verified", "rejected"].includes(eventRow.status)) {
        return NextResponse.json({ received: true, duplicate: true });
      }
      const { error: resetError } = await admin
        .from("payment_webhook_events")
        .update({ status: "received", error: null, processed_at: null })
        .eq("id", eventRow.id);
      if (resetError) {
        console.error("[payments/webhook] event reset failed", resetError);
      }
    } else {
      console.error("[payments/webhook] event insert failed", insertEventError);
      return NextResponse.json({ error: "event_record_failed" }, { status: 500 });
    }
  } else {
    eventRow = (insertedEvent as WebhookEventRow | null) ?? null;
  }

  const eventRecordId = eventRow?.id ?? null;
  const db = admin;

  async function finalizeEvent(
    status: "verified" | "processed" | "failed" | "rejected",
    error?: string
  ) {
    if (!eventRecordId) return;
    await db
      .from("payment_webhook_events")
      .update({
        status,
        error: error ?? null,
        processed_at: status === "verified" ? null : new Date().toISOString(),
      })
      .eq("id", eventRecordId);
  }

  if (PENDING_STATUSES.has(normalizedStatus)) {
    return NextResponse.json({ received: true, pending: true });
  }

  if (FAILURE_STATUSES.has(normalizedStatus)) {
    if (topup.status === "pending") {
      await admin
        .from("diamond_topups")
        .update({ status: "failed" })
        .eq("id", topup.id)
        .eq("status", "pending");
    }
    await finalizeEvent("failed", "provider_reported_failure");
    await writeAuditLog(admin, {
      actorUserId: topup.user_id,
      action: "diamond_topup_failed",
      entityType: "diamond_topups",
      entityId: topup.id,
      severity: "warn",
      requestId,
      ipHash,
      metadata: {
        provider,
        transactionId: payload.transactionId,
        providerStatus: normalizedStatus,
      },
    });
    return NextResponse.json({ received: true });
  }

  if (!SUCCESS_STATUSES.has(normalizedStatus)) {
    await finalizeEvent("rejected", "unsupported_status");
    return NextResponse.json({ error: "unsupported_status" }, { status: 422 });
  }

  const paidAmount = parseUgxAmount(payload.amount ?? payload.value);
  if (paidAmount === null) {
    await finalizeEvent("failed", "invalid_amount");
    await writeAuditLog(admin, {
      actorUserId: topup.user_id,
      action: "diamond_topup_amount_invalid",
      entityType: "diamond_topups",
      entityId: topup.id,
      severity: "warn",
      requestId,
      ipHash,
      metadata: { provider, transactionId: payload.transactionId },
    });
    return NextResponse.json({ error: "invalid_amount" }, { status: 422 });
  }

  const expectedAmount = Number(topup.amount_ugx);
  if (!Number.isFinite(expectedAmount) || expectedAmount <= 0) {
    await finalizeEvent("failed", "topup_amount_invalid");
    return NextResponse.json({ error: "topup_amount_invalid" }, { status: 500 });
  }

  try {
    await finalizeEvent("verified");
    const result = await creditDiamondTopup(admin, {
      provider,
      providerTransactionId: payload.transactionId,
      providerRef: topup.provider_ref || providerRef || "",
      paidAmountUgx: paidAmount,
      diamondsCredited: Number(topup.diamonds_credited),
      payloadHash,
    });

    if (!result.ok) {
      await finalizeEvent("failed", result.error || "verification_failed");
      await writeAuditLog(admin, {
        actorUserId: topup.user_id,
        action: "diamond_topup_rejected",
        entityType: "diamond_topups",
        entityId: topup.id,
        severity: "warn",
        requestId,
        ipHash,
        metadata: {
          provider,
          transactionId: payload.transactionId,
          reason: result.error || "verification_failed",
          expectedAmountUgx: expectedAmount,
          paidAmountUgx: paidAmount,
        },
      });
      return NextResponse.json(
        { error: result.error || "verification_failed" },
        { status: 422 }
      );
    }

    await finalizeEvent("processed");
    await writeAuditLog(admin, {
      actorUserId: topup.user_id,
      action: result.alreadyProcessed
        ? "diamond_topup_duplicate_confirmed"
        : "diamond_topup_verified",
      entityType: "diamond_topups",
      entityId: topup.id,
      severity: "info",
      requestId,
      ipHash,
      metadata: {
        provider,
        transactionId: payload.transactionId,
        amountUgx: paidAmount,
        diamondsCredited: result.diamondsCredited,
        alreadyProcessed: result.alreadyProcessed,
      },
    });

    return NextResponse.json({
      received: true,
      verified: true,
      duplicate: result.alreadyProcessed,
      topupId: result.topupId,
      diamondsCredited: result.diamondsCredited,
    });
  } catch (error) {
    if (error instanceof SettlementUnavailableError) {
      // Retry-friendly: leave the event failed so a later provider retry can
      // be processed once the migration is applied. Nothing was credited.
      await finalizeEvent("failed", "settlement_unavailable");
      await writeAuditLog(admin, {
        actorUserId: topup.user_id,
        action: "diamond_topup_verification_unavailable",
        entityType: "diamond_topups",
        entityId: topup.id,
        severity: "error",
        requestId,
        ipHash,
        metadata: { provider, transactionId: payload.transactionId },
      });
      return NextResponse.json(
        { error: "payment_verification_unavailable" },
        { status: 503 }
      );
    }

    console.error("[payments/webhook] verification failed", error);
    await finalizeEvent("failed", "verification_error");
    await writeAuditLog(admin, {
      actorUserId: topup.user_id,
      action: "diamond_topup_verification_error",
      entityType: "diamond_topups",
      entityId: topup.id,
      severity: "error",
      requestId,
      ipHash,
      metadata: {
        provider,
        transactionId: payload.transactionId,
        message: error instanceof Error ? error.message.slice(0, 200) : "unknown",
      },
    });
    return NextResponse.json({ error: "verification_failed" }, { status: 500 });
  }
}
