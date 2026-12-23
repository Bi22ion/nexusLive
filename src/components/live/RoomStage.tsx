"use client";

import * as React from "react";
import Link from "next/link";
import {
  ExternalLink,
  Eye,
  Loader2,
  Lock,
  PictureInPicture2,
  Radio,
  RefreshCw,
  WifiOff,
} from "lucide-react";
import { LiveStreamViewer } from "@/components/live/LiveStreamViewer";
import { HlsVideo } from "@/components/live/HlsVideo";
import { useRoomSession } from "@/components/live/RoomSessionProvider";
import { cn } from "@/lib/cn";
import { toSafeHttpUrl } from "@/lib/mediaUrl";
import {
  canPinRoom,
  type RoomAuthState,
  type RoomDetail,
} from "@/lib/roomTypes";

interface RoomStageProps {
  room: RoomDetail;
  locked: boolean;
  authState: RoomAuthState;
  unlocking: boolean;
  unlockError: string | null;
  onUnlock: () => void;
  mounted: boolean;
}

export function RoomStage({
  room,
  locked,
  authState,
  unlocking,
  unlockError,
  onUnlock,
  mounted,
}: RoomStageProps) {
  const { pipEnabled, setPipEnabled } = useRoomSession();
  const [externalStatus, setExternalStatus] = React.useState<
    "connecting" | "live" | "error"
  >("connecting");
  const [retryKey, setRetryKey] = React.useState(0);

  const canPin = canPinRoom(room);
  const officialUrl = toSafeHttpUrl(room.officialUrl);
  const loginUrl = `/login?next=${encodeURIComponent(room.href)}`;
  const isExternal = room.kind === "external";
  const hasExternalPreview = isExternal && Boolean(room.streamUrl);

  React.useEffect(() => {
    setExternalStatus("connecting");
  }, [retryKey]);

  const handlePreviewReady = React.useCallback(() => {
    setExternalStatus("live");
  }, []);

  const handlePreviewError = React.useCallback(() => {
    setExternalStatus("error");
  }, []);

  const retryPreview = () => {
    setExternalStatus("connecting");
    setRetryKey((value) => value + 1);
  };

  let stageContent: React.ReactNode;

  if (isExternal) {
    stageContent = (
      <>
        {room.previewUrl && (!hasExternalPreview || externalStatus !== "live") ? (
          <img
            src={room.previewUrl}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full scale-105 object-cover opacity-35 blur-xl"
          />
        ) : null}

        {hasExternalPreview && externalStatus !== "error" ? (
          <HlsVideo
            key={`${room.href}-${retryKey}`}
            src={room.streamUrl as string}
            poster={room.previewUrl}
            className="relative"
            onReady={handlePreviewReady}
            onError={handlePreviewError}
          />
        ) : null}

        {hasExternalPreview && externalStatus === "connecting" ? (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/35 text-neutral-100">
            <Loader2 className="h-6 w-6 animate-spin text-red-400" />
            <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-neutral-300">
              Tuning in
            </span>
          </div>
        ) : null}

        {!hasExternalPreview || externalStatus === "error" ? (
          <ExternalRoomFallback
            room={room}
            officialUrl={officialUrl}
            interrupted={externalStatus === "error"}
            onRetry={hasExternalPreview ? retryPreview : undefined}
          />
        ) : null}
      </>
    );
  } else if (room.isLive && room.streamId && room.hostId) {
    stageContent = (
      <>
        <LiveStreamViewer
          streamId={room.streamId}
          hostId={room.hostId}
          mediaUrl={room.mediaUrl}
          modelUsername={room.username}
          className={locked ? "scale-105 blur-2xl brightness-50" : ""}
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/15" />

        {locked ? (
          <div className="absolute inset-0 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-neutral-950/90 p-5 text-center shadow-2xl">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-red-500/10 text-red-300">
                <Lock className="h-5 w-5" />
              </div>
              <h2 className="mt-3 text-sm font-bold text-white">Private room</h2>
              <p className="mt-1 text-xs leading-relaxed text-neutral-400">
                Unlock this room to watch clearly and join the live chat.
              </p>

              {authState === "loading" ? (
                <div className="mt-4 flex h-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.03] text-xs text-neutral-400">
                  Checking access…
                </div>
              ) : authState === "guest" ? (
                <Link
                  href={loginUrl}
                  className="mt-4 inline-flex h-10 w-full items-center justify-center rounded-xl bg-red-600 px-4 text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-red-500"
                >
                  Sign in to unlock
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={onUnlock}
                  disabled={unlocking}
                  className="mt-4 inline-flex h-10 w-full items-center justify-center rounded-xl bg-red-600 px-4 text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {unlocking
                    ? "Unlocking…"
                    : `Unlock for ${room.privateEntryTokens} tokens`}
                </button>
              )}

              {unlockError ? (
                <p role="alert" className="mt-2.5 text-xs text-red-400">
                  {unlockError}
                </p>
              ) : null}
            </div>
          </div>
        ) : null}
      </>
    );
  } else {
    stageContent = (
      <div className="absolute inset-0 flex items-center justify-center bg-neutral-950">
        {room.previewUrl ? (
          <img
            src={room.previewUrl}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-cover opacity-20 blur-2xl"
          />
        ) : null}
        <div className="relative flex max-w-xs flex-col items-center px-5 text-center">
          <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-neutral-900 text-xl font-bold text-neutral-500">
            {room.avatarUrl ? (
              <img
                src={room.avatarUrl}
                alt=""
                className="h-full w-full object-cover"
              />
            ) : (
              (room.displayName || "?").charAt(0).toUpperCase()
            )}
          </div>
          <h2 className="mt-3 text-base font-bold text-white">
            {room.displayName} is offline
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-neutral-500">
            This room isn&apos;t broadcasting right now. Browse the related live
            rooms below.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-neutral-900/40 shadow-2xl shadow-black/40">
      <div className="relative aspect-video w-full overflow-hidden bg-black">
        {stageContent}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-white/10 bg-neutral-950/85 px-3.5 py-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[10px] font-bold uppercase tracking-wider",
              room.isLive
                ? "bg-red-600 text-white"
                : "bg-neutral-800 text-neutral-300"
            )}
          >
            {room.isLive ? (
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
            ) : (
              <WifiOff className="h-3 w-3" />
            )}
            {room.isLive ? "Live" : "Offline"}
          </span>

          {room.isPrivate && room.kind === "community" ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-300">
              <Lock className="h-3 w-3" />
              {locked ? "Locked" : "Unlocked"}
            </span>
          ) : null}

          {room.category ? (
            <span className="max-w-[140px] truncate rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-300">
              {room.category}
            </span>
          ) : null}

          {room.isHd ? (
            <span className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
              HD
            </span>
          ) : null}
        </div>

        <div className="ml-auto flex items-center gap-2">
          <span
            aria-label={`${room.viewers} viewers`}
            className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.03] px-2.5 py-1.5 text-xs font-semibold text-neutral-300"
          >
            <Eye className="h-3.5 w-3.5 text-neutral-500" />
            <span className="tabular-nums" suppressHydrationWarning>
              {mounted ? room.viewers.toLocaleString("en-US") : "—"}
            </span>
          </span>

          <button
            type="button"
            onClick={() => setPipEnabled(!pipEnabled)}
            disabled={!canPin}
            aria-pressed={canPin && pipEnabled}
            aria-label={
              pipEnabled
                ? "Turn off mini-player when switching rooms"
                : "Turn on mini-player when switching rooms"
            }
            title={
              !canPin
                ? "Only public live rooms can continue in the mini-player"
                : pipEnabled
                  ? "Mini-player is on when you switch rooms"
                  : "Mini-player is off"
            }
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60",
              canPin && pipEnabled
                ? "border-red-500/30 bg-red-500/10 text-red-200 hover:bg-red-500/15"
                : "border-white/[0.08] bg-white/[0.03] text-neutral-400 hover:bg-white/[0.06] hover:text-neutral-200",
              !canPin && "cursor-not-allowed opacity-45 hover:bg-white/[0.03] hover:text-neutral-400"
            )}
          >
            <PictureInPicture2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Mini-player</span>
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                canPin && pipEnabled ? "bg-red-400" : "bg-neutral-600"
              )}
            />
          </button>
        </div>
      </div>
    </div>
  );
}

