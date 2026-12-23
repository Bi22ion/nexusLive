import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getPublicEnvSafe } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const ALLOWED_TIP_AMOUNTS = new Set([10, 50, 100, 500]);
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

    const supabase = await createSupabaseServerClient();
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) {
      return NextResponse.json(
        { error: "Sign in to send a tip." },
        { status: 401 }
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

    const publicEnv = getPublicEnvSafe();
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!publicEnv || !serviceRoleKey) {
      return NextResponse.json(
        { error: "Tipping is temporarily unavailable." },
        { status: 503 }
      );
    }

    const admin = createClient(
      publicEnv.NEXT_PUBLIC_SUPABASE_URL,
      serviceRoleKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      }
    );

    const { data, error } = await admin.rpc("process_gift", {
      p_pk_session_id: null,
      p_from_user_id: auth.user.id,
      p_to_host_id: stream.host,
      p_tokens_amount: amount,
      p_org_id: null,
    });

    if (error) {
      return tipFailure(error.message || "");
    }

    return NextResponse.json({ ok: true, result: data });
  } catch {
    return NextResponse.json(
      { error: "Could not process tip right now." },
      { status: 500 }
    );
  }
}
