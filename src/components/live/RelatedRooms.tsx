"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronRight, Eye, Play } from "lucide-react";
import { useRoomSession } from "@/components/live/RoomSessionProvider";
import { cn } from "@/lib/cn";
import type { RoomDetail } from "@/lib/roomTypes";

interface RelatedRoomsProps {
  rooms: RoomDetail[];
  currentRoom?: RoomDetail;
}

export function RelatedRooms({ rooms, currentRoom }: RelatedRoomsProps) {
  const { pipEnabled, rememberRoom, clearMiniPlayer } = useRoomSession();
  const visibleRooms = rooms
    .filter((room) => room && room.username)
    .slice(0, 8);

  if (visibleRooms.length === 0) return null;

  return (
    <section
      aria-labelledby="related-rooms-heading"
      className="space-y-4 border-t border-white/[0.06] pt-7"
    >
      <div className="flex items-end justify-between gap-4">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-[0.24em] text-red-400">
            Keep watching
          </div>
          <h2
            id="related-rooms-heading"
            className="mt-1 text-xl font-bold tracking-tight text-white"
          >
            Related rooms
          </h2>
        </div>
        <Link
          href="/"
          className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-neutral-400 transition-colors hover:text-white"
        >
          Browse all
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
        {visibleRooms.map((room) => {
          const active = currentRoom?.href === room.href;

          return (
            <Link
              key={`${room.kind}-${room.username}`}
              href={room.href}
              aria-current={active ? "page" : undefined}
              onClick={(event) => {
                if (active || !currentRoom) return;
                if (
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.altKey ||
                  event.button !== 0
                ) {
                  return;
                }
                if (pipEnabled) rememberRoom(currentRoom);
                else clearMiniPlayer();
              }}
              className={cn(
                "group block overflow-hidden rounded-2xl border bg-neutral-900/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60",
                active
                  ? "border-red-500/40"
                  : "border-white/[0.06] hover:border-white/15 hover:bg-neutral-900/65"
              )}
            >
              <div className="relative aspect-video overflow-hidden bg-neutral-900">
                {room.previewUrl ? (
                  <img
                    src={room.previewUrl}
                    alt={`${room.displayName} live room preview`}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-neutral-900 text-2xl font-bold text-neutral-700">
                    {(room.displayName || "?").charAt(0).toUpperCase()}
                  </div>
                )}

                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent" />

                <span
                  className={cn(
                    "absolute left-2 top-2 inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-bold uppercase tracking-wider shadow-lg",
                    room.isLive
                      ? "bg-red-600/95 text-white"
                      : "bg-neutral-800/90 text-neutral-300"
                  )}
                >
                  {room.isLive ? (
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                  ) : null}
                  {room.isLive ? "Live" : "Offline"}
                </span>

                <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-black/65 px-2 py-1 text-[10px] font-semibold text-neutral-200 backdrop-blur-sm">
                  <Eye className="h-3 w-3 text-neutral-400" />
                  <span className="tabular-nums">
                    {room.viewers.toLocaleString("en-US")}
                  </span>
                </span>

                <span
                  aria-hidden="true"
                  className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-neutral-950 shadow-xl">
                    <Play className="ml-0.5 h-4 w-4 fill-current" />
                  </span>
                </span>
              </div>

              <div className="p-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="truncate text-sm font-semibold text-white">
                    {room.displayName}
                  </h3>
                  {room.isHd ? (
                    <span className="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-neutral-400">
                      HD
                    </span>
                  ) : null}
                </div>
                <p className="mt-0.5 truncate text-xs text-neutral-500">
                  @{room.username}
                  {room.category ? ` · ${room.category}` : ""}
                </p>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
