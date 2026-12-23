import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  ensureCreatorForProfile,
  getBookingsForRoomApi,
  getOrCreateProfileForUser,
  getProfileByUsername,
  getProfileSummary,
  toBookingView,
  toRequesterSummary,
  type BookingRow,
} from "@/lib/creatorEconomyServer";
import {
  BOOKING_DURATIONS,
  BOOKING_QUOTE_MAX,
  BOOKING_QUOTE_MIN,
} from "@/lib/creatorEconomyTypes";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  username: z.string().trim().min(1).max(80),
  durationMinutes: z
    .number()
    .int()
    .refine(
      (value) => (BOOKING_DURATIONS as readonly number[]).includes(value),
      "Choose a supported session length."
    ),
  diamondQuote: z
    .number()
    .int()
    .min(BOOKING_QUOTE_MIN, `Minimum quote is ${BOOKING_QUOTE_MIN} diamonds.`)
    .max(BOOKING_QUOTE_MAX, "Quote is too large."),
  scheduledFor: z.string().trim().max(60).optional().nullable(),
  notes: z
    .string()
    .trim()
    .min(5, "Add a few details about your schedule.")
    .max(600, "Schedule notes are too long."),
});

const updateSchema = z.object({
  bookingId: z.string().uuid(),
  action: z.enum(["accept", "decline", "cancel"]),
});

function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message || "Invalid request.";
}

export async function GET(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      return NextResponse.json({ error: "auth_required" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const username = (searchParams.get("username") || "").trim();
    if (!username) {
      return NextResponse.json({ error: "username is required." }, { status: 400 });
    }

    const admin = createAdminClient();
    if (!admin) {
      return NextResponse.json(
        { error: "Bookings are temporarily unavailable." },
        { status: 503 }
      );
    }

    const host = await getProfileByUsername(admin, username);
    if (!host) {
      return NextResponse.json({ error: "Creator not found." }, { status: 404 });
    }

    const creator = await ensureCreatorForProfile(admin, host);
    const isOwner = host.id === auth.user.id;
    const bookings = await getBookingsForRoomApi(
      admin,
      creator.id,
      auth.user.id,
      isOwner
    );
    return NextResponse.json(
      { bookings, isOwner },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[creator/bookings] get failed", error);
    return NextResponse.json(
      { error: "Could not load booking requests." },
      { status: 500 }
    );
  }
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

  let scheduledFor: string | null = null;
  if (parsed.data.scheduledFor) {
    const date = new Date(parsed.data.scheduledFor);
    if (Number.isNaN(date.getTime())) {
      return NextResponse.json(
        { error: "Enter a valid preferred time." },
        { status: 400 }
      );
    }
    scheduledFor = date.toISOString();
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
        { error: "Bookings are temporarily unavailable." },
        { status: 503 }
      );
    }

    const host = await getProfileByUsername(admin, parsed.data.username);
    if (!host) {
      return NextResponse.json({ error: "Creator not found." }, { status: 404 });
    }
    if (host.id === auth.user.id) {
      return NextResponse.json(
        { error: "You cannot book a session with yourself." },
        { status: 400 }
      );
    }

    const requesterProfile = await getOrCreateProfileForUser(
      admin,
      auth.user,
      "viewer"
    );
    const creator = await ensureCreatorForProfile(admin, host);

    const { data, error } = await admin
      .from("creator_bookings")
      .insert({
        creator_id: creator.id,
        requester_id: auth.user.id,
        duration_minutes: parsed.data.durationMinutes,
        diamond_quote: parsed.data.diamondQuote,
        scheduled_for: scheduledFor,
        notes: parsed.data.notes,
        status: "pending",
      })
      .select("*")
      .single();

    if (error || !data) {
      console.error("[creator/bookings] create failed", error);
      return NextResponse.json(
        { error: "Could not send this booking request." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        booking: toBookingView(
          data as BookingRow,
          toRequesterSummary(requesterProfile)
        ),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[creator/bookings] create error", error);
    return NextResponse.json(
      { error: "Could not send this booking request." },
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

  try {
    const supabase = await createSupabaseServerClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      return NextResponse.json({ error: "auth_required" }, { status: 401 });
    }

    const admin = createAdminClient();
    if (!admin) {
      return NextResponse.json(
        { error: "Bookings are temporarily unavailable." },
        { status: 503 }
      );
    }

    const { data: bookingData, error: bookingError } = await admin
      .from("creator_bookings")
      .select("*")
      .eq("id", parsed.data.bookingId)
      .maybeSingle();

    if (bookingError) {
      return NextResponse.json(
        { error: "Could not update this booking request." },
        { status: 500 }
      );
    }
    if (!bookingData) {
      return NextResponse.json({ error: "Booking request not found." }, { status: 404 });
    }

    const booking = bookingData as BookingRow;
    const { action } = parsed.data;
    let nextStatus: "accepted" | "declined" | "cancelled";

    if (action === "cancel") {
      if (booking.requester_id !== auth.user.id) {
        return NextResponse.json({ error: "forbidden" }, { status: 403 });
      }
      nextStatus = "cancelled";
    } else {
      const { data: ownedCreators } = await admin
        .from("creators")
        .select("id")
        .eq("user_id", auth.user.id);
      const ownsBooking = (ownedCreators ?? []).some(
        (row) => String((row as { id: string }).id) === booking.creator_id
      );
      if (!ownsBooking) {
        return NextResponse.json({ error: "forbidden" }, { status: 403 });
      }
      nextStatus = action === "accept" ? "accepted" : "declined";
    }

    if (booking.status !== "pending") {
      return NextResponse.json(
        {
          error: "booking_not_pending",
          message: "This booking request was already handled.",
          status: booking.status,
        },
        { status: 409 }
      );
    }

    const { data: updated, error: updateError } = await admin
      .from("creator_bookings")
      .update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq("id", booking.id)
      .eq("status", "pending")
      .select("*")
      .maybeSingle();

    if (updateError) {
      console.error("[creator/bookings] update failed", updateError);
      return NextResponse.json(
        { error: "Could not update this booking request." },
        { status: 500 }
      );
    }
    if (!updated) {
      const { data: current } = await admin
        .from("creator_bookings")
        .select("status")
        .eq("id", booking.id)
        .maybeSingle();
      return NextResponse.json(
        {
          error: "booking_not_pending",
          message: "This booking request was already handled.",
          status: current?.status ?? null,
        },
        { status: 409 }
      );
    }

    const requesterProfile = await getProfileSummary(admin, booking.requester_id);
    return NextResponse.json({
      booking: toBookingView(
        updated as BookingRow,
        toRequesterSummary(requesterProfile)
      ),
    });
  } catch (error) {
    console.error("[creator/bookings] update error", error);
    return NextResponse.json(
      { error: "Could not update this booking request." },
      { status: 500 }
    );
  }
}
