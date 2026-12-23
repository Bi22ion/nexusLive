import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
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

export const dynamic = "force-dynamic";

const schema = z.object({
  bookingId: z.string().uuid(),
});

export async function POST(request: Request) {
  const requestId = getRequestId(request);
  const ipHash = hashIp(getClientIp(request));

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_booking" }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: "auth_required" }, { status: 401 });
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json(
      { error: "payments_unavailable", message: "Booking payments are temporarily unavailable." },
      { status: 503 }
    );
  }

  const limit = await enforceRateLimit(admin, {
    key: `booking_pay:${auth.user.id}`,
    limit: 10,
    windowSeconds: 60,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "rate_limited", retryAfterSeconds: limit.retryAfterSeconds },
      { status: 429, headers: rateLimitResponseHeaders(limit) }
    );
  }

  const bookingId = parsed.data.bookingId;

  try {
    const { data: booking, error: bookingError } = await admin
      .from("creator_bookings")
      .select("id, creator_id, requester_id, diamond_quote, status")
      .eq("id", bookingId)
      .maybeSingle();

    if (bookingError) {
      throw new Error(bookingError.message || "Could not load booking.");
    }
    if (!booking || booking.requester_id !== auth.user.id) {
      return NextResponse.json(
        { error: "booking_not_found", message: "Booking not found." },
        { status: 404 }
      );
    }

    if (booking.status === "declined" || booking.status === "cancelled") {
      const mapped = chargeErrorResponse("booking_not_payable");
      return NextResponse.json(mapped.body, { status: mapped.status });
    }
    if (booking.status !== "accepted") {
      const mapped = chargeErrorResponse("booking_not_accepted");
      return NextResponse.json(mapped.body, { status: mapped.status });
    }

    const grossDiamonds = Math.floor(Number(booking.diamond_quote ?? 0));
    if (!Number.isFinite(grossDiamonds) || grossDiamonds <= 0) {
      return NextResponse.json(
        { error: "invalid_booking_quote", message: "This booking has no payable quote." },
        { status: 422 }
      );
    }

    // One payment per booking: a deterministic key makes client retries safe
    // while the RPC guarantees diamonds move only once.
    const idempotencyKey = `booking_pay:${booking.id}`;

    const result = await settleDiamondCharge(admin, {
      payerId: auth.user.id,
      creatorId: booking.creator_id,
      sourceType: "booking",
      sourceId: booking.id,
      grossDiamonds,
      idempotencyKey,
    });

    await writeAuditLog(admin, {
      actorUserId: auth.user.id,
      action: result.alreadyProcessed
        ? "booking_payment_duplicate_confirmed"
        : "booking_payment_settled",
      entityType: "creator_bookings",
      entityId: booking.id,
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
      paid: true,
      alreadyPaid: result.alreadyProcessed,
      bookingId: booking.id,
      payment: {
        ledgerId: result.ledgerId,
        grossDiamonds: result.grossDiamonds,
        creatorDiamonds: result.creatorDiamonds,
        platformDiamonds: result.platformDiamonds,
        payoutStatus: result.payoutStatus,
      },
      remainingBalance: result.remainingBalance,
    });
  } catch (error) {
    if (error instanceof SettlementUnavailableError) {
      await writeAuditLog(admin, {
        actorUserId: auth.user.id,
        action: "booking_payment_unavailable",
        entityType: "creator_bookings",
        entityId: bookingId,
        severity: "error",
        requestId,
        ipHash,
        metadata: { reason: "settlement_schema_missing" },
      });
      return NextResponse.json(
        {
          error: "settlement_unavailable",
          message: "Booking payments are not enabled yet.",
        },
        { status: 503 }
      );
    }

    if (error instanceof SettlementError) {
      const mapped = chargeErrorResponse(error.code);
      const payload: Record<string, unknown> = { ...mapped.body };
      if (error.code === "insufficient_diamonds") {
        const { data: wallet } = await admin
          .from("diamond_wallets")
          .select("balance")
          .eq("user_id", auth.user.id)
          .maybeSingle();
        payload.balance = Number(wallet?.balance ?? 0);
        payload.required = Number(
          (
            await admin
              .from("creator_bookings")
              .select("diamond_quote")
              .eq("id", bookingId)
              .maybeSingle()
          ).data?.diamond_quote ?? 0
        );
      }

      await writeAuditLog(admin, {
        actorUserId: auth.user.id,
        action: "booking_payment_failed",
        entityType: "creator_bookings",
        entityId: bookingId,
        severity: error.code === "insufficient_diamonds" ? "info" : "warn",
        requestId,
        ipHash,
        metadata: { code: error.code },
      });

      return NextResponse.json(payload, { status: mapped.status });
    }

    console.error("[creator/bookings/pay] unexpected error", error);
    await writeAuditLog(admin, {
      actorUserId: auth.user.id,
      action: "booking_payment_error",
      entityType: "creator_bookings",
      entityId: bookingId,
      severity: "error",
      requestId,
      ipHash,
      metadata: {
        message: error instanceof Error ? error.message.slice(0, 200) : "unknown",
      },
    });
    return NextResponse.json(
      { error: "payment_failed", message: "Could not process this payment right now." },
      { status: 502 }
    );
  }
}
