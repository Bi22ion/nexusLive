import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  buildPayoutSettings,
  getOwnedCreator,
  type CreatorRow,
} from "@/lib/creatorEconomyServer";
import { normalizePhoneInput } from "@/lib/creatorEconomyTypes";

export const dynamic = "force-dynamic";

const providerSchema = z.enum(["mtn_momo", "airtel_money"]);

const patchSchema = z.object({
  provider: providerSchema,
  phone: z.string().trim().max(40).optional().nullable(),
});

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      return NextResponse.json({ error: "auth_required" }, { status: 401 });
    }

    const admin = createAdminClient();
    if (!admin) {
      return NextResponse.json(
        { error: "Payout settings are temporarily unavailable." },
        { status: 503 }
      );
    }

    const creator = await getOwnedCreator(admin, auth.user);
    return NextResponse.json(buildPayoutSettings(creator), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("[creator/payout-settings] get failed", error);
    return NextResponse.json(
      { error: "Could not load payout settings." },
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

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    const providerIssue = parsed.error.issues.find(
      (issue) => issue.path[0] === "provider"
    );
    return NextResponse.json(
      {
        error: providerIssue
          ? "Choose a supported mobile money provider."
          : "Invalid payout details.",
      },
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
        { error: "Payout settings are temporarily unavailable." },
        { status: 503 }
      );
    }

    const creator = await getOwnedCreator(admin, auth.user);
    const rawPhone = parsed.data.phone?.trim() ?? "";
    let payoutPhone = creator.payout_phone;

    if (rawPhone) {
      const normalized = normalizePhoneInput(rawPhone);
      if (!normalized) {
        return NextResponse.json(
          { error: "Enter a valid mobile money number, e.g. 0772 123 456." },
          { status: 400 }
        );
      }
      payoutPhone = normalized;
    }

    if (!payoutPhone) {
      return NextResponse.json(
        { error: "Enter your mobile money number." },
        { status: 400 }
      );
    }

    const { data, error } = await admin
      .from("creators")
      .update({
        payout_provider: parsed.data.provider,
        payout_phone: payoutPhone,
        updated_at: new Date().toISOString(),
      })
      .eq("id", creator.id)
      .eq("user_id", auth.user.id)
      .select(
        "id, user_id, username, display_name, avatar_url, payout_phone, payout_provider"
      )
      .single();

    if (error || !data) {
      console.error("[creator/payout-settings] update failed", error);
      return NextResponse.json(
        { error: "Could not save payout settings." },
        { status: 500 }
      );
    }

    return NextResponse.json(buildPayoutSettings(data as CreatorRow));
  } catch (error) {
    console.error("[creator/payout-settings] update error", error);
    return NextResponse.json(
      { error: "Could not save payout settings." },
      { status: 500 }
    );
  }
}
