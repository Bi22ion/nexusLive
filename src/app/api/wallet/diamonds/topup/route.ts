import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getOrCreateProfileForUser } from "@/lib/creatorEconomyServer";
import { DIAMOND_PACKAGES } from "@/lib/creatorEconomyTypes";
import { isMissingSchemaError } from "@/lib/server/diamondSettlement";
import { writeAuditLog } from "@/lib/server/auditLog";
import { enforceRateLimit, rateLimitResponseHeaders } from "@/lib/server/rateLimit";
import {
  getClientIp,
  getRequestId,
  hashIp,
} from "@/lib/server/requestContext";

const schema = z.object({
  packageId: z.enum(["starter", "creator", "studio"]),
});

const IDEMPOTENCY_PATTERN = /^[A-Za-z0-9_.:-]{8,120}$/;
const TOPUP_COLUMNS =
  "id, provider_ref, status, diamonds_credited, amount_ugx, created_at";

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
    return NextResponse.json({ error: "Choose a diamond package." }, { status: 400 });
  }

  const selected = DIAMOND_PACKAGES.find(
    (item) => item.id === parsed.data.packageId
  );
  if (!selected) {
    return NextResponse.json({ error: "Choose a diamond package." }, { status: 400 });
  }

  const idempotencyHeader = request.headers.get("idempotency-key")?.trim();
  if (idempotencyHeader && !IDEMPOTENCY_PATTERN.test(idempotencyHeader)) {
    return NextResponse.json({ error: "Invalid idempotency key." }, { status: 400 });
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
        { error: "Diamond top-ups are temporarily unavailable." },
        { status: 503 }
      );
    }

    const limit = await enforceRateLimit(admin, {
      key: `topup_create:${userId}`,
      limit: 10,
      windowSeconds: 60,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "rate_limited", retryAfterSeconds: limit.retryAfterSeconds },
        { status: 429, headers: rateLimitResponseHeaders(limit) }
      );
    }

    await getOrCreateProfileForUser(admin, auth.user, "viewer");

    const idempotencyKey = idempotencyHeader
      ? `topup:${userId}:${idempotencyHeader}`
      : null;

    if (idempotencyKey) {
      const { data: existing, error: existingError } = await admin
        .from("diamond_topups")
        .select(TOPUP_COLUMNS)
        .eq("idempotency_key", idempotencyKey)
        .maybeSingle();

      if (!existingError && existing) {
        return NextResponse.json({ topup: existing, idempotent: true });
      }
      if (existingError && existingError.code === "23505") {
        // Extremely unlikely collision on the scoped key; treat as duplicate.
        return NextResponse.json(
          { error: "Could not create a top-up request right now." },
          { status: 409 }
        );
      }
    }

    const reference = `NL-${Date.now().toString(36).toUpperCase()}-${crypto
      .randomUUID()
      .slice(0, 4)
      .toUpperCase()}`;

    const basePayload = {
      user_id: userId,
      provider_ref: reference,
      amount_ugx: selected.amountUgx,
      diamonds_credited: selected.diamonds,
      status: "pending",
    };

    let data: Record<string, unknown> | null = null;
    let error: { code?: string; message?: string } | null = null;

    if (idempotencyKey) {
      const attempt = await admin
        .from("diamond_topups")
        .insert({ ...basePayload, idempotency_key: idempotencyKey })
        .select(TOPUP_COLUMNS)
        .single();
      data = attempt.data as Record<string, unknown> | null;
      error = attempt.error;

      if (error && isMissingSchemaError(error)) {
        // Pre-0013 schema does not have idempotency_key yet.
        const retry = await admin
          .from("diamond_topups")
          .insert(basePayload)
          .select(TOPUP_COLUMNS)
          .single();
        data = retry.data as Record<string, unknown> | null;
        error = retry.error;
      } else if (error?.code === "23505") {
        const { data: duplicate } = await admin
          .from("diamond_topups")
          .select(TOPUP_COLUMNS)
          .eq("idempotency_key", idempotencyKey)
          .maybeSingle();
        if (duplicate) {
          return NextResponse.json({ topup: duplicate, idempotent: true });
        }
      }
    } else {
      const attempt = await admin
        .from("diamond_topups")
        .insert(basePayload)
        .select(TOPUP_COLUMNS)
        .single();
      data = attempt.data as Record<string, unknown> | null;
      error = attempt.error;
    }

    if (error || !data) {
      console.error("[wallet/diamonds/topup] insert failed", error);
      return NextResponse.json(
        { error: "Could not create a top-up request right now." },
        { status: 500 }
      );
    }

    await writeAuditLog(admin, {
      actorUserId: userId,
      action: "diamond_topup_created",
      entityType: "diamond_topups",
      entityId: String(data.id ?? ""),
      severity: "info",
      requestId,
      ipHash,
      metadata: {
        packageId: selected.id,
        amountUgx: selected.amountUgx,
        diamonds: selected.diamonds,
        idempotentKeyUsed: Boolean(idempotencyKey),
      },
    });

    return NextResponse.json({ topup: data, idempotent: false }, { status: 201 });
  } catch (error) {
    console.error("[wallet/diamonds/topup] unexpected error", error);
    return NextResponse.json(
      { error: "Could not create a top-up request right now." },
      { status: 500 }
    );
  }
}
