"use client";

import * as React from "react";
import Link from "next/link";
import { Maximize2, Radio, X } from "lucide-react";
import { HlsVideo } from "@/components/live/HlsVideo";
import { LiveStreamViewer } from "@/components/live/LiveStreamViewer";
import type { RoomDetail } from "@/lib/roomTypes";

interface FloatingMiniPlayerProps {
  room: RoomDetail;
  onClose: () => void;
}

export function FloatingMiniPlayer({ room, onClose }: FloatingMiniPlayerProps) {
  const [previewFailed, setPreviewFailed] = React.useState(false);

  React.useEffect(() => {
    setPreviewFailed(false);
  }, [room.href]);

  const handlePreviewError = React.useCallback(() => {
    setPreviewFailed(true);
  }, []);

  const showPreviewImage = !room.isLive || previewFailed;

  return (
    <aside
      aria-label={`Mini player: ${room.displayName}`}
      className="fixed bottom-3 left-3 z-[90] w-[min(320px,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-white/15 bg-neutral-950/95 shadow-2xl shadow-black/70 backdrop-blur-xl sm:bottom-4 sm:left-4"
    >
      <div className="flex items-center gap-1.5 px-3 py-2">
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${room.isLive ? "animate-pulse bg-red-500" : "bg-neutral-600"}`}
          />
          <span className="truncate text-xs font-semibold text-white">
            {room.displayName}
          </span>
          <span className="hidden shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-neutral-300 sm:inline">
            Mini player
          </span>
        </span>
        <Link
          href={room.href}
          onClick={onClose}
          aria-label={`Return to ${room.displayName}'s room`}
          title="Return to room"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-300 transition-colors hover:bg-white/10 hover:text-white"
        >
          <Maximize2 className="h-4 w-4" />
        </Link>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close mini player"
          title="Close mini player"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="relative aspect-video w-full overflow-hidden bg-black">
        {room.kind === "community" &&
        room.streamId &&
        room.hostId &&
        room.isLive &&
        !room.isPrivate ? (
          <LiveStreamViewer
            streamId={room.streamId}
            hostId={room.hostId}
            mediaUrl={room.mediaUrl}
            modelUsername={room.username}
          />
        ) : room.kind === "external" &&
          room.streamUrl &&
          room.isLive &&
          !previewFailed ? (
          <HlsVideo
            src={room.streamUrl}
            poster={room.previewUrl}
            onError={handlePreviewError}
          />
        ) : showPreviewImage && room.previewUrl ? (
          <img
            src={room.previewUrl}
            alt={`${room.displayName} room preview`}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-neutral-900 text-2xl font-bold text-neutral-700">
            {(room.displayName || "?").charAt(0).toUpperCase()}
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-black/85 to-transparent px-3 pb-2 pt-8 text-[10px] font-semibold uppercase tracking-wider text-white">
          <span className="inline-flex items-center gap-1.5">
            <Radio className="h-3 w-3 text-red-400" />
            {room.isLive ? "Live room" : "Offline"}
          </span>
          <span className="truncate text-neutral-300">@{room.username}</span>
        </div>
      </div>
    </aside>
  );
}
