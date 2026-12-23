"use client";

import * as React from "react";
import {
  Check,
  Clock,
  Gem,
  Loader2,
  Lock,
  Play,
  PlayCircle,
  Plus,
  Unlock,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ReplayPlayerModal } from "@/components/creator/ReplayPlayerModal";
import { ReplayUnlockModal } from "@/components/creator/ReplayUnlockModal";
import { cn } from "@/lib/cn";
import {
  REPLAY_PRICE_MAX,
  REPLAY_PRICE_MIN,
  formatDuration,
  type ReplayView,
} from "@/lib/creatorEconomyTypes";

const inputClass =
  "w-full rounded-xl border border-white/10 bg-neutral-950/70 px-3 py-2 text-xs text-white placeholder:text-neutral-600 focus:border-red-500/60 focus:outline-none focus:ring-2 focus:ring-red-500/30";
const labelClass =
  "block text-[10px] font-bold uppercase tracking-[0.18em] text-neutral-500";
const primaryButton =
  "inline-flex items-center justify-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-[11px] font-bold uppercase tracking-wider text-white transition-colors hover:bg-red-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60 disabled:cursor-not-allowed disabled:opacity-60";
const secondaryButton =
  "inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-[11px] font-semibold text-neutral-200 transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60 disabled:cursor-not-allowed disabled:opacity-60";

interface ReplaysPanelProps {
  creatorName: string;
  initialReplays: ReplayView[];
  viewer: {
    authed: boolean;
    isOwner: boolean;
    diamondBalance: number;
  };
  loginUrl?: string;
  compact?: boolean;
}

export function ReplaysPanel({
  creatorName,
  initialReplays,
  viewer,
  loginUrl,
  compact = false,
}: ReplaysPanelProps) {
  const [replays, setReplays] = React.useState(initialReplays);
  const [balance, setBalance] = React.useState(viewer.diamondBalance);
  const [showAdd, setShowAdd] = React.useState(false);
  const [unlockTarget, setUnlockTarget] = React.useState<ReplayView | null>(null);
  const [playerTarget, setPlayerTarget] = React.useState<ReplayView | null>(null);

  React.useEffect(() => {
    setReplays(initialReplays);
  }, [initialReplays]);

  React.useEffect(() => {
    setBalance(viewer.diamondBalance);
  }, [viewer.diamondBalance]);

  const handleUnlocked = (updated: ReplayView, remaining?: number | null) => {
    setReplays((current) =>
      current.map((item) => (item.id === updated.id ? updated : item))
    );
    if (typeof remaining === "number") {
      setBalance(remaining);
      window.dispatchEvent(
        new CustomEvent("nexus:diamonds-changed", {
          detail: { balance: remaining },
        })
      );
    }
    setUnlockTarget(null);
    if (updated.mediaUrl) setPlayerTarget(updated);
  };

  const handleUpdated = (updated: ReplayView) => {
    setReplays((current) =>
      current.map((item) => (item.id === updated.id ? updated : item))
    );
  };

  const handleCreated = (created: ReplayView) => {
    setReplays((current) => [created, ...current]);
    setShowAdd(false);
  };

  const isOwner = viewer.isOwner;

  return (
    <div className="space-y-3.5">
      {isOwner ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs leading-relaxed text-neutral-400">
            Publish replays for @{creatorName} and choose free or diamond-locked access.
          </p>
          <button
            type="button"
            onClick={() => setShowAdd((value) => !value)}
            aria-expanded={showAdd}
            className={showAdd ? secondaryButton : primaryButton}
          >
            {showAdd ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {showAdd ? "Close" : "Add replay"}
          </button>
        </div>
      ) : null}

      {isOwner && showAdd ? (
        <AddReplayForm
          compact={compact}
          onCancel={() => setShowAdd(false)}
          onCreated={handleCreated}
        />
      ) : null}

      {replays.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-4 py-8 text-center">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.03] text-neutral-500">
            <PlayCircle className="h-5 w-5" />
          </div>
          <p className="mt-3 text-sm font-semibold text-white">
            {isOwner ? "No replays yet" : "No replays published yet"}
          </p>
          <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-neutral-500">
            {isOwner
              ? "Add a replay link, then decide whether viewers can watch for free or unlock it with diamonds."
              : `Check back after @${creatorName} publishes a replay from a past session.`}
          </p>
          {isOwner && !showAdd ? (
            <button
              type="button"
              onClick={() => setShowAdd(true)}
              className={cn(primaryButton, "mt-4")}
            >
              <Plus className="h-3.5 w-3.5" />
              Add your first replay
            </button>
          ) : null}
        </div>
      ) : (
        <div className={compact ? "space-y-3" : "grid gap-3 sm:grid-cols-2"}>
          {replays.map((replay) => (
            <ReplayCard
              key={replay.id}
              replay={replay}
              ownerMode={isOwner}
              authed={viewer.authed}
              onPlay={setPlayerTarget}
              onUnlock={setUnlockTarget}
              onUpdated={handleUpdated}
            />
          ))}
        </div>
      )}

      <ReplayUnlockModal
        open={Boolean(unlockTarget)}
        replay={unlockTarget}
        balance={balance}
        authed={viewer.authed}
        loginUrl={loginUrl}
        onClose={() => setUnlockTarget(null)}
        onUnlocked={handleUnlocked}
      />

      <ReplayPlayerModal
        replay={playerTarget}
        onClose={() => setPlayerTarget(null)}
      />
    </div>
  );
}

