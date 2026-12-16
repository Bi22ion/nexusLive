import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const HOST_ROLES = new Set(["host", "agency_master", "super_admin"]);

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const amount = Number(body?.amount);
    const model = typeof body?.model === "string" ? body.model.slice(0, 80) : "";
    const purpose = body?.purpose === "private" ? "private" : "tip";

    if (!Number.isInteger(amount) || amount < 1 || amount > 100000) {
      return NextResponse.json({ error: "Invalid diamond amount" }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      return NextResponse.json({ error: "Sign in to use Diamonds" }, { status: 401 });
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role, wallet_tokens, wallet_diamonds")
      .eq("id", auth.user.id)
      .maybeSingle();

    if (profileError || !profile) {
      return NextResponse.json({ error: "Wallet could not be read" }, { status: 400 });
    }

    const hostWallet = HOST_ROLES.has(profile.role);
    const column = hostWallet ? "wallet_diamonds" : "wallet_tokens";
    const walletType = hostWallet ? "diamonds" : "tokens";
    const balance = Number(profile[column] ?? 0);

    if (!Number.isFinite(balance) || balance < amount) {
      return NextResponse.json({ ok: false, insufficient: true, balance: balance || 0 }, { status: 402 });
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (url && serviceKey) {
      const admin = createClient(url, serviceKey);
      const { data: wallet } = await admin
        .from("wallets")
        .select("id, balance")
        .eq("user_id", auth.user.id)
        .eq("wallet_type", walletType)
        .maybeSingle();

      if (wallet && Number(wallet.balance) >= amount) {
        const nextBalance = Number(wallet.balance) - amount;
        const { error } = await admin.from("wallets").update({ balance: nextBalance }).eq("id", wallet.id);
        if (!error) {
          return NextResponse.json({ ok: true, balance: nextBalance, purpose, model });
        }
      }
    }

    const nextBalance = balance - amount;
    const { error } = await supabase
      .from("profiles")
      .update({ [column]: nextBalance })
      .eq("id", auth.user.id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true, balance: nextBalance, purpose, model });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not update Diamonds";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
