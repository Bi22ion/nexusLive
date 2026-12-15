"use client";

import * as React from "react";
import Link from "next/link";
import Hls from "hls.js";
import { ExternalLink, Gem, Heart, Radio, X, Loader2, Play } from "lucide-react";
import type { StripcashModel } from "@/lib/modelFilters";
import { previewFor } from "@/lib/stripcashUtils";
import { useLiveFavorites } from "@/components/live/LiveFavorites";

interface StripcashModelPlayerProps {
  model: StripcashModel;
  affiliateUrl: string;
  onClose: () => void;
}

type PlayerState = "connecting" | "live" | "error" | "external";

function isHlsUrl(url: string): boolean {
  return url.toLowerCase().includes(".m3u8");
}

function isDirectVideoUrl(url: string): boolean {
  const lower = url.toLowerCase().split("?")[0];
  return (
    lower.endsWith(".mp4") ||
    lower.endsWith(".webm") ||
    lower.endsWith(".ogg") ||
    lower.endsWith(".mov") ||
    isHlsUrl(lower)
  );
}

function isFrameBlockedUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    lower.includes("stripchat") ||
    lower.includes("whitetrafsa") ||
    lower.includes("crakrevenue") ||
    lower.includes("frtayb") ||
    lower.includes("chaturbate") ||
    lower.includes("bongacams") ||
    lower.includes("livejasmin")
  );
}

function isEmbeddable(url: string): boolean {
  if (!url || isDirectVideoUrl(url) || isFrameBlockedUrl(url)) return false;
  const lower = url.toLowerCase();
  return lower.includes("/embed") || lower.includes("player");
}

