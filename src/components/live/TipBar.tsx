"use client";

import * as React from "react";
import Link from "next/link";
import { Crown, Flame, Flower2, Gem } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { toSafeHttpUrl } from "@/lib/mediaUrl";
import type { RoomAuthState, RoomDetail } from "@/lib/roomTypes";

const TIPS = [
  { id: "rose", label: "Rose", amount: 10, icon: Flower2 },
  { id: "fire", label: "Fire", amount: 50, icon: Flame },
  { id: "diamond", label: "Diamond", amount: 100, icon: Gem },
  { id: "crown", label: "Crown", amount: 500, icon: Crown },
] as const;

type Tip = (typeof TIPS)[number];

interface TipBarProps {
  room: RoomDetail;
  authState: RoomAuthState;
}

export function TipBar({ room, authState }: TipBarProps) {
  const [tipping, setTipping] = React.useState<string | null>(null);
  const canTip =
    room.kind === "community" && room.isLive && Boolean(room.streamId);
  const officialUrl = toSafeHttpUrl(room.officialUrl);
  const loginUrl = `/login?next=${encodeURIComponent(room.href)}`;

  const sendTip = async (tip: Tip) => {
    if (!canTip || !room.streamId || authState === "loading" || tipping) return;
    if (authState !== "authed") {
      toast.error("Sign in to send a tip.");
      return;
    }

    setTipping(tip.id);
    try {
      const response = await fetch("/api/live/tip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ streamId: room.streamId, amount: tip.amount }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof payload?.error === "string"
            ? payload.error
            : "Could not send tip"
        );
      }

      window.dispatchEvent(new Event("nexus:wallet-changed"));

      const diamonds =
        payload?.result && typeof payload.result.host_diamonds === "number"
          ? payload.result.host_diamonds
          : null;
      toast.success(`${tip.label} sent`, {
        description:
          diamonds !== null
            ? `${tip.amount} diamonds sent to @${room.username} — ${diamonds} diamonds credited.`
            : `${tip.amount} diamonds sent to @${room.username}.`,
      });
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message.replace(/_/g, " ")
          : "Could not send tip"
      );
    } finally {
      setTipping(null);
    }
  };

  return (
    <div className="shrink-0 border-b border-white/[0.06] px-4 py-3">
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-neutral-400">
          <Gem className="h-3.5 w-3.5 text-amber-300" />
          Tip with diamonds
        </span>

        {canTip && authState !== "authed" ? (
          <Link
            href={loginUrl}
            className="text-[10px] font-semibold text-red-300 transition-colors hover:text-red-200"
          >
            {authState === "loading" ? "Checking account…" : "Sign in to tip"}
          </Link>
        ) : (
          <span className="max-w-[150px] truncate text-[10px] text-neutral-600">
            {canTip ? `@${room.username}` : "Community rooms"}
          </span>
        )}
      </div>

      <div className="grid grid-cols-4 gap-2">
        {TIPS.map((tip) => {
          const Icon = tip.icon;
          const busy = tipping === tip.id;

          return (
            <button
              key={tip.id}
              type="button"
              onClick={() => void sendTip(tip)}
              disabled={!canTip || tipping !== null || authState === "loading"}
              title={
                canTip
                  ? `Send a ${tip.label} tip for ${tip.amount} diamonds`
                  : "Diamond tips are available in live NexusLive community rooms"
              }
              className={cn(
                "group flex min-w-0 flex-col items-center gap-1 rounded-xl border border-white/[0.06] bg-white/[0.025] px-1.5 py-2 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60",
                canTip
                  ? "hover:border-amber-300/25 hover:bg-amber-300/[0.07]"
                  : "cursor-not-allowed opacity-45"
              )}
            >
              <Icon
                className={cn(
                  "h-4 w-4",
                  tip.id === "diamond" ? "text-cyan-300" : "text-amber-300",
                  busy && "animate-pulse"
                )}
              />
              <span className="max-w-full truncate text-[10px] font-semibold text-neutral-200">
                {tip.label}
              </span>
              <span className="text-[10px] font-bold tabular-nums text-neutral-500">
                {tip.amount}
              </span>
            </button>
          );
        })}
      </div>

      {!canTip ? (
        <p className="mt-2 text-[11px] leading-relaxed text-neutral-500">
          {room.kind === "community" ? (
            "Diamond tips open while the creator is live."
          ) : (
            <>
              Diamond tips are processed in community rooms.{" "}
              {officialUrl ? (
                <a
                  href={officialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-neutral-300 underline decoration-white/20 underline-offset-2 transition-colors hover:text-white"
                >
                  Open the official room
                </a>
              ) : null}
              {officialUrl ? " to support this creator." : ""}
            </>
          )}
        </p>
      ) : null}
    </div>
  );
}
