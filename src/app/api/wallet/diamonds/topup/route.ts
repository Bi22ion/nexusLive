import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getOrCreateProfileForUser } from "@/lib/creatorEconomyServer";
import { DIAMOND_PACKAGES } from "@/lib/creatorEconomyTypes";

const schema = z.object({
  packageId: z.enum(["starter", "creator", "studio"]),
});

export async function POST(request: Request) {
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

  try {
    const supabase = await createSupabaseServerClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      return NextResponse.json({ error: "auth_required" }, { status: 401 });
    }

    const admin = createAdminClient();
    if (!admin) {
      return NextResponse.json(
        { error: "Diamond top-ups are temporarily unavailable." },
        { status: 503 }
      );
    }

    await getOrCreateProfileForUser(admin, auth.user, "viewer");

    const reference = `NL-${Date.now().toString(36).toUpperCase()}-${crypto
      .randomUUID()
      .slice(0, 4)
      .toUpperCase()}`;

    const { data, error } = await admin
      .from("diamond_topups")
      .insert({
        user_id: auth.user.id,
        provider_ref: reference,
        amount_ugx: selected.amountUgx,
        diamonds_credited: selected.diamonds,
        status: "pending",
      })
      .select("id, provider_ref, status, diamonds_credited, amount_ugx, created_at")
      .single();

    if (error || !data) {
      console.error("[wallet/diamonds/topup] insert failed", error);
      return NextResponse.json(
        { error: "Could not create a top-up request right now." },
        { status: 500 }
      );
    }

    return NextResponse.json({ topup: data }, { status: 201 });
  } catch (error) {
    console.error("[wallet/diamonds/topup] unexpected error", error);
    return NextResponse.json(
      { error: "Could not create a top-up request right now." },
      { status: 500 }
    );
  }
}
