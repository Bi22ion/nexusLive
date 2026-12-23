import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  getOwnedCreator,
  toReplayView,
  type ReplayRow,
} from "@/lib/creatorEconomyServer";
import {
  REPLAY_PRICE_MAX,
  REPLAY_PRICE_MIN,
} from "@/lib/creatorEconomyTypes";

const httpUrl = z
  .string()
  .trim()
  .url("Enter a valid link")
  .refine((value) => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === "https:" || parsed.protocol === "http:";
    } catch {
      return false;
    }
  }, "Enter a valid http(s) link");

const createSchema = z
  .object({
    title: z.string().trim().min(1, "Title is required").max(140),
    mediaUrl: httpUrl,
    thumbnailUrl: httpUrl.optional().nullable(),
    durationSeconds: z.number().int().min(0).max(86400).optional().nullable(),
    isLocked: z.boolean(),
    diamondPrice: z.number().int().min(0).max(REPLAY_PRICE_MAX),
  })
  .superRefine((value, context) => {
    if (value.isLocked && value.diamondPrice < REPLAY_PRICE_MIN) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["diamondPrice"],
        message: "Set a diamond price of at least 1.",
      });
    }
  });

const updateSchema = z.object({
  id: z.string().uuid(),
  isLocked: z.boolean(),
  diamondPrice: z.number().int().min(0).max(REPLAY_PRICE_MAX),
});

function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message || "Invalid request.";
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 });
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
        { error: "Creator tools are temporarily unavailable." },
        { status: 503 }
      );
    }

    const creator = await getOwnedCreator(admin, auth.user);
    const input = parsed.data;
    const { data, error } = await admin
      .from("creator_replays")
      .insert({
        creator_id: creator.id,
        title: input.title,
        media_url: input.mediaUrl,
        thumbnail_url: input.thumbnailUrl || null,
        duration_seconds: input.durationSeconds ?? null,
        is_locked: input.isLocked,
        diamond_price: input.isLocked ? input.diamondPrice : 0,
      })
      .select("*")
      .single();

    if (error || !data) {
      console.error("[creator/replays] create failed", error);
      return NextResponse.json(
        { error: "Could not publish this replay." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        replay: toReplayView(data as ReplayRow, {
          unlocked: true,
          revealMedia: true,
        }),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[creator/replays] create error", error);
    return NextResponse.json(
      { error: "Could not publish this replay." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 });
  }

  const input = parsed.data;
  if (input.isLocked && input.diamondPrice < REPLAY_PRICE_MIN) {
    return NextResponse.json(
      { error: "Set a diamond price of at least 1." },
      { status: 400 }
    );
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
        { error: "Creator tools are temporarily unavailable." },
        { status: 503 }
      );
    }

    const creator = await getOwnedCreator(admin, auth.user);
    const { data: existing, error: existingError } = await admin
      .from("creator_replays")
      .select("id")
      .eq("id", input.id)
      .eq("creator_id", creator.id)
      .maybeSingle();

    if (existingError) {
      return NextResponse.json(
        { error: "Could not update this replay." },
        { status: 500 }
      );
    }
    if (!existing) {
      return NextResponse.json({ error: "Replay not found." }, { status: 404 });
    }

    const { data, error } = await admin
      .from("creator_replays")
      .update({
        is_locked: input.isLocked,
        diamond_price: input.isLocked ? input.diamondPrice : 0,
      })
      .eq("id", input.id)
      .eq("creator_id", creator.id)
      .select("*")
      .single();

    if (error || !data) {
      console.error("[creator/replays] update failed", error);
      return NextResponse.json(
        { error: "Could not update this replay." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      replay: toReplayView(data as ReplayRow, {
        unlocked: true,
        revealMedia: true,
      }),
    });
  } catch (error) {
    console.error("[creator/replays] update error", error);
    return NextResponse.json(
      { error: "Could not update this replay." },
      { status: 500 }
    );
  }
}