function ExternalRoomFallback({
  room,
  officialUrl,
  interrupted,
  onRetry,
}: {
  room: RoomDetail;
  officialUrl: string | null;
  interrupted: boolean;
  onRetry?: () => void;
}) {
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-neutral-950/85 p-5 text-center backdrop-blur-sm">
      {room.previewUrl ? (
        <img
          src={room.previewUrl}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full object-cover opacity-15 blur-2xl"
        />
      ) : null}

      <div className="relative flex max-w-sm flex-col items-center gap-3">
        <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-neutral-900">
          {room.avatarUrl || room.previewUrl ? (
            <img
              src={room.avatarUrl || room.previewUrl || ""}
              alt=""
              className="h-full w-full object-cover"
            />
          ) : (
            <Radio className="h-6 w-6 text-red-400" />
          )}
        </div>

        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-red-500/20 bg-red-500/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-red-300">
            <Radio className="h-3 w-3 animate-pulse" />
            Live on partner network
          </div>
          <h2 className="mt-2 text-base font-bold text-white">
            {room.displayName}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-neutral-400">
            {interrupted
              ? "The in-app preview was interrupted. Retry it here or continue in the official room."
              : "This creator streams on the official partner network. Open the official room to keep watching."}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-2 text-xs font-semibold text-neutral-200 transition-colors hover:bg-white/[0.09] hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry preview
            </button>
          ) : null}
          {officialUrl ? (
            <a
              href={officialUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-red-500"
            >
              Open official room
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : null}
        </div>
      </div>
    </div>
  );
}
