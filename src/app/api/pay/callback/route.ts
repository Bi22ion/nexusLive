import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  creditTokenPayment,
  SettlementUnavailableError,
} from "@/lib/server/diamondSettlement";
import { writeAuditLog } from "@/lib/server/auditLog";
import { enforceRateLimit, rateLimitResponseHeaders } from "@/lib/server/rateLimit";
import {
  getClientIp,
  getRequestId,
  hashIp,
} from "@/lib/server/requestContext";
import {
  getWebhookSecret,
  parseUgxAmount,
  readSignatureHeader,
  verifyWebhookSignature,
} from "@/lib/server/paymentWebhook";

export const dynamic = "force-dynamic";

const callbackSchema = z.object({
  status: z.string().trim().min(1).max(40),
  transactionId: z.string().trim().min(1).max(160),
  value: z.union([z.number(), z.string()]),
  phoneNumber: z.string().trim().max(40).optional(),
  metadata: z
    .object({
      userId: z.string().uuid(),
    })
    .passthrough(),
});

export async function POST(request: Request) {
  const requestId = getRequestId(request);
  const ipHash = hashIp(getClientIp(request));

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "payment_verification_unavailable" }, { status: 503 });
  }

  const { secret, variable } = getWebhookSecret();
  if (!secret) {
    await writeAuditLog(admin, {
      action: "token_payment_callback_rejected",
      entityType: "payment_callback",
      severity: "critical",
      requestId,
      ipHash,
      metadata: { reason: "webhook_secret_missing", variable },
    });
    return NextResponse.json(
      {
        error: "webhook_verification_not_configured",
        message: `${variable} must be configured before payment callbacks are accepted.`,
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
      action: "token_payment_callback_rejected",
      entityType: "payment_callback",
      severity: "warn",
      requestId,
      ipHash,
      metadata: { reason: "invalid_signature" },
    });
    return NextResponse.json({ error: "invalid_signature" }, { status: 401 });
  }

  const limit = await enforceRateLimit(admin, {
    key: `pay_callback:${ipHash ?? "unknown"}`,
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

  const parsed = callbackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_payload" }, { status: 400 });
  }

  const payload = parsed.data;
  if (payload.status !== "Success") {
    return NextResponse.json({ received: true });
  }

  const amount = parseUgxAmount(payload.value);
  const tokens = amount ? Math.floor(amount / 10) : 0;
  if (!amount || tokens <= 0) {
    return NextResponse.json({ error: "invalid_amount" }, { status: 422 });
  }

  const userId = payload.metadata.userId;

  try {
    const result = await creditTokenPayment(admin, {
      transactionId: payload.transactionId,
      userId,
      amountUgx: amount,
      tokens,
      phoneNumber: payload.phoneNumber ?? null,
    });

    await writeAuditLog(admin, {
      actorUserId: userId,
      action: result.alreadyProcessed
        ? "token_payment_duplicate_confirmed"
        : "token_payment_verified",
      entityType: "payment_logs",
      entityId: payload.transactionId,
      severity: "info",
      requestId,
      ipHash,
      metadata: {
        amountUgx: amount,
        tokens,
        alreadyProcessed: result.alreadyProcessed,
      },
    });

    return NextResponse.json({
      received: true,
      verified: true,
      duplicate: result.alreadyProcessed,
    });
  } catch (error) {
    if (!(error instanceof SettlementUnavailableError)) {
      console.error("[pay/callback] verification failed", error);
      await writeAuditLog(admin, {
        actorUserId: userId,
        action: "token_payment_verification_error",
        entityType: "payment_logs",
        entityId: payload.transactionId,
        severity: "error",
        requestId,
        ipHash,
        metadata: {
          message: error instanceof Error ? error.message.slice(0, 200) : "unknown",
        },
      });
      return NextResponse.json({ error: "verification_failed" }, { status: 500 });
    }

    // Pre-0013 schema fallback: keep the legacy flow but verify the payment
    // once per transaction before crediting tokens.
    await writeAuditLog(admin, {
      actorUserId: userId,
      action: "token_payment_legacy_path",
      entityType: "payment_logs",
      entityId: payload.transactionId,
      severity: "warn",
      requestId,
      ipHash,
      metadata: { reason: "settlement_schema_missing", amountUgx: amount, tokens },
    });

    const { data: existingRows } = await admin
      .from("payment_logs")
      .select("id, status")
      .eq("transaction_id", payload.transactionId)
      .limit(1);
    const existing = existingRows?.[0] as { id: string; status: string | null } | undefined;

    if (existing?.status === "Success") {
      return NextResponse.json({ received: true, duplicate: true });
    }

    try {
      let logId = existing?.id ?? null;
      if (!logId) {
        const { data: inserted, error: insertError } = await admin
          .from("payment_logs")
          .insert({
            transaction_id: payload.transactionId,
            user_id: userId,
            amount,
            status: "Success",
            phone_number: payload.phoneNumber ?? null,
          })
          .select("id")
          .single();
        if (insertError?.code === "23505") {
          return NextResponse.json({ received: true, duplicate: true });
        }
        if (insertError || !inserted) throw insertError ?? new Error("log_insert_failed");
        logId = inserted.id as string;
      }

      const { error: incrementError } = await admin.rpc("increment_tokens", {
        row_id: userId,
        token_count: tokens,
      });

      if (incrementError) {
        await admin
          .from("payment_logs")
          .update({ status: "Failed" })
          .eq("id", logId);
        await writeAuditLog(admin, {
          actorUserId: userId,
          action: "token_payment_credit_failed",
          entityType: "payment_logs",
          entityId: payload.transactionId,
          severity: "error",
          requestId,
          ipHash,
          metadata: { message: (incrementError.message || "").slice(0, 200) },
        });
        return NextResponse.json({ error: "credit_failed" }, { status: 500 });
      }

      if (existing?.id) {
        await admin
          .from("payment_logs")
          .update({ status: "Success" })
          .eq("id", existing.id);
      }

      await writeAuditLog(admin, {
        actorUserId: userId,
        action: "token_payment_legacy_verified",
        entityType: "payment_logs",
        entityId: payload.transactionId,
        severity: "info",
        requestId,
        ipHash,
        metadata: { amountUgx: amount, tokens },
      });

      return NextResponse.json({ received: true });
    } catch (error) {
      console.error("[pay/callback] legacy verification failed", error);
      await writeAuditLog(admin, {
        actorUserId: userId,
        action: "token_payment_legacy_error",
        entityType: "payment_logs",
        entityId: payload.transactionId,
        severity: "error",
        requestId,
        ipHash,
        metadata: { message: error instanceof Error ? error.message.slice(0, 200) : "unknown" },
      });
      return NextResponse.json({ error: "verification_failed" }, { status: 500 });
    }
  }
}
