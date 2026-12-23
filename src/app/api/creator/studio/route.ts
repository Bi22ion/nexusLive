import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  getOwnedCreator,
  getStudioMonetizationData,
} from "@/lib/creatorEconomyServer";

export const dynamic = "force-dynamic";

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
        { error: "Creator tools are temporarily unavailable." },
        { status: 503 }
      );
    }

    const creator = await getOwnedCreator(admin, auth.user);
    const data = await getStudioMonetizationData(admin, creator);
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[creator/studio] failed to load", error);
    return NextResponse.json(
      { error: "Could not load creator tools." },
      { status: 500 }
    );
  }
}
