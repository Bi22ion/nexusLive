import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  SettlementError,
  SettlementUnavailableError,
  settleDiamondCharge,
} from "@/lib/server/diamondSettlement";
import { writeAuditLog } from "@/lib/server/auditLog";
import { enforceRateLimit, rateLimitResponseHeaders } from "@/lib/server/rateLimit";
import {
  getClientIp,
  getRequestId,
  hashIp,
} from "@/lib/server/requestContext";

const ALLOWED_TIP_AMOUNTS = new Set([10, 50, 100, 500]);
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDEMPOTENCY_PATTERN = /^[A-Za-z0-9_.:-]{8,120}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function tipFailure(message: string) {
  if (message.includes("insufficient_tokens")) {
    return NextResponse.json(
      { error: "Not enough tokens for this tip." },
      { status: 400 }
    );
  }
  if (message.includes("tokens_amount_must_be_positive")) {
    return NextResponse.json({ error: "Invalid tip amount." }, { status: 400 });
  }
  if (message.includes("platform_config_missing")) {
    return NextResponse.json(
      { error: "Tipping is temporarily unavailable." },
      { status: 503 }
    );
  }
  return NextResponse.json(
    { error: "Could not process tip right now." },
    { status: 502 }
  );
}

export async function POST(request: Request) {
  const requestId = getRequestId(request);
  const ipHash = hashIp(getClientIp(request));

  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }

    if (!isRecord(body)) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }

    const streamId = typeof body.streamId === "string" ? body.streamId : "";
    const amount = body.amount;
    if (!UUID_PATTERN.test(streamId)) {
      return NextResponse.json({ error: "Invalid stream" }, { status: 400 });
    }
    if (
      typeof amount !== "number" ||
      !Number.isInteger(amount) ||
      !ALLOWED_TIP_AMOUNTS.has(amount)
    ) {
      return NextResponse.json({ error: "Unsupported tip amount" }, { status: 400 });
    }

    const idempotencyHeader = request.headers.get("idempotency-key")?.trim();
    if (idempotencyHeader && !IDEMPOTENCY_PATTERN.test(idempotencyHeader)) {
      return NextResponse.json({ error: "Invalid idempotency key" }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) {
      return NextResponse.json(
        { error: "Sign in to send a tip." },
        { status: 401 }
      );
    }
    const userId = auth.user.id;

    const admin = createAdminClient();
    if (!admin) {
      return NextResponse.json(
        { error: "Tipping is temporarily unavailable." },
        { status: 503 }
      );
    }

    const limit = await enforceRateLimit(admin, {
      key: `tip:${userId}`,
      limit: 30,
      windowSeconds: 60,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "rate_limited", retryAfterSeconds: limit.retryAfterSeconds },
        { status: 429, headers: rateLimitResponseHeaders(limit) }
      );
    }

    const { data: stream, error: streamError } = await supabase
      .from("program_schedule")
      .select("id, host, status")
      .eq("id", streamId)
      .maybeSingle();

    if (streamError) {
      return NextResponse.json(
        { error: "Could not verify this room right now." },
        { status: 502 }
      );
    }
    if (!stream || stream.status !== "live") {
      return NextResponse.json(
        { error: "This room is not live right now." },
        { status: 409 }
      );
    }

    const { data: creatorByUser } = await admin
      .from("creators")
      .select("id")
      .eq("user_id", stream.host)
      .maybeSingle();
    let creatorId = creatorByUser?.id as string | undefined;
    if (!creatorId) {
      const { data: creatorById } = await admin
        .from("creators")
        .select("id")
        .eq("id", stream.host)
        .maybeSingle();
      creatorId = creatorById?.id as string | undefined;
    }

    if (creatorId) {
      const idempotencyKey = idempotencyHeader
        ? `tip:${userId}:${idempotencyHeader}`
        : `tip:${userId}:${randomUUID()}`;

      try {
        const result = await settleDiamondCharge(admin, {
          payerId: userId,
          creatorId,
          sourceType: "tip",
          sourceId: streamId,
          grossDiamonds: amount,
          idempotencyKey,
        });

        await writeAuditLog(admin, {
          actorUserId: userId,
          action: result.alreadyProcessed
            ? "tip_duplicate_confirmed"
            : "tip_settled",
          entityType: "program_schedule",
          entityId: streamId,
          severity: "info",
          requestId,
          ipHash,
          metadata: {
            ledgerId: result.ledgerId,
            grossDiamonds: result.grossDiamonds,
            creatorDiamonds: result.creatorDiamonds,
            platformDiamonds: result.platformDiamonds,
            payoutStatus: result.payoutStatus,
            alreadyProcessed: result.alreadyProcessed,
          },
        });

        return NextResponse.json({
          ok: true,
          result: {
            host_diamonds: result.creatorDiamonds,
            creator_diamonds: result.creatorDiamonds,
            platform_diamonds: result.platformDiamonds,
            gross_diamonds: result.grossDiamonds,
            payout_status: result.payoutStatus,
            remaining_balance: result.remainingBalance,
            ledger_id: result.ledgerId,
            already_processed: result.alreadyProcessed,
          },
        });
      } catch (error) {
        if (error instanceof SettlementError) {
          if (error.code === "insufficient_diamonds") {
            const { data: wallet } = await admin
              .from("diamond_wallets")
              .select("balance")
              .eq("user_id", userId)
              .maybeSingle();
            await writeAuditLog(admin, {
              actorUserId: userId,
              action: "tip_insufficient_diamonds",
              entityType: "program_schedule",
              entityId: streamId,
              severity: "info",
              requestId,
              ipHash,
              metadata: { required: amount, balance: Number(wallet?.balance ?? 0) },
            });
            return NextResponse.json(
              {
                error: "insufficient_diamonds",
                message: "Not enough diamonds for this tip.",
                balance: Number(wallet?.balance ?? 0),
                required: amount,
              },
              { status: 402 }
            );
          }

          await writeAuditLog(admin, {
            actorUserId: userId,
            action: "tip_failed",
            entityType: "program_schedule",
            entityId: streamId,
            severity: "warn",
            requestId,
            ipHash,
            metadata: { code: error.code },
          });
          return NextResponse.json(
            { error: "Could not process tip right now." },
            { status: 502 }
          );
        }

        if (!(error instanceof SettlementUnavailableError)) {
          throw error;
        }

        // Pre-0013 schema: keep the existing token gift flow working.
        await writeAuditLog(admin, {
          actorUserId: userId,
          action: "tip_legacy_path",
          entityType: "program_schedule",
          entityId: streamId,
          severity: "warn",
          requestId,
          ipHash,
          metadata: { reason: "settlement_schema_missing" },
        });
      }
    }

    const { data, error } = await admin.rpc("process_gift", {
      p_pk_session_id: null,
      p_from_user_id: userId,
      p_to_host_id: stream.host,
      p_tokens_amount: amount,
      p_org_id: null,
    });

    if (error) {
      await writeAuditLog(admin, {
        actorUserId: userId,
        action: "tip_legacy_failed",
        entityType: "program_schedule",
        entityId: streamId,
        severity: "warn",
        requestId,
        ipHash,
        metadata: { amount, message: (error.message || "").slice(0, 200) },
      });
      return tipFailure(error.message || "");
    }

    await writeAuditLog(admin, {
      actorUserId: userId,
      action: "tip_legacy_settled",
      entityType: "program_schedule",
      entityId: streamId,
      severity: "info",
      requestId,
      ipHash,
      metadata: { amount },
    });

    return NextResponse.json({ ok: true, result: data });
  } catch {
    return NextResponse.json(
      { error: "Could not process tip right now." },
      { status: 500 }
    );
  }
}
