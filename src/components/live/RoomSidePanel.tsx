"use client";

import * as React from "react";
import Link from "next/link";
import {
  CalendarClock,
  Check,
  ExternalLink,
  Lock,
  Radio,
} from "lucide-react";
import { RoomChat } from "@/components/live/RoomChat";
import { TipBar } from "@/components/live/TipBar";
import { cn } from "@/lib/cn";
import { toSafeHttpUrl } from "@/lib/mediaUrl";
import type { RoomAuthState, RoomDetail } from "@/lib/roomTypes";

type RoomMode = "public" | "private" | "booking";

const MODES = [
  { id: "public", label: "Public", icon: Radio },
  { id: "private", label: "Private", icon: Lock },
  { id: "booking", label: "Booking", icon: CalendarClock },
] as const;

const PRIMARY_ACTION =
  "mt-2 inline-flex items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-white transition-colors hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-60";
const SECONDARY_ACTION =
  "mt-2 inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold text-neutral-200 transition-colors hover:bg-white/[0.08] hover:text-white";

interface RoomSidePanelProps {
  room: RoomDetail;
  locked: boolean;
  privateUnlocked: boolean;
  authState: RoomAuthState;
  unlocking: boolean;
  unlockError: string | null;
  onUnlock: () => void;
}

export function RoomSidePanel({
  room,
  locked,
  privateUnlocked,
  authState,
  unlocking,
  unlockError,
  onUnlock,
}: RoomSidePanelProps) {
  const [mode, setMode] = React.useState<RoomMode>("public");
  const tabRefs = React.useRef<Array<HTMLButtonElement | null>>([]);

  React.useEffect(() => {
    setMode("public");
  }, [room.href]);

  const isCommunity = room.kind === "community";
  const officialUrl = toSafeHttpUrl(room.officialUrl);
  const loginUrl = `/login?next=${encodeURIComponent(room.href)}`;
  const bookingHref = `/support/contact?topic=booking&creator=${encodeURIComponent(room.username)}`;

  let modeBody: React.ReactNode;

  if (mode === "public") {
    modeBody = (
      <ModeNotice icon={Radio} title="Public room">
        Everyone can watch and join the live chat.
      </ModeNotice>
    );
  } else if (mode === "private") {
    if (!isCommunity) {
      modeBody = (
        <ModeNotice icon={Lock} title="Private sessions">
          Private shows for this creator are arranged on the official network.
          {officialUrl ? <OfficialRoomLink href={officialUrl} /> : null}
        </ModeNotice>
      );
    } else if (!room.isLive) {
      modeBody = (
        <ModeNotice icon={Lock} title="Private room">
          Private rooms open while the creator is live. You can request a slot in
          Booking.
          <button
            type="button"
            onClick={() => setMode("booking")}
            className={SECONDARY_ACTION}
          >
            Request a slot
          </button>
        </ModeNotice>
      );
    } else if (room.isPrivate && locked) {
      modeBody = (
        <ModeNotice icon={Lock} title="Private room locked">
          Unlock for {room.privateEntryTokens} tokens to watch clearly and join
          the chat.
          {authState === "loading" ? (
            <div className="mt-2 flex h-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-[11px] text-neutral-500">
              Checking access…
            </div>
          ) : authState === "guest" ? (
            <Link href={loginUrl} className={PRIMARY_ACTION}>
              Sign in to unlock
            </Link>
          ) : (
            <button
              type="button"
              onClick={onUnlock}
              disabled={unlocking}
              className={PRIMARY_ACTION}
            >
              {unlocking
                ? "Unlocking…"
                : `Unlock • ${room.privateEntryTokens} tokens`}
            </button>
          )}
          {unlockError ? (
            <p role="alert" className="mt-2 text-xs text-red-400">
              {unlockError}
            </p>
          ) : null}
        </ModeNotice>
      );
    } else if (room.isPrivate && privateUnlocked) {
      modeBody = (
        <ModeNotice icon={Check} title="Private access active">
          You&apos;re checked in. This room stays unlocked for your account.
        </ModeNotice>
      );
    } else {
      modeBody = (
        <ModeNotice icon={Lock} title="Private room">
          This creator hasn&apos;t opened a private room right now.
          <button
            type="button"
            onClick={() => setMode("booking")}
            className={SECONDARY_ACTION}
          >
            Request a private slot
          </button>
        </ModeNotice>
      );
    }
  } else if (!isCommunity) {
    modeBody = (
      <ModeNotice icon={CalendarClock} title="Booking">
        Bookings for this creator are handled on the official network.
        {officialUrl ? <OfficialRoomLink href={officialUrl} /> : null}
      </ModeNotice>
    );
  } else {
    modeBody = (
      <ModeNotice icon={CalendarClock} title="Booking">
        Contact NexusLive support to request a private slot with @
        {room.username}. Availability is confirmed before anything is charged.
        <Link href={bookingHref} className={SECONDARY_ACTION}>
          Contact support
        </Link>
      </ModeNotice>
    );
  }

  return (
    <aside
      aria-label="Room panel"
      className="flex h-[min(640px,80vh)] min-h-[520px] flex-col overflow-hidden rounded-2xl border border-white/10 bg-neutral-900/40 shadow-2xl shadow-black/40 md:sticky md:top-20 md:h-[calc(100vh-7rem)] md:max-h-[760px] md:min-h-[540px]"
    >
      <div
        role="tablist"
        aria-label="Room mode"
        className="flex shrink-0 border-b border-white/[0.08] bg-neutral-950/40"
      >
        {MODES.map((item, index) => {
          const active = mode === item.id;
          const Icon = item.icon;

          return (
            <button
              key={item.id}
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              type="button"
              role="tab"
              id={`room-tab-${item.id}`}
              aria-selected={active}
              aria-controls={active ? `room-mode-${item.id}` : undefined}
              tabIndex={active ? 0 : -1}
              onClick={() => setMode(item.id)}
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
                      ? MODES.length - 1
                      : (index +
                          (event.key === "ArrowRight" ? 1 : -1) +
                          MODES.length) %
                        MODES.length;
                setMode(MODES[nextIndex].id);
                tabRefs.current[nextIndex]?.focus();
              }}
              className={cn(
                "relative flex flex-1 items-center justify-center gap-1.5 px-2 py-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-red-500/60",
                active
                  ? "text-white"
                  : "text-neutral-500 hover:text-neutral-300"
              )}
            >
              <Icon
                className={cn(
                  "h-3.5 w-3.5",
                  active ? "text-red-400" : "text-neutral-600"
                )}
              />
              {item.label}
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
        id={`room-mode-${mode}`}
        role="tabpanel"
        aria-labelledby={`room-tab-${mode}`}
        className="shrink-0 border-b border-white/[0.06] px-4 py-3"
      >
        {modeBody}
      </div>

      <TipBar room={room} authState={authState} />
      <RoomChat room={room} className="min-h-0 flex-1" />
    </aside>
  );
}

function ModeNotice({
  icon: Icon,
  title,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.06] bg-white/[0.035] text-red-300">
        <Icon className="h-3.5 w-3.5" />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-semibold text-white">{title}</p>
        <div className="mt-0.5 text-xs leading-relaxed text-neutral-400">
          {children}
        </div>
      </div>
    </div>
  );
}

function OfficialRoomLink({ href }: { href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={SECONDARY_ACTION}
    >
      Open official room
      <ExternalLink className="h-3 w-3" />
    </a>
  );
}
