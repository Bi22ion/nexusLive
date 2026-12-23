import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { writeAuditLog } from "@/lib/server/auditLog";
import { enforceRateLimit, rateLimitResponseHeaders } from "@/lib/server/rateLimit";
import {
  getClientIp,
  getRequestId,
  hashIp,
} from "@/lib/server/requestContext";

export const dynamic = "force-dynamic";

const schema = z.object({
  vodId: z.string().uuid(),
});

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

    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "vodId is required" }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const userId = auth.user.id;

    const admin = createAdminClient();
    const limit = await enforceRateLimit(admin, {
      key: `vod_purchase:${userId}`,
      limit: 20,
      windowSeconds: 60,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "rate_limited", retryAfterSeconds: limit.retryAfterSeconds },
        { status: 429, headers: rateLimitResponseHeaders(limit) }
      );
    }

    const vodId = parsed.data.vodId;
    const { data, error } = await supabase.rpc("purchase_vod_access", {
      p_vod_id: vodId,
    });

    if (error) {
      await writeAuditLog(admin, {
        actorUserId: userId,
        action: "vod_unlock_failed",
        entityType: "vod_assets",
        entityId: vodId,
        severity: "warn",
        requestId,
        ipHash,
        metadata: { code: error.code ?? null, message: (error.message || "").slice(0, 200) },
      });
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: 400 }
      );
    }

    await writeAuditLog(admin, {
      actorUserId: userId,
      action: "vod_unlock_settled",
      entityType: "vod_assets",
      entityId: vodId,
      severity: "info",
      requestId,
      ipHash,
      metadata: { provider: "tokens" },
    });

    return NextResponse.json({ ok: true, result: data });
  } catch (error) {
    console.error("[vod/purchase] unexpected error", error);
    return NextResponse.json(
      { error: "Could not unlock this replay right now." },
      { status: 500 }
    );
  }
}
