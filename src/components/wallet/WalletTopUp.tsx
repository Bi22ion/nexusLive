"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Loader2, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { loadActiveModel, safeReturnPath } from "@/lib/activeModel";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function WalletTopUp() {
  const searchParams = useSearchParams();
  const supabase = React.useMemo(() => createSupabaseBrowserClient(), []);
  const [phone, setPhone] = React.useState("");
  const [amount, setAmount] = React.useState(5000);
  const [saving, setSaving] = React.useState(false);
  const [stored, setStored] = React.useState<ReturnType<typeof loadActiveModel>>(null);

  React.useEffect(() => {
    setStored(loadActiveModel());
  }, []);

  const model = searchParams.get("model") || stored?.username || "";
  const label = searchParams.get("name") || stored?.label || model;
  const returnTo = safeReturnPath(searchParams.get("return") || stored?.returnTo || (model ? `/?model=${encodeURIComponent(model)}` : "/"));

  const pay = async () => {
    setSaving(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      const response = await fetch("/api/pay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phoneNumber: phone.startsWith("0") ? `+256${phone.slice(1)}` : phone,
          amount,
          userId: auth.user?.id,
          model,
          returnTo,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Payment could not start");
      toast.success("Approve the mobile-money prompt on your phone. Diamonds are added after it succeeds.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Payment could not start";
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {label ? (
        <Link
          href={returnTo}
          className="inline-flex items-center rounded-full border border-amber-400/40 bg-amber-400/10 px-4 py-2 text-sm font-semibold text-amber-100"
        >
          Back to {label}
        </Link>
      ) : null}

      <div className="rounded-2xl border border-amber-400/30 bg-[#170C1D] p-4 sm:p-6">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Smartphone className="h-4 w-4 text-amber-300" />
          Buy Diamonds with mobile money
        </div>
        <p className="mt-2 text-sm text-neutral-300">
          Enter the number that should receive the PIN prompt. Diamonds are added only after the payment is confirmed.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_140px]">
          <input
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="Your number, 07xxxxxxxx"
            className="rounded-xl border border-white/10 bg-black/30 px-3 py-3 text-sm text-white outline-none focus:border-amber-400/60"
          />
          <input
            type="number"
            min={1000}
            value={amount}
            onChange={(event) => setAmount(Number(event.target.value))}
            className="rounded-xl border border-white/10 bg-black/30 px-3 py-3 text-sm text-white outline-none focus:border-amber-400/60"
          />
        </div>
        <button
          type="button"
          onClick={pay}
          disabled={saving || phone.length < 10 || amount < 1000}
          className="mt-3 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-rose-600 via-pink-600 to-fuchsia-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Request mobile-money prompt
        </button>
      </div>
    </div>
  );
}
