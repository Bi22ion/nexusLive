"use client";

import * as React from "react";
import { Check, Gem, Loader2, Save, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import {
  CREATOR_SHARE_BPS,
  PAYOUT_PROVIDERS,
  PLATFORM_SHARE_BPS,
  formatUgx,
  isPayoutProviderId,
  splitDiamonds,
  type EarningsSummary,
  type PayoutSettingsView,
} from "@/lib/creatorEconomyTypes";

const inputClass =
  "w-full rounded-xl border border-white/10 bg-neutral-950/70 px-3 py-2 text-xs text-white placeholder:text-neutral-600 focus:border-red-500/60 focus:outline-none focus:ring-2 focus:ring-red-500/30";
const labelClass =
  "block text-[10px] font-bold uppercase tracking-[0.18em] text-neutral-500";
const primaryButton =
  "inline-flex items-center justify-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-[11px] font-bold uppercase tracking-wider text-white transition-colors hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60";

interface PayoutSettingsPanelProps {
  initial: PayoutSettingsView;
  earnings?: EarningsSummary;
}

export function PayoutSettingsPanel({
  initial,
  earnings,
}: PayoutSettingsPanelProps) {
  const [settings, setSettings] = React.useState(initial);
  const [provider, setProvider] = React.useState<string>(
    isPayoutProviderId(initial.provider) ? initial.provider : "mtn_momo"
  );
  const [phone, setPhone] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);
  const [sample, setSample] = React.useState("100");

  React.useEffect(() => {
    setSettings(initial);
    setProvider(isPayoutProviderId(initial.provider) ? initial.provider : "mtn_momo");
  }, [initial]);

  const sampleValue = Math.max(
    0,
    Math.min(100000, Math.floor(Number(sample) || 0))
  );
  const split = splitDiamonds(sampleValue);
  const creatorPercent = CREATOR_SHARE_BPS / 100;
  const platformPercent = PLATFORM_SHARE_BPS / 100;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setError(null);
    setSaved(false);

    const trimmedPhone = phone.trim();
    if (!trimmedPhone && !settings.hasPhone) {
      setError("Enter your mobile money number.");
      return;
    }

    setSaving(true);
    try {
      const response = await fetch("/api/creator/payout-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          phone: trimmedPhone || null,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(
          payload?.error === "auth_required"
            ? "Sign in again to save payout settings."
            : typeof payload?.error === "string"
              ? payload.error.replace(/_/g, " ")
              : "Could not save payout settings."
        );
        return;
      }
      setSettings(payload as PayoutSettingsView);
      setPhone("");
      setSaved(true);
      toast.success("Payout settings saved");
    } catch {
      setError("Could not save payout settings. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <section aria-labelledby="payout-settings-heading" className="space-y-3">
        <div>
          <h2
            id="payout-settings-heading"
            className="text-sm font-bold tracking-tight text-white"
          >
            Payout Settings
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-neutral-400">
            Save the mobile money number where your creator earnings should be sent.
            The full number is stored privately and only shown masked.
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-red-300">
              <Smartphone className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-neutral-500">
                Saved payout method
              </p>
              <p className="truncate text-xs font-semibold text-white">
                {settings.providerLabel || "Not set"}
                {settings.maskedPhone ? (
                  <span className="ml-2 font-mono font-medium text-neutral-400">
                    {settings.maskedPhone}
                  </span>
                ) : (
                  <span className="ml-2 font-medium text-neutral-500">No number saved</span>
                )}
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={(event) => void submit(event)} className="space-y-3">
          <div>
            <label htmlFor="payout-provider" className={labelClass}>
              Mobile money provider
            </label>
            <select
              id="payout-provider"
              value={provider}
              onChange={(event) => setProvider(event.target.value)}
              className={cn(inputClass, "mt-1")}
            >
              {PAYOUT_PROVIDERS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="payout-phone" className={labelClass}>
              Payout number {settings.hasPhone ? "(leave blank to keep saved)" : ""}
            </label>
            <input
              id="payout-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={phone}
              onChange={(event) => {
                setPhone(event.target.value);
                setSaved(false);
              }}
              placeholder={
                settings.maskedPhone
                  ? `Saved: ${settings.maskedPhone}`
                  : "e.g. 0772 123 456"
              }
              className={cn(inputClass, "mt-1")}
            />
            <p className="mt-1 text-[11px] leading-relaxed text-neutral-500">
              Ugandan numbers such as 0772 123 456 are saved as +256772123456.
              Other international numbers must include the country code.
            </p>
          </div>

          {error ? (
            <p role="alert" className="text-xs text-red-400">
              {error}
            </p>
          ) : null}
          {saved ? (
            <p role="status" className="inline-flex items-center gap-1.5 text-xs text-emerald-300">
              <Check className="h-3.5 w-3.5" />
              Payout settings saved.
            </p>
          ) : null}

          <button type="submit" disabled={saving} className={primaryButton}>
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            {saving ? "Saving…" : "Save payout settings"}
          </button>
        </form>
      </section>

      {earnings ? (
        <section aria-label="Creator earnings" className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-neutral-500">
              Pending payout
            </p>
            <p className="mt-1 inline-flex items-center gap-1.5 text-lg font-bold tabular-nums text-white">
              <Gem className="h-4 w-4 text-red-300" />
              {earnings.pendingCreatorDiamonds.toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-neutral-500">
              Lifetime earned
            </p>
            <p className="mt-1 inline-flex items-center gap-1.5 text-lg font-bold tabular-nums text-white">
              <Gem className="h-4 w-4 text-red-300" />
              {earnings.totalCreatorDiamonds.toLocaleString()}
            </p>
          </div>
        </section>
      ) : null}

      <section
        aria-labelledby="split-preview-heading"
        className="space-y-3 rounded-xl border border-white/10 bg-white/[0.02] p-3.5"
      >
        <div>
          <h3
            id="split-preview-heading"
            className="text-sm font-bold tracking-tight text-white"
          >
            Split preview
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-neutral-400">
            Every diamond sale is split {creatorPercent}% to you and {platformPercent}%
            to NexusLive.
          </p>
        </div>

        <div>
          <label htmlFor="payout-sample" className={labelClass}>
            Expected sale (diamonds)
          </label>
          <input
            id="payout-sample"
            type="number"
            min={0}
            max={100000}
            step={1}
            value={sample}
            onChange={(event) => setSample(event.target.value)}
            className={cn(inputClass, "mt-1 tabular-nums")}
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {[50, 100, 250].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setSample(String(preset))}
                className="rounded-md border border-white/10 bg-neutral-950/60 px-2 py-1 text-[10px] font-semibold tabular-nums text-neutral-300 transition-colors hover:bg-white/[0.06] hover:text-white"
              >
                {preset} diamonds
              </button>
            ))}
          </div>
        </div>

        <div className="h-2 overflow-hidden rounded-full bg-neutral-800" aria-hidden="true">
          <div
            className="h-full rounded-full bg-red-500"
            style={{ width: `${creatorPercent}%` }}
          />
        </div>

        <dl className="grid grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-lg border border-white/10 bg-neutral-950/50 p-2.5">
            <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-neutral-500">
              You receive ({creatorPercent}%)
            </dt>
            <dd className="mt-1 inline-flex items-center gap-1 text-base font-bold tabular-nums text-white">
              <Gem className="h-3.5 w-3.5 text-red-300" />
              {split.creatorDiamonds.toLocaleString()}
            </dd>
          </div>
          <div className="rounded-lg border border-white/10 bg-neutral-950/50 p-2.5">
            <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-neutral-500">
              Platform fee ({platformPercent}%)
            </dt>
            <dd className="mt-1 inline-flex items-center gap-1 text-base font-bold tabular-nums text-neutral-300">
              <Gem className="h-3.5 w-3.5 text-neutral-500" />
              {split.platformDiamonds.toLocaleString()}
            </dd>
          </div>
        </dl>
        <p className="text-[11px] text-neutral-500">
          Example: a {sampleValue.toLocaleString()} diamond sale pays you{" "}
          {split.creatorDiamonds.toLocaleString()} diamonds. Package prices such as{" "}
          {formatUgx(5000)} for 50 diamonds are set at checkout.
        </p>
      </section>
    </div>
  );
}
