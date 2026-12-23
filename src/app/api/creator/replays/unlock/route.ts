import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { toReplayView, type ReplayRow } from "@/lib/creatorEconomyServer";

const schema = z.object({ replayId: z.string().uuid() });

const PENDING_CLAIM_TTL_MS = 15_000;

type UnlockClaim = {
  id: string;
  diamonds_paid: number | null;
  created_at: string | null;
};

async function currentDiamondBalance(
  admin: ReturnType<typeof createAdminClient>,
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

export async function POST(request: Request) {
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

    const admin = createAdminClient();
    if (!admin) {
      return NextResponse.json(
        { error: "Replay unlocks are temporarily unavailable." },
        { status: 503 }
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
    const isOwner = creator?.user_id === auth.user.id;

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
      .eq("user_id", auth.user.id)
      .maybeSingle();
    const existing = existingData as UnlockClaim | null;

    if (existing) {
      const paid = Number(existing.diamonds_paid ?? 0);
      if (paid > 0) {
        return NextResponse.json({
          unlocked: true,
          alreadyUnlocked: true,
          replay: toReplayView(replay, { unlocked: true, revealMedia: true }),
          remainingBalance: await currentDiamondBalance(admin, auth.user.id),
        });
      }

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
        user_id: auth.user.id,
        diamonds_paid: 0,
      })
      .select("id")
      .single();

    if (claimError || !claimData) {
      const { data: retry } = await admin
        .from("replay_unlocks")
        .select("id, diamonds_paid")
        .eq("replay_id", replay.id)
        .eq("user_id", auth.user.id)
        .maybeSingle();
      if (retry && Number(retry.diamonds_paid ?? 0) > 0) {
        return NextResponse.json({
          unlocked: true,
          alreadyUnlocked: true,
          replay: toReplayView(replay, { unlocked: true, revealMedia: true }),
          remainingBalance: await currentDiamondBalance(admin, auth.user.id),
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
            balance: await currentDiamondBalance(admin, auth.user.id),
            required: price,
          },
          { status: 402 }
        );
      }
      console.error("[creator/replays/unlock] payment rpc failed", rpcError);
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
        user_id: auth.user.id,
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
        : await currentDiamondBalance(admin, auth.user.id);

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
