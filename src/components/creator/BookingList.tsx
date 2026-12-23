"use client";

import * as React from "react";
import { CalendarClock, Check, Clock, Gem, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import {
  formatDateTime,
  type BookingStatus,
  type BookingView,
} from "@/lib/creatorEconomyTypes";

type BookingMode = "owner" | "viewer";

const secondaryButton =
  "inline-flex items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-neutral-200 transition-colors hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60";
const primaryButton =
  "inline-flex items-center justify-center gap-1 rounded-lg bg-red-600 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-white transition-colors hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60";

const STATUS_STYLES: Record<BookingStatus, string> = {
  pending: "border-amber-500/30 bg-amber-500/10 text-amber-200",
  accepted: "border-emerald-500/30 bg-emerald-500/10 text-emerald-200",
  declined: "border-red-500/30 bg-red-500/10 text-red-200",
  cancelled: "border-white/10 bg-white/[0.04] text-neutral-400",
};

const STATUS_LABELS: Record<BookingStatus, string> = {
  pending: "Pending",
  accepted: "Accepted",
  declined: "Declined",
  cancelled: "Cancelled",
};

interface BookingListProps {
  bookings: BookingView[];
  mode: BookingMode;
  onUpdated: (booking: BookingView) => void;
  emptyMessage?: string;
}

export function BookingList({
  bookings,
  mode,
  onUpdated,
  emptyMessage,
}: BookingListProps) {
  const [pendingId, setPendingId] = React.useState<string | null>(null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});

  if (bookings.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-3 py-4 text-xs text-neutral-500">
        {emptyMessage ||
          (mode === "owner"
            ? "No booking requests yet."
            : "You haven’t requested a session yet.")}
      </p>
    );
  }

  const runAction = async (
    booking: BookingView,
    action: "accept" | "decline" | "cancel"
  ) => {
    if (pendingId) return;
    setPendingId(booking.id);
    setErrors((current) => {
      const next = { ...current };
      delete next[booking.id];
      return next;
    });

    try {
      const response = await fetch("/api/creator/bookings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: booking.id, action }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const message =
          payload?.error === "auth_required"
            ? "Sign in again to update this request."
            : payload?.error === "booking_not_pending"
              ? payload?.message || "This request was already handled."
              : typeof payload?.error === "string"
                ? payload.error.replace(/_/g, " ")
                : "Could not update this request.";
        setErrors((current) => ({ ...current, [booking.id]: message }));
        return;
      }
      onUpdated(payload.booking as BookingView);
      toast.success(
        action === "accept"
          ? "Booking accepted"
          : action === "decline"
            ? "Booking declined"
            : "Booking request cancelled"
      );
    } catch {
      setErrors((current) => ({
        ...current,
        [booking.id]: "Could not update this request. Try again.",
      }));
    } finally {
      setPendingId(null);
    }
  };

  return (
    <ul className="space-y-2.5">
      {bookings.map((booking) => {
        const busy = pendingId === booking.id;
        const requester = booking.requester;
        const title =
          mode === "owner"
            ? requester?.displayName || requester?.username || "Viewer"
            : "Your request";
        const subtitle =
          mode === "owner" && requester?.username
            ? `@${requester.username}`
            : null;
        const scheduledLabel = formatDateTime(booking.scheduledFor);
        const error = errors[booking.id];

        return (
          <li
            key={booking.id}
            className="rounded-xl border border-white/10 bg-neutral-950/50 p-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white">{title}</p>
                {subtitle ? (
                  <p className="truncate text-[10px] text-neutral-500">{subtitle}</p>
                ) : null}
              </div>
              <span
                className={cn(
                  "shrink-0 rounded-md border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider",
                  STATUS_STYLES[booking.status]
                )}
              >
                {STATUS_LABELS[booking.status]}
              </span>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold text-neutral-300">
              <span className="inline-flex items-center gap-1 rounded-md bg-white/[0.04] px-2 py-1">
                <Clock className="h-3 w-3 text-neutral-500" />
                {booking.durationMinutes} min
              </span>
              <span className="inline-flex items-center gap-1 rounded-md bg-white/[0.04] px-2 py-1">
                <Gem className="h-3 w-3 text-red-300" />
                {booking.diamondQuote.toLocaleString()} diamonds
              </span>
              {scheduledLabel ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-white/[0.04] px-2 py-1">
                  <CalendarClock className="h-3 w-3 text-neutral-500" />
                  {scheduledLabel}
                </span>
              ) : null}
            </div>

            {booking.notes ? (
              <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-relaxed text-neutral-400">
                {booking.notes}
              </p>
            ) : null}

            {booking.status === "pending" ? (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {mode === "owner" ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void runAction(booking, "accept")}
                      disabled={busy}
                      className={primaryButton}
                    >
                      {busy ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Check className="h-3 w-3" />
                      )}
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => void runAction(booking, "decline")}
                      disabled={busy}
                      className={secondaryButton}
                    >
                      {busy ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <X className="h-3 w-3" />
                      )}
                      Decline
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => void runAction(booking, "cancel")}
                    disabled={busy}
                    className={secondaryButton}
                  >
                    {busy ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <X className="h-3 w-3" />
                    )}
                    Cancel request
                  </button>
                )}
              </div>
            ) : null}

            {error ? (
              <p role="alert" className="mt-2 text-[11px] text-red-400">
                {error}
              </p>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
