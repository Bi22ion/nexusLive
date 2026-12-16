"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import Hls from "hls.js";
import { ArrowUp, ExternalLink, Gem, Heart, Loader2, Play, Radio, Volume2, VolumeX, X } from "lucide-react";
import type { StripcashModel } from "@/lib/modelFilters";
import { previewFor } from "@/lib/stripcashUtils";
import { useLiveFavorites } from "@/components/live/LiveFavorites";
import { LiveModelCard } from "@/components/market/LiveModelCard";
import {
  DIAMOND_TIP,
  PRIVATE_ROOM_DIAMONDS,
  saveActiveModel,
  walletPath,
  type ActiveModelRef,
} from "@/lib/activeModel";

interface StripcashModelPlayerProps {
  model: StripcashModel;
  affiliateUrl: string;
  onClose: () => void;
  models?: StripcashModel[];
  onSelectModel?: (model: StripcashModel) => void;
}

function sameModel(a: StripcashModel, b: StripcashModel): boolean {
  if (a.id != null && b.id != null && String(a.id) === String(b.id)) return true;
  const left = (a.username || a.displayName || a.name || "").toLowerCase();
  const right = (b.username || b.displayName || b.name || "").toLowerCase();
  return Boolean(left) && left === right;
}

function sharesTag(active: StripcashModel, candidate: StripcashModel): boolean {
  const activeTags = new Set((active.tags ?? []).map((tag) => tag.toLowerCase()));
  if (activeTags.size === 0) return false;
  return (candidate.tags ?? []).some((tag) => activeTags.has(tag.toLowerCase()));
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

export function StripcashModelPlayer({
  model,
  affiliateUrl,
  onClose,
  models = [],
  onSelectModel,
}: StripcashModelPlayerProps) {
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const hlsRef = React.useRef<Hls | null>(null);
  const activeRef = React.useRef(true);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const playerAnchorRef = React.useRef<HTMLDivElement>(null);
  const playerShellRef = React.useRef<HTMLDivElement>(null);
  const dockedRef = React.useRef(false);
  const [state, setState] = React.useState<PlayerState>("connecting");
  const [muted, setMuted] = React.useState(true);
  const [volume, setVolume] = React.useState(1);
  const [docked, setDocked] = React.useState(false);
  const favorites = useLiveFavorites();
  const router = useRouter();
  const [notice, setNotice] = React.useState<string | null>(null);
  const [spending, setSpending] = React.useState(false);
  const [privateReady, setPrivateReady] = React.useState(false);

  const modelUsername = model.username || model.displayName || model.name || "Model";
  const preview = previewFor(model);
  const streamUrl = model.hlsUrl || (model.streamUrl && isDirectVideoUrl(model.streamUrl) ? model.streamUrl : "");
  const embedUrl = model.embedUrl && isEmbeddable(model.embedUrl) ? model.embedUrl : "";
  const tags = (model.tags ?? []).slice(0, 6);
  const favorited = favorites.has(modelUsername);

  const modelRef = React.useCallback((): ActiveModelRef => {
    const path = window.location.pathname || "/";
    const params = new URLSearchParams(window.location.search);
    params.set("model", modelUsername);
    const returnTo = path.startsWith("/model/") ? path : `${path}?${params.toString()}`;
    return {
      username: modelUsername,
      label: modelUsername,
      returnTo,
      roomUrl: affiliateUrl || undefined,
    };
  }, [affiliateUrl, modelUsername]);

  React.useEffect(() => {
    saveActiveModel(modelRef());
  }, [modelRef]);

  const spendDiamonds = async (amount: number, purpose: "tip" | "private") => {
    if (spending) return false;
    const ref = modelRef();
    saveActiveModel(ref);
    setSpending(true);
    setNotice(null);
    try {
      const response = await fetch("/api/wallet/spend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount, purpose, model: modelUsername }),
      });
      const payload = await response.json().catch(() => ({}));
      if (response.status === 401) {
        router.push(`/login?next=${encodeURIComponent(walletPath(ref))}`);
        return false;
      }
      if (response.status === 402 || payload.insufficient) {
        router.push(walletPath(ref));
        return false;
      }
      if (!response.ok) {
        setNotice(payload.error || "Diamonds could not be sent. You are still in this room.");
        return false;
      }
      window.dispatchEvent(new CustomEvent("nexuslive-wallet-updated"));
      setNotice(
        purpose === "private"
          ? `Private room unlocked for ${amount} Diamonds. Balance ${Number(payload.balance || 0).toLocaleString()}.`
          : `Sent ${amount} Diamonds to ${modelUsername}. Balance ${Number(payload.balance || 0).toLocaleString()}.`
      );
      return true;
    } catch {
      setNotice("Diamonds could not be sent. You are still in this room.");
      return false;
    } finally {
      setSpending(false);
    }
  };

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

  const relatedModels = React.useMemo(() => {
    const others = models.filter((candidate) => !sameModel(candidate, model));
    const matching = others.filter((candidate) => sharesTag(model, candidate));
    const rest = others.filter((candidate) => !sharesTag(model, candidate));
    return [...matching, ...rest];
  }, [model, models]);

  const syncPlayerFrame = React.useCallback(() => {
    const anchor = playerAnchorRef.current;
    const root = scrollRef.current;
    const shell = playerShellRef.current;
    if (!anchor || !root || !shell) return;

    const rect = anchor.getBoundingClientRect();
    const rootRect = root.getBoundingClientRect();
    const visibleHeight = Math.min(rect.bottom, rootRect.bottom) - Math.max(rect.top, rootRect.top);
    const ratio = rect.height > 0 ? Math.max(0, visibleHeight) / rect.height : 1;
    const nextDocked = ratio < 0.25;

    if (nextDocked !== dockedRef.current) {
      dockedRef.current = nextDocked;
      setDocked(nextDocked);
    }

    if (nextDocked) return;

    const clipTop = Math.max(0, rootRect.top - rect.top);
    const clipBottom = Math.max(0, rect.bottom - rootRect.bottom);
    shell.style.top = `${rect.top}px`;
    shell.style.left = `${rect.left}px`;
    shell.style.width = `${rect.width}px`;
    shell.style.height = `${rect.height}px`;
    shell.style.clipPath = `inset(${clipTop}px 0px ${clipBottom}px 0px)`;
  }, []);

  React.useEffect(() => {
    const root = scrollRef.current;
    syncPlayerFrame();
    root?.addEventListener("scroll", syncPlayerFrame, { passive: true });
    window.addEventListener("resize", syncPlayerFrame);
    return () => {
      root?.removeEventListener("scroll", syncPlayerFrame);
      window.removeEventListener("resize", syncPlayerFrame);
    };
  }, [syncPlayerFrame, model]);

  React.useLayoutEffect(() => {
    const shell = playerShellRef.current;
    if (!shell) return;
    if (docked) {
      shell.style.top = "";
      shell.style.left = "";
      shell.style.width = "";
      shell.style.height = "";
      shell.style.clipPath = "";
      return;
    }
    syncPlayerFrame();
  }, [docked, syncPlayerFrame]);

  const applyAudio = React.useCallback((nextMuted: boolean, nextVolume: number) => {
    setMuted(nextMuted);
    setVolume(nextVolume);
    const video = videoRef.current;
    if (!video) return;
    video.muted = nextMuted;
    video.volume = nextVolume;
    if (!nextMuted) {
      video.play().catch(() => undefined);
    }
  }, []);

  const toggleMute = React.useCallback(() => {
    applyAudio(!muted, muted ? volume || 1 : volume);
  }, [applyAudio, muted, volume]);

  const scrollToPlayer = React.useCallback(() => {
    scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  React.useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = muted;
    video.volume = volume;
  }, [muted, volume, state, streamUrl]);

  React.useEffect(() => {
    dockedRef.current = false;
    setDocked(false);
    scrollRef.current?.scrollTo({ top: 0 });
    const frame = requestAnimationFrame(() => syncPlayerFrame());
    return () => cancelAnimationFrame(frame);
  }, [model.id, model.username, streamUrl, embedUrl, syncPlayerFrame]);

  const playerShellClass = docked
    ? "fixed bottom-4 left-4 z-50 aspect-video w-72 overflow-hidden rounded-lg bg-black shadow-2xl"
    : "fixed z-[85] overflow-hidden bg-[#070409]";

  return (
    <div className="fixed inset-0 z-[80]">
      <div className="absolute inset-0 bg-[#070409]/88 backdrop-blur-xl" />
      <div className="relative flex h-full items-center justify-center p-3 sm:p-6">
      <div className="relative flex h-[92vh] max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-rose-500/30 bg-[#100814] shadow-[0_30px_120px_rgba(136,19,55,0.35)]">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-rose-500/20 px-4 py-3 sm:px-5">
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

        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
        <div ref={playerAnchorRef} className="relative aspect-video w-full shrink-0 bg-[#070409]">
          {docked && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#070409] text-rose-100/70">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em]">Playing in the mini player</p>
              <button
                type="button"
                onClick={scrollToPlayer}
                className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-600/20 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-white"
              >
                <ArrowUp className="h-3.5 w-3.5" />
                Back to Top
              </button>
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
            <button
              type="button"
              disabled={spending}
              onClick={() => {
                void spendDiamonds(DIAMOND_TIP, "tip");
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-3 py-2 text-xs font-semibold text-amber-100 disabled:opacity-60"
            >
              <Gem className="h-3.5 w-3.5 text-amber-300" />
              {spending ? "Checking Diamonds…" : "Send Diamonds"}
            </button>
          </div>
        </div>
        {notice ? <p className="px-4 pb-3 text-xs text-amber-100 sm:px-5">{notice}</p> : null}

        {onSelectModel && relatedModels.length > 0 && (
          <section className="border-t border-rose-500/20 px-4 py-5 sm:px-5">
            <h4 className="text-sm font-bold uppercase tracking-tight text-white">Related Live Models</h4>
            <p className="mt-1 text-xs text-rose-100/50">
              Models that share a tag with {modelUsername} are listed first.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3 pb-6 sm:grid-cols-3 lg:grid-cols-4">
              {relatedModels.map((related, index) => (
                <LiveModelCard
                  key={`${related.id ?? related.username ?? related.displayName ?? "model"}-${index}`}
                  model={related}
                  onWatch={(next) => {
                    onSelectModel(next);
                    scrollToPlayer();
                  }}
                />
              ))}
            </div>
          </section>
        )}
        </div>
      </div>
      </div>
      <div
        ref={playerShellRef}
        className={playerShellClass}
        onWheel={(event) => {
          if (docked) return;
          scrollRef.current?.scrollBy({ top: event.deltaY });
        }}
      >
        {showVideo && (
          <video
            ref={videoRef}
            className="h-full w-full object-cover"
            autoPlay
            playsInline
            muted={muted}
            poster={preview}
            onClick={() => {
              if (videoRef.current?.muted) applyAudio(false, volume || 1);
            }}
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
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#070409]/70 text-rose-100">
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
              {privateReady && affiliateUrl ? (
                <a
                  href={affiliateUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-5 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-rose-600 via-pink-600 to-fuchsia-800 px-6 py-3 text-xs font-bold uppercase tracking-[0.16em] text-white shadow-[0_0_32px_rgba(225,29,72,0.45)] transition hover:scale-[1.03]"
                >
                  Open external live/private room
                  <ExternalLink className="h-4 w-4" />
                </a>
              ) : (
                <button
                  type="button"
                  disabled={spending}
                  onClick={() => {
                    void spendDiamonds(PRIVATE_ROOM_DIAMONDS, "private").then((ok) => {
                      if (ok) setPrivateReady(true);
                    });
                  }}
                  className="mt-5 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-rose-600 via-pink-600 to-fuchsia-800 px-6 py-3 text-xs font-bold uppercase tracking-[0.16em] text-white shadow-[0_0_32px_rgba(225,29,72,0.45)] transition hover:scale-[1.03] disabled:opacity-60"
                >
                  {spending ? "Checking Diamonds…" : "Enter private room"}
                </button>
              )}
            </div>
          </div>
        )}

        {(showVideo || Boolean(embedUrl)) && (
          <div className="absolute right-2 top-2 z-40 flex items-center gap-2">
            {!docked && !muted && showVideo && (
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
                className="h-1 w-20 cursor-pointer accent-rose-500"
              />
            )}
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                if (!videoRef.current) return;
                toggleMute();
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-black/75 px-3 text-[11px] font-bold uppercase tracking-wider text-white shadow-lg backdrop-blur-sm transition hover:bg-black"
              aria-label={muted ? "Unmute" : "Mute"}
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              <span className={docked ? "sr-only" : undefined}>{muted ? "Unmute" : "Volume"}</span>
            </button>
          </div>
        )}

        {docked && (
          <div className="absolute inset-x-2 bottom-2 z-40 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={scrollToPlayer}
              className="inline-flex items-center gap-1 rounded-full bg-black/75 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-white shadow-lg backdrop-blur-sm"
            >
              <ArrowUp className="h-3.5 w-3.5" />
              Back to Top
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close mini player"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-black/75 text-white shadow-lg backdrop-blur-sm"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
