"use client";

import * as React from "react";
import Hls from "hls.js";
import { isHlsUrl } from "@/lib/mediaUrl";
import { cn } from "@/lib/cn";
import {
  VideoSoundControls,
  useVideoSound,
} from "@/components/live/VideoSoundControls";

interface HlsVideoProps {
  src: string;
  poster?: string | null;
  className?: string;
  muted?: boolean;
  controls?: boolean;
  autoPlay?: boolean;
  soundControls?: boolean;
  ariaLabel?: string;
  onReady?: () => void;
  onError?: () => void;
}

export function HlsVideo({
  src,
  poster,
  className,
  muted = true,
  controls = false,
  autoPlay = true,
  soundControls = false,
  ariaLabel = "Live video preview",
  onReady,
  onError,
}: HlsVideoProps) {
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const onReadyRef = React.useRef(onReady);
  const onErrorRef = React.useRef(onError);
  const { soundEnabled, volume, toggleSound, changeVolume } =
    useVideoSound(videoRef);
  const [isPlaying, setIsPlaying] = React.useState(false);

  React.useEffect(() => {
    onReadyRef.current = onReady;
    onErrorRef.current = onError;
  }, [onError, onReady]);

  React.useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = soundControls ? !soundEnabled : muted;
    video.volume = volume;
  }, [muted, soundControls, soundEnabled, volume]);

  React.useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return;

    let active = true;
    let hls: Hls | null = null;
    setIsPlaying(false);

    const markReady = () => {
      if (!active) return;
      setIsPlaying(true);
      onReadyRef.current?.();
    };
    const markError = () => {
      if (active) onErrorRef.current?.();
    };

    video.addEventListener("playing", markReady);
    video.addEventListener("error", markError);

    if (isHlsUrl(src)) {
      if (Hls.isSupported()) {
        hls = new Hls({ enableWorker: true, lowLatencyMode: true });
        hls.loadSource(src);
        hls.attachMedia(video);
        let networkRetries = 0;
        let mediaRetries = 0;

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          void video.play().catch(() => undefined);
        });
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal || !active) return;

          if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRetries < 2) {
            networkRetries += 1;
            try {
              hls?.startLoad();
              return;
            } catch {
              // Fall through to the fallback overlay.
            }
          }

          if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < 2) {
            mediaRetries += 1;
            try {
              hls?.recoverMediaError();
              return;
            } catch {
              // Fall through to the fallback overlay.
            }
          }

          markError();
        });
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = src;
        void video.play().catch(() => undefined);
      } else {
        markError();
      }
    } else {
      video.src = src;
      void video.play().catch(() => undefined);
    }

    return () => {
      active = false;
      video.removeEventListener("playing", markReady);
      video.removeEventListener("error", markError);
      if (hls) {
        try {
          hls.destroy();
        } catch {
          // Best-effort cleanup.
        }
      }
    };
  }, [src]);

  const videoElement = (
    <video
      ref={videoRef}
      className={cn("h-full w-full bg-black object-cover", className)}
      poster={poster || undefined}
      autoPlay={autoPlay}
      muted={soundControls ? !soundEnabled : muted}
      controls={controls}
      playsInline
      preload="auto"
      aria-label={ariaLabel}
    />
  );

  if (!soundControls) return videoElement;

  return (
    <div className="relative h-full w-full">
      {videoElement}
      {isPlaying ? (
        <VideoSoundControls
          soundEnabled={soundEnabled}
          volume={volume}
          onToggleSound={toggleSound}
          onVolumeChange={changeVolume}
        />
      ) : null}
    </div>
  );
}
