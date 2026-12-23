"use client";

import * as React from "react";
import Link from "next/link";
import { Check, Gem, Loader2, Lock } from "lucide-react";
import { toast } from "sonner";
import { Modal } from "@/components/creator/Modal";
import { cn } from "@/lib/cn";
import {
  DIAMOND_PACKAGES,
  formatUgx,
  type DiamondPackageId,
  type ReplayView,
} from "@/lib/creatorEconomyTypes";

interface ReplayUnlockModalProps {
  open: boolean;
  replay: ReplayView | null;
  balance: number;
  authed: boolean;
  loginUrl?: string;
  onClose: () => void;
  onUnlocked: (replay: ReplayView, remainingBalance?: number | null) => void;
}

type TopupResult = {
  provider_ref?: string;
  diamonds_credited?: number;
  amount_ugx?: number;
  status?: string;
};

export function ReplayUnlockModal({
  open,
  replay,
  balance,
  authed,
  loginUrl,
  onClose,
  onUnlocked,
}: ReplayUnlockModalProps) {
  const [localBalance, setLocalBalance] = React.useState(balance);
  const [unlocking, setUnlocking] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [selectedPackage, setSelectedPackage] =
    React.useState<DiamondPackageId>("starter");
  const [requestingTopup, setRequestingTopup] = React.useState(false);
  const [topup, setTopup] = React.useState<TopupResult | null>(null);

  React.useEffect(() => {
    setLocalBalance(balance);
  }, [balance]);

  React.useEffect(() => {
    if (!open || !replay) return;
    const shortfall = Math.max(0, replay.diamondPrice - balance);
    const covering = DIAMOND_PACKAGES.find((item) => item.diamonds >= shortfall);
    setSelectedPackage((covering ?? DIAMOND_PACKAGES[0]).id);
    setError(null);
    setTopup(null);
  }, [open, replay, balance]);

  if (!replay) return null;

  const price = replay.diamondPrice;
  const hasEnough = localBalance >= price;
  const shortfall = Math.max(0, price - localBalance);

  const handleUnlock = async () => {
    if (unlocking) return;
    setError(null);
    setUnlocking(true);
    try {
      const response = await fetch("/api/creator/replays/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ replayId: replay.id }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (payload?.error === "insufficient_diamonds") {
          if (typeof payload.balance === "number") setLocalBalance(payload.balance);
          setError(
            typeof payload.message === "string"
              ? payload.message
              : "Not enough diamonds for this replay."
          );
          return;
        }
        if (payload?.error === "auth_required") {
          setError("Sign in again to unlock this replay.");
          return;
        }
        if (payload?.error === "unlock_in_progress") {
          setError("This unlock is already processing. Try again in a moment.");
          return;
        }
        setError(
          typeof payload?.message === "string"
            ? payload.message
            : typeof payload?.error === "string"
              ? payload.error.replace(/_/g, " ")
              : "Could not unlock this replay."
        );
        return;
      }

      const remaining =
        typeof payload?.remainingBalance === "number"
          ? payload.remainingBalance
          : undefined;
      if (typeof remaining === "number") setLocalBalance(remaining);
      toast.success("Replay unlocked", {
        description: `You now have access to “${replay.title}”.`,
      });
      window.dispatchEvent(new Event("nexus:wallet-changed"));
      onUnlocked(payload.replay as ReplayView, remaining);
    } catch {
      setError("Could not unlock this replay. Check your connection and try again.");
    } finally {
      setUnlocking(false);
    }
  };

  const handleTopupRequest = async () => {
    if (requestingTopup) return;
    setError(null);
    setRequestingTopup(true);
    try {
      const response = await fetch("/api/wallet/diamonds/topup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packageId: selectedPackage }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (payload?.error === "auth_required") {
          setError("Sign in again to request a top-up.");
          return;
        }
        setError(
          typeof payload?.error === "string"
            ? payload.error
            : "Could not create a top-up request."
        );
        return;
      }
      setTopup(payload.topup ?? {});
      toast.success("Top-up request created", {
        description: "Diamonds are added after your payment is confirmed.",
      });
    } catch {
      setError("Could not create a top-up request. Try again.");
    } finally {
      setRequestingTopup(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Unlock “${replay.title}”`}
      description="Use diamonds to watch this replay any time."
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-3">
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-neutral-300">
            <Lock className="h-3.5 w-3.5 text-red-300" />
            Replay price
          </span>
          <span className="inline-flex items-center gap-1.5 text-sm font-bold text-white">
            <Gem className="h-4 w-4 text-red-300" />
            {price.toLocaleString()} diamonds
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 text-xs text-neutral-400">
          <span>Your diamond balance</span>
          <span className="font-semibold tabular-nums text-neutral-200">
            {localBalance.toLocaleString()} diamonds
          </span>
        </div>

        {!authed ? (
          <div className="space-y-3 rounded-xl border border-white/10 bg-neutral-900/60 p-4">
            <p className="text-xs leading-relaxed text-neutral-300">
              Sign in to unlock this replay with diamonds and keep your access on every device.
            </p>
            {loginUrl ? (
              <Link
                href={loginUrl}
                className="inline-flex h-10 w-full items-center justify-center rounded-xl bg-red-600 px-4 text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-red-500"
              >
                Sign in to continue
              </Link>
            ) : null}
          </div>
        ) : hasEnough ? (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => void handleUnlock()}
              disabled={unlocking}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-4 text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {unlocking ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Gem className="h-4 w-4" />
              )}
              {unlocking
                ? "Unlocking…"
                : `Unlock for ${price.toLocaleString()} diamonds`}
            </button>
            <p className="text-[11px] leading-relaxed text-neutral-500">
              Diamonds are deducted once. This replay stays unlocked for your account.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3.5">
              <p className="text-xs font-semibold text-amber-100">
                You need {shortfall.toLocaleString()} more{" "}
                {shortfall === 1 ? "diamond" : "diamonds"} for this replay.
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-amber-100/70">
                Choose a diamond package to request a top-up, then unlock once your balance updates.
              </p>
            </div>

            {topup ? (
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-4">
                <p className="inline-flex items-center gap-2 text-xs font-bold text-emerald-200">
                  <Check className="h-4 w-4" />
                  Top-up request created
                </p>
                <dl className="mt-2 space-y-1 text-[11px] text-emerald-100/80">
                  {topup.provider_ref ? (
                    <div className="flex justify-between gap-3">
                      <dt>Reference</dt>
                      <dd className="font-mono text-emerald-100">{topup.provider_ref}</dd>
                    </div>
                  ) : null}
                  <div className="flex justify-between gap-3">
                    <dt>Diamonds</dt>
                    <dd className="tabular-nums">
                      {(topup.diamonds_credited ?? 0).toLocaleString()}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt>Amount</dt>
                    <dd className="tabular-nums">
                      {formatUgx(Number(topup.amount_ugx ?? 0))}
                    </dd>
                  </div>
                </dl>
                <p className="mt-2 text-[11px] leading-relaxed text-emerald-100/70">
                  Diamonds are credited after mobile money payment is confirmed. Reopen this replay to unlock once your balance updates.
                </p>
              </div>
            ) : (
              <>
                <fieldset className="space-y-2">
                  <legend className="text-[10px] font-bold uppercase tracking-[0.18em] text-neutral-500">
                    Diamond packages
                  </legend>
                  <div className="grid gap-2">
                    {DIAMOND_PACKAGES.map((item) => {
                      const checked = selectedPackage === item.id;
                      return (
                        <label
                          key={item.id}
                          className={cn(
                            "flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-xs transition-colors",
                            checked
                              ? "border-red-500/50 bg-red-500/10 text-white"
                              : "border-white/10 bg-white/[0.02] text-neutral-300 hover:border-white/20"
                          )}
                        >
                          <span className="flex items-center gap-2.5">
                            <input
                              type="radio"
                              name="diamond-package"
                              value={item.id}
                              checked={checked}
                              onChange={() => setSelectedPackage(item.id)}
                              className="h-4 w-4 accent-red-500"
                            />
                            <span className="inline-flex items-center gap-1.5 font-semibold">
                              <Gem className="h-3.5 w-3.5 text-red-300" />
                              {item.diamonds.toLocaleString()} diamonds
                            </span>
                          </span>
                          <span className="font-medium tabular-nums text-neutral-400">
                            {formatUgx(item.amountUgx)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>

                <button
                  type="button"
                  onClick={() => void handleTopupRequest()}
                  disabled={requestingTopup}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-4 text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-white/[0.09] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {requestingTopup ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : null}
                  {requestingTopup ? "Creating request…" : "Request top-up"}
                </button>
              </>
            )}
          </div>
        )}

        {error ? (
          <p role="alert" className="text-xs text-red-400">
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
