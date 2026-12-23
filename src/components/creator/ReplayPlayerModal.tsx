"use client";

import * as React from "react";
import { Clock } from "lucide-react";
import { HlsVideo } from "@/components/live/HlsVideo";
import { Modal } from "@/components/creator/Modal";
import { formatDuration, type ReplayView } from "@/lib/creatorEconomyTypes";

interface ReplayPlayerModalProps {
  replay: ReplayView | null;
  onClose: () => void;
}

export function ReplayPlayerModal({ replay, onClose }: ReplayPlayerModalProps) {
  if (!replay) return null;
  const duration = formatDuration(replay.durationSeconds);

  return (
    <Modal
      open={Boolean(replay)}
      onClose={onClose}
      title={replay.title}
      description={duration ? `Replay · ${duration}` : "Replay"}
      className="max-w-2xl"
    >
      <div className="overflow-hidden rounded-xl border border-white/10 bg-black">
        {replay.mediaUrl ? (
          <div className="relative aspect-video w-full">
            <HlsVideo
              key={replay.id}
              src={replay.mediaUrl}
              poster={replay.thumbnailUrl}
              controls
              muted={false}
              className="object-contain"
              ariaLabel={`Replay: ${replay.title}`}
            />
          </div>
        ) : (
          <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 px-4 text-center text-xs text-neutral-400">
            <Clock className="h-5 w-5 text-neutral-500" />
            This replay cannot be played right now.
          </div>
        )}
      </div>
    </Modal>
  );
}
