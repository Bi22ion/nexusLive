"use client";

import { useEffect, useRef, useState } from "react";
import Hls from "hls.js";
import { Volume2, VolumeX } from "lucide-react";

interface VideoPlayerProps {
  src: string;
  className?: string;
}

export function VideoPlayer({ src, className = "" }: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  const [volume, setVolume] = useState(1);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return;

    let hls: Hls | null = null;
    if (Hls.isSupported()) {
      hls = new Hls();
      hls.loadSource(src);
      hls.attachMedia(video);
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          console.warn("HLS playback failed:", data.type, data.details);
        }
      });
    } else if (video.canPlayType("application/vnd.apple.mpegurl") || video.canPlayType("video/mp4")) {
      video.src = src;
    }

    return () => {
      if (hls) {
        hls.destroy();
      }
    };
  }, [src]);

  const applyAudio = (nextMuted: boolean, nextVolume: number) => {
    setMuted(nextMuted);
    setVolume(nextVolume);
    const video = videoRef.current;
    if (!video) return;
    video.muted = nextMuted;
    video.volume = nextVolume;
    if (!nextMuted) {
      video.play().catch(() => undefined);
    }
  };

  return (
    <div className={`relative h-full w-full ${className}`}>
      <video
        ref={videoRef}
        className="h-full w-full"
        controls
        autoPlay
        muted={muted}
        playsInline
        onClick={() => {
          if (videoRef.current?.muted) applyAudio(false, volume || 1);
        }}
      />
      <div className="absolute right-3 top-3 z-30 flex items-center gap-2">
        {!muted && (
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={volume}
            aria-label="Volume"
            onChange={(event) => {
              const next = Number(event.target.value);
              applyAudio(next === 0, next);
            }}
            className="h-1 w-20 cursor-pointer accent-white"
          />
        )}
        <button
          type="button"
          onClick={() => applyAudio(!muted, muted ? volume || 1 : volume)}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-black/75 px-3 text-[11px] font-bold uppercase tracking-wider text-white"
          aria-label={muted ? "Unmute" : "Mute"}
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          {muted ? "Unmute" : "Volume"}
        </button>
      </div>
    </div>
  );
}
