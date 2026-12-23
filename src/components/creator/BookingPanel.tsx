"use client";

import * as React from "react";
import Link from "next/link";
import {
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Gem,
  Loader2,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import { BookingList } from "@/components/creator/BookingList";
import { cn } from "@/lib/cn";
import {
  BOOKING_DURATIONS,
  BOOKING_QUOTE_MAX,
  BOOKING_QUOTE_MIN,
  type BookingView,
  type RoomViewerState,
} from "@/lib/creatorEconomyTypes";

const inputClass =
  "w-full rounded-xl border border-white/10 bg-neutral-950/70 px-3 py-2 text-xs text-white placeholder:text-neutral-600 focus:border-red-500/60 focus:outline-none focus:ring-2 focus:ring-red-500/30";
const labelClass =
  "block text-[10px] font-bold uppercase tracking-[0.16em] text-neutral-500";
const primaryButton =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-white transition-colors hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60";
const secondaryButton =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-[11px] font-semibold text-neutral-200 transition-colors hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60";

interface BookingPanelProps {
  username: string;
  href: string;
  viewer: RoomViewerState;
}

export function BookingPanel({ username, href, viewer }: BookingPanelProps) {
  const [bookings, setBookings] = React.useState<BookingView[]>(viewer.bookings);
  const [balance, setBalance] = React.useState(viewer.diamondBalance);
  const [formOpen, setFormOpen] = React.useState(false);
  const [duration, setDuration] = React.useState<number>(30);
  const [quote, setQuote] = React.useState("50");
  const [scheduledFor, setScheduledFor] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setBookings(viewer.bookings);
  }, [viewer.bookings]);

  React.useEffect(() => {
    setBalance(viewer.diamondBalance);
  }, [viewer.diamondBalance]);

  React.useEffect(() => {
    const handleDiamondChange = (event: Event) => {
      const nextBalance = (event as CustomEvent<{ balance?: number }>).detail?.balance;
      if (typeof nextBalance === "number") setBalance(nextBalance);
    };
    window.addEventListener("nexus:diamonds-changed", handleDiamondChange);
    return () =>
      window.removeEventListener("nexus:diamonds-changed", handleDiamondChange);
  }, []);

  const loginUrl = `/login?next=${encodeURIComponent(href)}`;

  if (!viewer.authed) {
    return (
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.06] bg-white/[0.035] text-red-300">
          <CalendarClock className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-white">Request a private session</p>
          <p className="mt-0.5 text-xs leading-relaxed text-neutral-400">
            Sign in to send @{username} a 1-on-1 booking request with your preferred
            duration, diamond quote and schedule notes.
          </p>
          <Link href={loginUrl} className={cn(primaryButton, "mt-2")}>
            Sign in to request
          </Link>
        </div>
      </div>
    );
  }

  if (viewer.isOwner) {
    const pendingCount = bookings.filter((item) => item.status === "pending").length;
    return (
      <div className="space-y-3">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.06] bg-white/[0.035] text-red-300">
            <CalendarClock className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white">
              Booking requests
              {pendingCount > 0 ? (
                <span className="ml-2 rounded-full bg-red-600 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
                  {pendingCount} pending
                </span>
              ) : null}
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-neutral-400">
              Accept or decline 1-on-1 requests for @{username}.
            </p>
          </div>
        </div>

        <div className="max-h-64 overflow-y-auto pr-1">
          <BookingList
            bookings={bookings}
            mode="owner"
            emptyMessage="No booking requests yet."
            onUpdated={(updated) =>
              setBookings((current) =>
                current.map((item) => (item.id === updated.id ? updated : item))
              )
            }
          />
        </div>
      </div>
    );
  }

  const submitRequest = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);

    const quoteValue = Number(quote);
    if (
      !Number.isInteger(quoteValue) ||
      quoteValue < BOOKING_QUOTE_MIN ||
      quoteValue > BOOKING_QUOTE_MAX
    ) {
      setError(
        `Enter a whole diamond quote from ${BOOKING_QUOTE_MIN} to ${BOOKING_QUOTE_MAX.toLocaleString()}.`
      );
      return;
    }
    if (notes.trim().length < 5) {
      setError("Add a few details about your schedule.");
      return;
    }

    let scheduledIso: string | null = null;
    if (scheduledFor) {
      const parsed = new Date(scheduledFor);
      if (Number.isNaN(parsed.getTime())) {
        setError("Enter a valid preferred time or leave it blank.");
        return;
      }
      scheduledIso = parsed.toISOString();
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/creator/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          durationMinutes: duration,
          diamondQuote: quoteValue,
          scheduledFor: scheduledIso,
          notes: notes.trim(),
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(
          payload?.error === "auth_required"
            ? "Sign in again to send a request."
            : typeof payload?.error === "string"
              ? payload.error
              : "Could not send this booking request."
        );
        return;
      }
      const created = payload.booking as BookingView;
      setBookings((current) => [created, ...current]);
      setNotes("");
      setScheduledFor("");
      setQuote("50");
      setFormOpen(false);
      toast.success("Booking request sent", {
        description: `@${username} will accept or decline it soon.`,
      });
    } catch {
      setError("Could not send this booking request. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.06] bg-white/[0.035] text-red-300">
          <CalendarClock className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white">Request a private session</p>
              <p className="mt-0.5 text-xs leading-relaxed text-neutral-400">
                Send @{username} a 1-on-1 request. Sending a request does not deduct diamonds.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setFormOpen((value) => !value);
                setError(null);
              }}
              aria-expanded={formOpen}
              className={cn(secondaryButton, "shrink-0 px-2.5")}
            >
              {formOpen ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
              {formOpen ? "Close" : "Request"}
            </button>
          </div>
        </div>
      </div>

      <p className="text-[11px] text-neutral-500">
        Your diamond balance:{" "}
        <span className="font-semibold tabular-nums text-neutral-300">
          {balance.toLocaleString()}
        </span>
      </p>

      {formOpen ? (
        <form
          onSubmit={(event) => void submitRequest(event)}
          className="space-y-2.5 rounded-xl border border-white/10 bg-neutral-950/50 p-3"
        >
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="booking-duration" className={labelClass}>
                Duration
              </label>
              <select
                id="booking-duration"
                value={duration}
                onChange={(event) => setDuration(Number(event.target.value))}
                className={cn(inputClass, "mt-1")}
              >
                {BOOKING_DURATIONS.map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {minutes} minutes
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="booking-quote" className={labelClass}>
                Diamond quote
              </label>
              <div className="relative mt-1">
                <Gem className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-500" />
                <input
                  id="booking-quote"
                  type="number"
                  min={BOOKING_QUOTE_MIN}
                  max={BOOKING_QUOTE_MAX}
                  step={1}
                  value={quote}
                  onChange={(event) => setQuote(event.target.value)}
                  className={cn(inputClass, "pl-8 tabular-nums")}
                />
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="booking-scheduled" className={labelClass}>
              Preferred time (optional)
            </label>
            <input
              id="booking-scheduled"
              type="datetime-local"
              value={scheduledFor}
              onChange={(event) => setScheduledFor(event.target.value)}
              className={cn(inputClass, "mt-1")}
            />
          </div>

          <div>
            <label htmlFor="booking-notes" className={labelClass}>
              Schedule notes
            </label>
            <textarea
              id="booking-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={3}
              maxLength={600}
              placeholder="Time zone, what you’d like to plan, anything the creator should know."
              className={cn(inputClass, "mt-1 resize-y")}
            />
          </div>

          {error ? (
            <p role="alert" className="text-xs text-red-400">
              {error}
            </p>
          ) : null}

          <button type="submit" disabled={submitting} className={cn(primaryButton, "w-full")}>
            {submitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            {submitting ? "Sending…" : "Send booking request"}
          </button>
        </form>
      ) : null}

      {bookings.length > 0 ? (
        <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-neutral-500">
            Your requests
          </p>
          <BookingList
            bookings={bookings}
            mode="viewer"
            onUpdated={(updated) =>
              setBookings((current) =>
                current.map((item) => (item.id === updated.id ? updated : item))
              )
            }
          />
        </div>
      ) : null}
    </div>
  );
}