export function StripcashModelPlayer({ model, affiliateUrl, onClose }: StripcashModelPlayerProps) {
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const hlsRef = React.useRef<Hls | null>(null);
  const activeRef = React.useRef(true);
  const [state, setState] = React.useState<PlayerState>("connecting");
  const favorites = useLiveFavorites();

  const modelUsername = model.username || model.displayName || model.name || "Model";
  const preview = previewFor(model);
  const streamUrl = model.hlsUrl || (model.streamUrl && isDirectVideoUrl(model.streamUrl) ? model.streamUrl : "");
  const embedUrl = model.embedUrl && isEmbeddable(model.embedUrl) ? model.embedUrl : "";
  const tags = (model.tags ?? []).slice(0, 6);
  const favorited = favorites.has(modelUsername);

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  React.useEffect(() => {
    activeRef.current = true;

    if (!streamUrl) {
      setState(embedUrl ? "live" : "external");
      return;
    }

    setState("connecting");
    const video = videoRef.current;
    if (!video) {
      setState("external");
      return;
    }

    if (hlsRef.current) {
      try {
        hlsRef.current.destroy();
      } catch {
        /* ignore */
      }
      hlsRef.current = null;
    }

    if (isHlsUrl(streamUrl)) {
      if (Hls.isSupported()) {
        const hls = new Hls({ enableWorker: true, lowLatencyMode: true });
        hlsRef.current = hls;
        hls.loadSource(streamUrl);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (!activeRef.current) return;
          video.play().then(() => setState("live")).catch(() => setState("live"));
        });
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!activeRef.current || !data.fatal) return;
          setState("error");
        });
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = streamUrl;
        video.play().then(() => setState("live")).catch(() => setState("live"));
      } else {
        setState("error");
      }
    } else {
      video.src = streamUrl;
      video.play().then(() => setState("live")).catch(() => setState("live"));
    }

    const onError = () => {
      if (activeRef.current) setState("error");
    };
    video.addEventListener("error", onError);

    return () => {
      activeRef.current = false;
      video.removeEventListener("error", onError);
      if (hlsRef.current) {
        try {
          hlsRef.current.destroy();
        } catch {
          /* ignore */
        }
        hlsRef.current = null;
      }
    };
  }, [embedUrl, streamUrl]);

  const showVideo = Boolean(streamUrl) && (state === "connecting" || state === "live");
  const showStage = !showVideo && !embedUrl && (state === "external" || state === "error");

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#070409]/88 p-3 backdrop-blur-xl sm:p-6">
      <div className="relative flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-rose-500/30 bg-[#100814] shadow-[0_30px_120px_rgba(136,19,55,0.35)]">
        <div className="flex items-center justify-between gap-3 border-b border-rose-500/20 px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-white">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-300" />
                Live
              </span>
              <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                {(model.viewersCount || model.usersCount || 0).toLocaleString()} watching
              </span>
            </div>
            <h3 className="mt-1 truncate text-base font-semibold text-white">{modelUsername}</h3>
          </div>
          <button
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-rose-500/20 text-rose-100/80 transition hover:border-rose-500/60 hover:text-white"
            aria-label="Close theater"
            type="button"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative aspect-video w-full bg-[#070409]">
          {showVideo && (
            <video
              ref={videoRef}
              className="h-full w-full object-cover"
              autoPlay
              playsInline
              muted
              poster={preview}
            />
          )}

          {embedUrl && !showVideo && (
            <iframe
              src={embedUrl}
              title={`${modelUsername} live room`}
              className="h-full w-full border-0"
              allow="autoplay; fullscreen; encrypted-media"
              allowFullScreen
            />
          )}

          {state === "connecting" && showVideo && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#070409]/70 text-rose-100">
              <Loader2 className="h-7 w-7 animate-spin text-rose-300" />
              <span className="text-[11px] uppercase tracking-[0.22em] text-rose-100/70">Opening the room</span>
            </div>
          )}

          {showStage && (
            <div className="absolute inset-0 overflow-hidden">
              {preview ? (
                <img src={preview} alt="" className="stage-drift h-full w-full object-cover" />
              ) : (
                <div className="h-full w-full bg-gradient-to-br from-rose-950 via-[#170C1D] to-[#070409]" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#070409] via-[#070409]/55 to-rose-950/20" />
              <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full border border-amber-300/40 bg-rose-600/30 text-white shadow-[0_0_40px_rgba(225,29,72,0.45)]">
                  <Play className="ml-1 h-7 w-7 fill-current" />
                </div>
                <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-rose-400/30 bg-rose-600/20 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-rose-100">
                  <Radio className="h-3 w-3 animate-pulse" />
                  Live now
                </div>
                <p className="max-w-sm text-sm text-rose-50/80">
                  Step into {modelUsername}&apos;s private room. The preview stays here until you enter.
                </p>
                {affiliateUrl ? (
                  <a
                    href={affiliateUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-5 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-rose-600 via-pink-600 to-fuchsia-800 px-6 py-3 text-xs font-bold uppercase tracking-[0.16em] text-white shadow-[0_0_32px_rgba(225,29,72,0.45)] transition hover:scale-[1.03]"
                  >
                    Enter Private / Live Room
                    <ExternalLink className="h-4 w-4" />
                  </a>
                ) : null}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-3 border-t border-rose-500/20 bg-[#170C1D]/80 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex flex-wrap gap-1.5">
            {tags.length > 0 ? (
              tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full border border-rose-500/20 bg-white/5 px-2.5 py-1 text-[10px] uppercase tracking-wider text-rose-100/80"
                >
                  {tag}
                </span>
              ))
            ) : (
              <span className="text-xs text-rose-100/50">Live on NexusLive</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => favorites.toggle(modelUsername)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-semibold transition ${
                favorited
                  ? "border-rose-400/50 bg-rose-500/20 text-rose-100"
                  : "border-rose-500/20 text-rose-100/80 hover:border-rose-500/50"
              }`}
            >
              <Heart className={`h-3.5 w-3.5 ${favorited ? "fill-rose-400 text-rose-300" : ""}`} />
              Favorite
            </button>
            <Link
              href="/wallet"
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-3 py-2 text-xs font-semibold text-amber-100"
            >
              <Gem className="h-3.5 w-3.5 text-amber-300" />
              Send Diamonds
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
