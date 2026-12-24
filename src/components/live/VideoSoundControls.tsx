"use client";

import * as React from "react";
import { Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/cn";

export function useVideoSound(
  videoRef: React.RefObject<HTMLVideoElement | null>
) {
  const [soundEnabled, setSoundEnabled] = React.useState(false);
  const [volume, setVolume] = React.useState(1);

  const apply = React.useCallback(
    (enabled: boolean, nextVolume: number) => {
      const clamped = Number.isFinite(nextVolume)
        ? Math.min(1, Math.max(0, nextVolume))
        : 1;
      const nextEnabled = enabled && clamped > 0;
      const video = videoRef.current;
      if (video) {
        video.volume = clamped;
        video.muted = !nextEnabled;
        if (nextEnabled && video.paused) {
          void video.play().catch(() => undefined);
        }
      }
      setVolume(clamped);
      setSoundEnabled(nextEnabled);
    },
    [videoRef]
  );

  const toggleSound = React.useCallback(() => {
    if (soundEnabled) {
      apply(false, volume);
    } else {
      apply(true, 1);
    }
  }, [apply, soundEnabled, volume]);

  const changeVolume = React.useCallback(
    (nextVolume: number) => {
      apply(nextVolume > 0, nextVolume);
    },
    [apply]
  );

  return { soundEnabled, volume, toggleSound, changeVolume };
}

interface VideoSoundControlsProps {
  soundEnabled: boolean;
  volume: number;
  onToggleSound: () => void;
  onVolumeChange: (volume: number) => void;
  className?: string;
}

export function VideoSoundControls({
  soundEnabled,
  volume,
  onToggleSound,
  onVolumeChange,
  className,
}: VideoSoundControlsProps) {
  const effectiveVolume = soundEnabled ? volume : 0;
  const percent = Math.round(effectiveVolume * 100);

  return (
    <div
      className={cn(
        "absolute bottom-3 right-3 z-30 flex items-center gap-2 rounded-full border border-white/15 bg-black/75 p-1.5 pr-3 shadow-xl shadow-black/50 backdrop-blur-md",
        className
      )}
    >
      <button
        type="button"
        onClick={onToggleSound}
        aria-label={soundEnabled ? "Mute stream audio" : "Unmute stream audio"}
        aria-pressed={soundEnabled}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[10px] font-black uppercase tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/70",
          soundEnabled
            ? "bg-white/10 text-white hover:bg-white/20"
            : "bg-red-600 text-white shadow-lg shadow-red-600/30 hover:bg-red-500"
        )}
      >
        {soundEnabled ? (
          <Volume2 className="h-4 w-4" aria-hidden="true" />
        ) : (
          <VolumeX className="h-4 w-4" aria-hidden="true" />
        )}
        <span>{soundEnabled ? "Sound On" : "Click to Unmute"}</span>
      </button>

      <label className="flex items-center gap-1.5">
        <span className="sr-only">Stream volume</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={effectiveVolume}
          onChange={(event) => onVolumeChange(Number(event.target.value))}
          aria-label="Stream volume"
          className="h-1 w-20 cursor-pointer accent-red-500"
        />
        <span className="w-8 text-right text-[10px] font-semibold tabular-nums text-neutral-300">
          {percent}%
        </span>
      </label>
    </div>
  );
}
