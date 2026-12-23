"use client";

import * as React from "react";
import {
  CalendarClock,
  Loader2,
  PlayCircle,
  RefreshCw,
  Wallet,
  X,
} from "lucide-react";
import { BookingList } from "@/components/creator/BookingList";
import { PayoutSettingsPanel } from "@/components/creator/PayoutSettingsPanel";
import { ReplaysPanel } from "@/components/creator/ReplaysPanel";
import { cn } from "@/lib/cn";
import type {
  BookingView,
  StudioMonetizationData,
} from "@/lib/creatorEconomyTypes";

const TABS = [
  { id: "payout", label: "Payout", icon: Wallet },
  { id: "replays", label: "Replays", icon: PlayCircle },
  { id: "bookings", label: "Bookings", icon: CalendarClock },
] as const;

type DrawerTab = (typeof TABS)[number]["id"];

interface StudioMonetizationDrawerProps {
  open: boolean;
  onClose: () => void;
  initialTab?: DrawerTab;
}

export function StudioMonetizationDrawer({
  open,
  onClose,
  initialTab = "payout",
}: StudioMonetizationDrawerProps) {
  const [tab, setTab] = React.useState<DrawerTab>(initialTab);
  const [data, setData] = React.useState<StudioMonetizationData | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);
  const titleId = React.useId();
  const panelRef = React.useRef<HTMLDivElement>(null);
  const tabRefs = React.useRef<Array<HTMLButtonElement | null>>([]);

  React.useEffect(() => {
    if (!open) return;
    setTab(initialTab);
  }, [open, initialTab]);

  React.useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    panelRef.current?.focus();
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  React.useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    fetch("/api/creator/studio", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          if (payload?.error === "auth_required") {
            throw new Error("Sign in again to open creator tools.");
          }
          throw new Error(
            typeof payload?.error === "string"
              ? payload.error
              : "Could not load creator tools."
          );
        }
        return payload as StudioMonetizationData;
      })
      .then((payload) => setData(payload))
      .catch((fetchError: unknown) => {
        if (fetchError instanceof DOMException && fetchError.name === "AbortError") {
          return;
        }
        setError(
          fetchError instanceof Error
            ? fetchError.message
            : "Could not load creator tools."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [open, reloadKey]);

  if (!open) return null;

  const pendingBookings =
    data?.bookings.filter((booking) => booking.status === "pending").length ?? 0;

  const updateBooking = (updated: BookingView) => {
    setData((current) =>
      current
        ? {
            ...current,
            bookings: current.bookings.map((booking) =>
              booking.id === updated.id ? updated : booking
            ),
          }
        : current
    );
  };

  const focusTab = (index: number) => {
    const next = TABS[index];
    if (!next) return;
    setTab(next.id);
    tabRefs.current[index]?.focus();
  };

  return (
    <div className="fixed inset-0 z-[115]">
      <button
        type="button"
        aria-label="Close creator tools"
        onClick={onClose}
        className="absolute inset-0 bg-black/75 backdrop-blur-sm"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative ml-auto flex h-full w-full max-w-md flex-col overflow-hidden border-l border-white/10 bg-neutral-950 text-white shadow-2xl shadow-black/70 outline-none sm:max-w-lg"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 px-4 py-4 sm:px-5">
          <div className="min-w-0">
            <h2 id={titleId} className="text-sm font-bold tracking-tight text-white">
              Creator monetization
            </h2>
            <p className="mt-0.5 text-[11px] text-neutral-500">
              Payouts, replays and booking requests.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close creator monetization"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.03] text-neutral-400 transition-colors hover:bg-white/[0.07] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Creator monetization sections"
          className="flex shrink-0 border-b border-white/10 bg-neutral-950/80"
        >
          {TABS.map((item, index) => {
            const active = tab === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                ref={(element) => {
                  tabRefs.current[index] = element;
                }}
                type="button"
                role="tab"
                id={`studio-monetization-tab-${item.id}`}
                aria-selected={active}
                aria-controls={`studio-monetization-panel-${item.id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => setTab(item.id)}
                onKeyDown={(event) => {
                  if (
                    !["ArrowLeft", "ArrowRight", "Home", "End"].includes(
                      event.key
                    )
                  ) {
                    return;
                  }
                  event.preventDefault();
                  const nextIndex =
                    event.key === "Home"
                      ? 0
                      : event.key === "End"
                        ? TABS.length - 1
                        : (index +
                            (event.key === "ArrowRight" ? 1 : -1) +
                            TABS.length) %
                          TABS.length;
                  focusTab(nextIndex);
                }}
                className={cn(
                  "relative flex flex-1 items-center justify-center gap-1.5 px-2 py-3 text-[11px] font-bold uppercase tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-red-500/60",
                  active ? "text-white" : "text-neutral-500 hover:text-neutral-300"
                )}
              >
                <Icon
                  className={cn(
                    "h-3.5 w-3.5",
                    active ? "text-red-400" : "text-neutral-600"
                  )}
                />
                {item.label}
                {item.id === "bookings" && pendingBookings > 0 ? (
                  <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[9px] font-bold leading-none text-white">
                    {pendingBookings}
                  </span>
                ) : null}
                <span
                  className={cn(
                    "absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-red-500 transition-opacity",
                    active ? "opacity-100" : "opacity-0"
                  )}
                />
              </button>
            );
          })}
        </div>

        <div
          id={`studio-monetization-panel-${tab}`}
          role="tabpanel"
          aria-labelledby={`studio-monetization-tab-${tab}`}
          className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5"
        >
          {loading && !data ? (
            <div className="flex h-48 flex-col items-center justify-center gap-2 text-xs text-neutral-400">
              <Loader2 className="h-5 w-5 animate-spin text-red-400" />
              Loading creator tools…
            </div>
          ) : error && !data ? (
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 text-center">
              <p role="alert" className="text-xs text-red-300">
                {error}
              </p>
              <button
                type="button"
                onClick={() => setReloadKey((value) => value + 1)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[11px] font-semibold text-neutral-200 transition-colors hover:bg-white/[0.08]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Try again
              </button>
            </div>
          ) : data ? (
            <>
              {error ? (
                <p role="alert" className="mb-3 text-xs text-red-300">
                  {error}
                </p>
              ) : null}

              {tab === "payout" ? (
                <PayoutSettingsPanel
                  initial={data.payout}
                  earnings={data.earnings}
                />
              ) : null}

              {tab === "replays" ? (
                <ReplaysPanel
                  creatorName={data.creatorUsername}
                  initialReplays={data.replays}
                  viewer={{ authed: true, isOwner: true, diamondBalance: 0 }}
                  compact
                />
              ) : null}

              {tab === "bookings" ? (
                <div className="space-y-3">
                  <div>
                    <h3 className="text-sm font-bold tracking-tight text-white">
                      Booking requests
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-neutral-400">
                      Accept or decline 1-on-1 private session requests. Requesters
                      see the updated status in your room.
                    </p>
                  </div>
                  <BookingList
                    bookings={data.bookings}
                    mode="owner"
                    emptyMessage="No booking requests yet. Share your room so viewers can request a private session."
                    onUpdated={updateBooking}
                  />
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
