"use client";

import * as React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Eye, Heart, Play } from "lucide-react";
import { cn } from "@/lib/cn";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { roomHref } from "@/lib/roomTypes";
import { toast } from "sonner";

export type StreamCardModel = {
  id: string;
  hostId: string;
  streamId?: string;
  username: string;
  displayName: string;
  title?: string | null;
  description?: string | null;
  previewUrl?: string | null;
  mediaUrl?: string | null;
  region?: string | null;
  viewers: number;
  isLive: boolean;
  category?: string | null;
};

export function StreamCard({ model }: { model: StreamCardModel }) {
  const [mounted, setMounted] = React.useState(false);
  const [isFollowing, setIsFollowing] = React.useState(false);
  const [followBusy, setFollowBusy] = React.useState(false);
  const supabase = React.useMemo(() => createSupabaseBrowserClient(), []);

  React.useEffect(() => setMounted(true), []);

  const handleFollow = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (followBusy) return;

    if (!supabase) {
      toast.error("Unable to initialize connection.");
      return;
    }

    const { data: authData } = await supabase.auth.getUser();
    if (!authData.user) {
      toast.error("Please log in to follow");
      return;
    }

    setFollowBusy(true);
    try {
      const { error } = await supabase
        .from("user_favorites")
        .insert({ user_id: authData.user.id, model_id: model.hostId });

      if (error) {
        if (error.code === "23505") {
          setIsFollowing(true);
          toast.info("Already following");
        } else {
          throw error;
        }
      } else {
        setIsFollowing(true);
        toast.success("Followed!");
      }
    } catch {
      toast.error("Failed to follow");
    } finally {
      setFollowBusy(false);
    }
  };

  return (
    <motion.div
      whileHover={{ y: -4 }}
      transition={{ type: "spring", stiffness: 300, damping: 24 }}
      className="group relative overflow-hidden rounded-2xl border border-white/[0.06] bg-neutral-900/40 transition-colors hover:border-red-600/50"
    >
      <Link
        href={roomHref(model.username)}
        aria-label={`Open ${model.displayName}'s live room`}
        className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-red-500/60"
      >
        <div className="relative aspect-[4/5] overflow-hidden bg-neutral-900">
          {model.previewUrl ? (
            <img
              src={model.previewUrl}
              alt=""
              className="absolute inset-0 h-full w-full object-cover opacity-90 transition-all duration-500 group-hover:scale-105 group-hover:opacity-100"
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center bg-neutral-900 text-3xl font-bold text-neutral-700">
              {(model.displayName || "?").charAt(0).toUpperCase()}
            </div>
          )}

          <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider shadow-lg backdrop-blur-sm transition-all",
                model.isLive
                  ? "bg-red-600/90 text-white shadow-red-600/20"
                  : "bg-neutral-800/80 text-neutral-300"
              )}
            >
              {model.isLive && (
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
              )}
              {model.isLive ? "Live" : "Offline"}
            </span>
            {model.category && (
              <span className="rounded-full bg-black/50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-neutral-200 backdrop-blur-sm">
                {model.category}
              </span>
            )}
          </div>

          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-neutral-950 shadow-xl">
              <Play className="ml-0.5 h-4 w-4 fill-current" />
            </span>
          </span>

          <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent p-3 pt-10">
            <div className="truncate text-sm font-bold text-white transition-colors group-hover:text-red-400">
              {model.displayName}
            </div>
            {model.title && (
              <div className="mt-0.5 truncate text-[11px] text-neutral-300">
                {model.title}
              </div>
            )}

            <div className="mt-2 flex items-center pr-24">
              <div className="inline-flex items-center gap-1 text-[11px] text-neutral-300">
                <Eye className="h-3.5 w-3.5 text-neutral-400" />
                <span className="tabular-nums" suppressHydrationWarning>
                  {mounted ? model.viewers.toLocaleString("en-US") : "—"}
                </span>
              </div>
            </div>
          </div>
        </div>
      </Link>

      <button
        type="button"
        onClick={handleFollow}
        disabled={followBusy}
        aria-pressed={isFollowing}
        className={cn(
          "absolute bottom-3 right-3 z-10 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold backdrop-blur-sm transition-all disabled:opacity-50",
          isFollowing
            ? "bg-rose-500/25 text-rose-200"
            : "bg-black/55 text-neutral-100 hover:bg-black/75"
        )}
      >
        <Heart className={cn("h-3 w-3", isFollowing && "fill-rose-400 text-rose-400")} />
        {isFollowing ? "Following" : "Follow"}
      </button>
    </motion.div>
  );
}