function ReplayCard({
  replay,
  ownerMode,
  authed,
  onPlay,
  onUnlock,
  onUpdated,
}: {
  replay: ReplayView;
  ownerMode: boolean;
  authed: boolean;
  onPlay: (replay: ReplayView) => void;
  onUnlock: (replay: ReplayView) => void;
  onUpdated: (replay: ReplayView) => void;
}) {
  const [isLocked, setIsLocked] = React.useState(replay.isLocked);
  const [priceInput, setPriceInput] = React.useState(
    replay.diamondPrice > 0 ? String(replay.diamondPrice) : "50"
  );
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setIsLocked(replay.isLocked);
    setPriceInput(replay.diamondPrice > 0 ? String(replay.diamondPrice) : "50");
    setError(null);
  }, [replay.id, replay.isLocked, replay.diamondPrice]);

  const duration = formatDuration(replay.durationSeconds);
  const canPlay = replay.unlocked || !replay.isLocked;
  const priceValue = Number(priceInput);
  const dirty =
    ownerMode &&
    (isLocked !== replay.isLocked ||
      (isLocked && priceValue !== replay.diamondPrice));

  const resetChanges = () => {
    setIsLocked(replay.isLocked);
    setPriceInput(replay.diamondPrice > 0 ? String(replay.diamondPrice) : "50");
    setError(null);
  };

  const saveChanges = async () => {
    if (saving) return;
    setError(null);

    if (isLocked) {
      if (
        !Number.isInteger(priceValue) ||
        priceValue < REPLAY_PRICE_MIN ||
        priceValue > REPLAY_PRICE_MAX
      ) {
        setError(`Enter a whole diamond price from ${REPLAY_PRICE_MIN} to ${REPLAY_PRICE_MAX.toLocaleString()}.`);
        return;
      }
    }

    setSaving(true);
    try {
      const response = await fetch("/api/creator/replays", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: replay.id,
          isLocked,
          diamondPrice: isLocked ? priceValue : 0,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(
          typeof payload?.error === "string"
            ? payload.error.replace(/_/g, " ")
            : "Could not update this replay."
        );
        return;
      }
      onUpdated(payload.replay as ReplayView);
      toast.success("Replay access updated");
    } catch {
      setError("Could not update this replay. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <article className="flex flex-col overflow-hidden rounded-xl border border-white/10 bg-neutral-950/50">
      <div className="relative aspect-video w-full overflow-hidden bg-neutral-950">
        {replay.thumbnailUrl ? (
          <img
            src={replay.thumbnailUrl}
            alt=""
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <PlayCircle className="h-9 w-9 text-neutral-700" />
          </div>
        )}

        <div className="absolute left-2 top-2">
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-2 py-1 text-[9px] font-bold uppercase tracking-wider",
              replay.isLocked
                ? "bg-black/75 text-red-200"
                : "bg-black/75 text-neutral-200"
            )}
          >
            {replay.isLocked ? (
              <Gem className="h-3 w-3" />
            ) : (
              <Unlock className="h-3 w-3" />
            )}
            {replay.isLocked
              ? replay.unlocked && !ownerMode
                ? "Unlocked"
                : `${Math.max(0, replay.diamondPrice).toLocaleString()} diamonds`
              : "Free"}
          </span>
        </div>

        {replay.isLocked && !replay.unlocked ? (
          <div className="absolute inset-0 flex items-center justify-center bg-black/35">
            <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/60 text-white">
              <Lock className="h-4 w-4" />
            </span>
          </div>
        ) : null}

        {duration ? (
          <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-neutral-200">
            <Clock className="h-2.5 w-2.5" />
            {duration}
          </span>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col gap-3 p-3">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-white">{replay.title}</h3>
          <p className="mt-0.5 text-[11px] text-neutral-500">
            {replay.isLocked
              ? `${Math.max(0, replay.diamondPrice).toLocaleString()} diamond unlock`
              : "Free to watch"}
          </p>
        </div>

        {canPlay && replay.mediaUrl ? (
          <button
            type="button"
            onClick={() => onPlay(replay)}
            className={cn(primaryButton, "w-full")}
          >
            <Play className="h-3.5 w-3.5" />
            Play replay
          </button>
        ) : authed ? (
          <button
            type="button"
            onClick={() => onUnlock(replay)}
            className={cn(primaryButton, "w-full")}
          >
            <Gem className="h-3.5 w-3.5" />
            Unlock · {Math.max(0, replay.diamondPrice).toLocaleString()} diamonds
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onUnlock(replay)}
            className={cn(secondaryButton, "w-full")}
          >
            <Lock className="h-3.5 w-3.5" />
            Sign in to unlock
          </button>
        )}

        {ownerMode ? (
          <div className="space-y-2.5 border-t border-white/[0.06] pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className={labelClass}>Viewer access</span>
              <div
                role="group"
                aria-label={`Viewer access for ${replay.title}`}
                className="inline-flex rounded-lg border border-white/10 bg-neutral-950 p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={!isLocked}
                  onClick={() => {
                    setIsLocked(false);
                    setError(null);
                  }}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60",
                    !isLocked
                      ? "bg-white/[0.08] text-white"
                      : "text-neutral-500 hover:text-neutral-300"
                  )}
                >
                  <Unlock className="h-3 w-3" />
                  Free
                </button>
                <button
                  type="button"
                  aria-pressed={isLocked}
                  onClick={() => {
                    setIsLocked(true);
                    setError(null);
                  }}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60",
                    isLocked
                      ? "bg-red-500/15 text-red-100"
                      : "text-neutral-500 hover:text-neutral-300"
                  )}
                >
                  <Lock className="h-3 w-3" />
                  Diamond-locked
                </button>
              </div>
            </div>

            {isLocked ? (
              <div>
                <label htmlFor={`replay-price-${replay.id}`} className={labelClass}>
                  Diamond price
                </label>
                <div className="relative mt-1">
                  <Gem className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-500" />
                  <input
                    id={`replay-price-${replay.id}`}
                    type="number"
                    min={REPLAY_PRICE_MIN}
                    max={REPLAY_PRICE_MAX}
                    step={1}
                    value={priceInput}
                    onChange={(event) => setPriceInput(event.target.value)}
                    className={cn(inputClass, "pl-8 tabular-nums")}
                  />
                </div>
              </div>
            ) : null}

            {dirty ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void saveChanges()}
                  disabled={saving}
                  className={primaryButton}
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  {saving ? "Saving…" : "Save changes"}
                </button>
                <button
                  type="button"
                  onClick={resetChanges}
                  disabled={saving}
                  className={secondaryButton}
                >
                  Reset
                </button>
              </div>
            ) : null}

            {error ? (
              <p role="alert" className="text-xs text-red-400">
                {error}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}

function AddReplayForm({
  compact,
  onCancel,
  onCreated,
}: {
  compact: boolean;
  onCancel: () => void;
  onCreated: (replay: ReplayView) => void;
}) {
  const [title, setTitle] = React.useState("");
  const [mediaUrl, setMediaUrl] = React.useState("");
  const [thumbnailUrl, setThumbnailUrl] = React.useState("");
  const [durationSeconds, setDurationSeconds] = React.useState("");
  const [isLocked, setIsLocked] = React.useState(true);
  const [priceInput, setPriceInput] = React.useState("50");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);

    if (!title.trim()) {
      setError("Add a title for this replay.");
      return;
    }

    let parsedMedia: URL;
    try {
      parsedMedia = new URL(mediaUrl.trim());
      if (parsedMedia.protocol !== "http:" && parsedMedia.protocol !== "https:") {
        throw new Error("invalid protocol");
      }
    } catch {
      setError("Enter a valid http(s) video link.");
      return;
    }

    let parsedThumbnail: string | null = null;
    if (thumbnailUrl.trim()) {
      try {
        const parsed = new URL(thumbnailUrl.trim());
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          throw new Error("invalid protocol");
        }
        parsedThumbnail = parsed.toString();
      } catch {
        setError("Enter a valid http(s) thumbnail link or leave it blank.");
        return;
      }
    }

    let parsedDuration: number | null = null;
    if (durationSeconds.trim()) {
      const numeric = Number(durationSeconds);
      if (!Number.isInteger(numeric) || numeric < 0 || numeric > 86400) {
        setError("Duration must be a whole number of seconds.");
        return;
      }
      parsedDuration = numeric;
    }

    const priceValue = Number(priceInput);
    if (
      isLocked &&
      (!Number.isInteger(priceValue) ||
        priceValue < REPLAY_PRICE_MIN ||
        priceValue > REPLAY_PRICE_MAX)
    ) {
      setError(`Enter a whole diamond price from ${REPLAY_PRICE_MIN} to ${REPLAY_PRICE_MAX.toLocaleString()}.`);
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/creator/replays", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          mediaUrl: parsedMedia.toString(),
          thumbnailUrl: parsedThumbnail,
          durationSeconds: parsedDuration,
          isLocked,
          diamondPrice: isLocked ? priceValue : 0,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(
          typeof payload?.error === "string"
            ? payload.error.replace(/_/g, " ")
            : "Could not publish this replay."
        );
        return;
      }
      toast.success("Replay published");
      onCreated(payload.replay as ReplayView);
    } catch {
      setError("Could not publish this replay. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="space-y-3 rounded-xl border border-white/10 bg-neutral-950/50 p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-white">Add a replay</h3>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close add replay form"
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 text-neutral-400 transition-colors hover:bg-white/[0.06] hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className={compact ? "space-y-3" : "grid gap-3 sm:grid-cols-2"}>
        <div>
          <label htmlFor="new-replay-title" className={labelClass}>
            Title
          </label>
          <input
            id="new-replay-title"
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={140}
            placeholder="Late night VIP session"
            className={cn(inputClass, "mt-1")}
          />
        </div>

        <div>
          <label htmlFor="new-replay-duration" className={labelClass}>
            Duration (seconds, optional)
          </label>
          <input
            id="new-replay-duration"
            type="number"
            min={0}
            max={86400}
            value={durationSeconds}
            onChange={(event) => setDurationSeconds(event.target.value)}
            placeholder="1240"
            className={cn(inputClass, "mt-1 tabular-nums")}
          />
        </div>
      </div>

      <div>
        <label htmlFor="new-replay-media" className={labelClass}>
          Video link
        </label>
        <input
          id="new-replay-media"
          type="url"
          value={mediaUrl}
          onChange={(event) => setMediaUrl(event.target.value)}
          placeholder="https://cdn.example.com/replay.mp4"
          className={cn(inputClass, "mt-1")}
        />
      </div>

      <div>
        <label htmlFor="new-replay-thumbnail" className={labelClass}>
          Thumbnail link (optional)
        </label>
        <input
          id="new-replay-thumbnail"
          type="url"
          value={thumbnailUrl}
          onChange={(event) => setThumbnailUrl(event.target.value)}
          placeholder="https://cdn.example.com/thumb.jpg"
          className={cn(inputClass, "mt-1")}
        />
      </div>

      <div className="space-y-2.5 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={labelClass}>Viewer access</span>
          <div
            role="group"
            aria-label="New replay access"
            className="inline-flex rounded-lg border border-white/10 bg-neutral-950 p-0.5"
          >
            <button
              type="button"
              aria-pressed={!isLocked}
              onClick={() => setIsLocked(false)}
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60",
                !isLocked
                  ? "bg-white/[0.08] text-white"
                  : "text-neutral-500 hover:text-neutral-300"
              )}
            >
              <Unlock className="h-3 w-3" />
              Free
            </button>
            <button
              type="button"
              aria-pressed={isLocked}
              onClick={() => setIsLocked(true)}
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60",
                isLocked
                  ? "bg-red-500/15 text-red-100"
                  : "text-neutral-500 hover:text-neutral-300"
              )}
            >
              <Lock className="h-3 w-3" />
              Diamond-locked
            </button>
          </div>
        </div>

        {isLocked ? (
          <div>
            <label htmlFor="new-replay-price" className={labelClass}>
              Diamond price
            </label>
            <div className="relative mt-1">
              <Gem className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-500" />
              <input
                id="new-replay-price"
                type="number"
                min={REPLAY_PRICE_MIN}
                max={REPLAY_PRICE_MAX}
                step={1}
                value={priceInput}
                onChange={(event) => setPriceInput(event.target.value)}
                className={cn(inputClass, "pl-8 tabular-nums")}
              />
            </div>
          </div>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="text-xs text-red-400">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={submitting} className={primaryButton}>
          {submitting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Plus className="h-3.5 w-3.5" />
          )}
          {submitting ? "Publishing…" : "Publish replay"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={submitting}
          className={secondaryButton}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
