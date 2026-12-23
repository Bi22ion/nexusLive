import { NextResponse } from "next/server";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { toReplayView, type ReplayRow } from "@/lib/creatorEconomyServer";
import {
  chargeErrorResponse,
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

const schema = z.object({ replayId: z.string().uuid() });

const PENDING_CLAIM_TTL_MS = 15_000;

type UnlockClaim = {
  id: string;
  diamonds_paid: number | null;
  created_at: string | null;
};

async function currentDiamondBalance(
  admin: SupabaseClient | null,
  userId: string
): Promise<number> {
  if (!admin) return 0;
  const { data } = await admin
    .from("diamond_wallets")
    .select("balance")
    .eq("user_id", userId)
    .maybeSingle();
  return Number(data?.balance ?? 0);
}

async function grantVerifiedUnlock(
  admin: SupabaseClient,
  replayId: string,
  userId: string,
  price: number
): Promise<boolean> {
  const { data: existing } = await admin
    .from("replay_unlocks")
    .select("id")
    .eq("replay_id", replayId)
    .eq("user_id", userId)
    .maybeSingle();

  if (existing?.id) {
    const { error } = await admin
      .from("replay_unlocks")
      .update({ diamonds_paid: price })
      .eq("id", existing.id);
    return !error;
  }

  let { error } = await admin.from("replay_unlocks").insert({
    replay_id: replayId,
    user_id: userId,
    diamonds_paid: price,
  });

  if (error?.code === "23505") {
    ({ error } = await admin
      .from("replay_unlocks")
      .update({ diamonds_paid: price })
      .eq("replay_id", replayId)
      .eq("user_id", userId));
  }
  return !error;
}

export async function POST(request: Request) {
  const requestId = getRequestId(request);
  const ipHash = hashIp(getClientIp(request));

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid replay." }, { status: 400 });
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      return NextResponse.json({ error: "auth_required" }, { status: 401 });
    }
    const userId = auth.user.id;

    const admin = createAdminClient();
    if (!admin) {
      return NextResponse.json(
        { error: "Replay unlocks are temporarily unavailable." },
        { status: 503 }
      );
    }

    const limit = await enforceRateLimit(admin, {
      key: `replay_unlock:${userId}`,
      limit: 20,
      windowSeconds: 60,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "rate_limited", retryAfterSeconds: limit.retryAfterSeconds },
        { status: 429, headers: rateLimitResponseHeaders(limit) }
      );
    }

    const { data: replayData, error: replayError } = await admin
      .from("creator_replays")
      .select("*")
      .eq("id", parsed.data.replayId)
      .maybeSingle();

    if (replayError) {
      console.error("[creator/replays/unlock] replay lookup failed", replayError);
      return NextResponse.json(
        { error: "Could not load this replay." },
        { status: 500 }
      );
    }
    if (!replayData) {
      return NextResponse.json({ error: "Replay not found." }, { status: 404 });
    }

    const replay = replayData as ReplayRow;
    const price = Math.max(0, Number(replay.diamond_price ?? 0));
    const isFree = !replay.is_locked || price <= 0;

    const { data: creator } = await admin
      .from("creators")
      .select("user_id")
      .eq("id", replay.creator_id)
      .maybeSingle();
    const isOwner = creator?.user_id === userId;

    if (isFree || isOwner) {
      return NextResponse.json({
        unlocked: true,
        alreadyUnlocked: true,
        replay: toReplayView(replay, { unlocked: true, revealMedia: true }),
        remainingBalance: null,
      });
    }

    const { data: existingData } = await admin
      .from("replay_unlocks")
      .select("id, diamonds_paid, created_at")
      .eq("replay_id", replay.id)
      .eq("user_id", userId)
      .maybeSingle();
    const existing = existingData as UnlockClaim | null;

    if (existing && Number(existing.diamonds_paid ?? 0) > 0) {
      return NextResponse.json({
        unlocked: true,
        alreadyUnlocked: true,
        replay: toReplayView(replay, { unlocked: true, revealMedia: true }),
        remainingBalance: await currentDiamondBalance(admin, userId),
      });
    }

    const idempotencyKey = `replay_unlock:${replay.id}:${userId}`;

    try {
      const result = await settleDiamondCharge(admin, {
        payerId: userId,
        creatorId: replay.creator_id,
        sourceType: "replay_unlock",
        sourceId: replay.id,
        grossDiamonds: price,
        idempotencyKey,
      });

      const granted = await grantVerifiedUnlock(admin, replay.id, userId, price);
      if (!granted) {
        await writeAuditLog(admin, {
          actorUserId: userId,
          action: "replay_unlock_grant_failed",
          entityType: "creator_replays",
          entityId: replay.id,
          severity: "critical",
          requestId,
          ipHash,
          metadata: { ledgerId: result.ledgerId, price },
        });
        return NextResponse.json(
          {
            error: "unlock_finalize_failed",
            message: "Payment succeeded but access could not be finalized. Retry to finish unlocking.",
          },
          { status: 502 }
        );
      }

      const remainingBalance =
        result.remainingBalance ?? (await currentDiamondBalance(admin, userId));

      await writeAuditLog(admin, {
        actorUserId: userId,
        action: result.alreadyProcessed
          ? "replay_unlock_duplicate_confirmed"
          : "replay_unlock_settled",
        entityType: "creator_replays",
        entityId: replay.id,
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
        unlocked: true,
        alreadyUnlocked: false,
        replay: toReplayView(replay, { unlocked: true, revealMedia: true }),
        remainingBalance,
      });
    } catch (error) {
      if (error instanceof SettlementError) {
        if (error.code === "insufficient_diamonds") {
          const balance = await currentDiamondBalance(admin, userId);
          await writeAuditLog(admin, {
            actorUserId: userId,
            action: "replay_unlock_insufficient_diamonds",
            entityType: "creator_replays",
            entityId: replay.id,
            severity: "info",
            requestId,
            ipHash,
            metadata: { required: price, balance },
          });
          return NextResponse.json(
            {
              error: "insufficient_diamonds",
              message: "Not enough diamonds for this replay.",
              balance,
              required: price,
            },
            { status: 402 }
          );
        }

        const mapped = chargeErrorResponse(error.code);
        await writeAuditLog(admin, {
          actorUserId: userId,
          action: "replay_unlock_failed",
          entityType: "creator_replays",
          entityId: replay.id,
          severity: "warn",
          requestId,
          ipHash,
          metadata: { code: error.code },
        });
        return NextResponse.json(mapped.body, { status: mapped.status });
      }

      if (!(error instanceof SettlementUnavailableError)) {
        throw error;
      }

      // Settlement migration not applied yet: keep the existing verified
      // unlock flow working until 0013 is deployed.
      await writeAuditLog(admin, {
        actorUserId: userId,
        action: "replay_unlock_legacy_path",
        entityType: "creator_replays",
        entityId: replay.id,
        severity: "warn",
        requestId,
        ipHash,
        metadata: { reason: "settlement_schema_missing" },
      });
    }

    // Legacy fallback (pre-0013 schema).
    if (existing) {
      const claimAge = existing.created_at
        ? Date.now() - new Date(existing.created_at).getTime()
        : 0;
      if (claimAge < PENDING_CLAIM_TTL_MS) {
        return NextResponse.json(
          { error: "unlock_in_progress", message: "This replay is being unlocked." },
          { status: 409 }
        );
      }
      await admin.from("replay_unlocks").delete().eq("id", existing.id);
    }

    // Reserve the unique unlock slot before charging so concurrent requests
    // cannot spend diamonds twice for the same replay.
    const { data: claimData, error: claimError } = await admin
      .from("replay_unlocks")
      .insert({
        replay_id: replay.id,
        user_id: userId,
        diamonds_paid: 0,
      })
      .select("id")
      .single();

    if (claimError || !claimData) {
      const { data: retry } = await admin
        .from("replay_unlocks")
        .select("id, diamonds_paid")
        .eq("replay_id", replay.id)
        .eq("user_id", userId)
        .maybeSingle();
      if (retry && Number(retry.diamonds_paid ?? 0) > 0) {
        return NextResponse.json({
          unlocked: true,
          alreadyUnlocked: true,
          replay: toReplayView(replay, { unlocked: true, revealMedia: true }),
          remainingBalance: await currentDiamondBalance(admin, userId),
        });
      }
      return NextResponse.json(
        { error: "Could not unlock this replay right now." },
        { status: 409 }
      );
    }

    const { data: rpcData, error: rpcError } = await supabase.rpc(
      "spend_diamonds_with_split",
      {
        p_creator_id: replay.creator_id,
        p_gross_diamonds: price,
        p_source_type: "replay_unlock",
        p_source_id: replay.id,
      }
    );

    if (rpcError) {
      await admin.from("replay_unlocks").delete().eq("id", claimData.id);
      const message = rpcError.message || "";
      if (/insufficient/i.test(message)) {
        return NextResponse.json(
          {
            error: "insufficient_diamonds",
            message: "Not enough diamonds for this replay.",
            balance: await currentDiamondBalance(admin, userId),
            required: price,
          },
          { status: 402 }
        );
      }
      console.error("[creator/replays/unlock] payment rpc failed", rpcError);
      await writeAuditLog(admin, {
        actorUserId: userId,
        action: "replay_unlock_legacy_failed",
        entityType: "creator_replays",
        entityId: replay.id,
        severity: "error",
        requestId,
        ipHash,
        metadata: { message: message.slice(0, 200) },
      });
      return NextResponse.json(
        { error: "Could not unlock this replay right now." },
        { status: 502 }
      );
    }

    const { error: settleError } = await admin
      .from("replay_unlocks")
      .update({ diamonds_paid: price })
      .eq("id", claimData.id);

    if (settleError) {
      // The charge succeeded; the verified unlock row still grants access.
      console.error("[creator/replays/unlock] settle failed", settleError);
      await admin.from("replay_unlocks").delete().eq("id", claimData.id);
      const { error: reinsertError } = await admin.from("replay_unlocks").insert({
        replay_id: replay.id,
        user_id: userId,
        diamonds_paid: price,
      });
      if (reinsertError) {
        console.error("[creator/replays/unlock] reinsert failed", reinsertError);
      }
    }

    const result = Array.isArray(rpcData) ? rpcData[0] : rpcData;
    const remainingBalance =
      result && typeof result.remaining_balance === "number"
        ? result.remaining_balance
        : await currentDiamondBalance(admin, userId);

    await writeAuditLog(admin, {
      actorUserId: userId,
      action: "replay_unlock_legacy_settled",
      entityType: "creator_replays",
      entityId: replay.id,
      severity: "info",
      requestId,
      ipHash,
      metadata: { price },
    });

    return NextResponse.json({
      unlocked: true,
      alreadyUnlocked: false,
      replay: toReplayView(replay, { unlocked: true, revealMedia: true }),
      remainingBalance,
    });
  } catch (error) {
    console.error("[creator/replays/unlock] unexpected error", error);
    return NextResponse.json(
      { error: "Could not unlock this replay right now." },
      { status: 500 }
    );
  }
}
