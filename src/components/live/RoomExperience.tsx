"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, MapPin } from "lucide-react";
import { toast } from "sonner";
import { RelatedRooms } from "@/components/live/RelatedRooms";
import { RoomSidePanel } from "@/components/live/RoomSidePanel";
import { RoomStage } from "@/components/live/RoomStage";
import { RoomTabs } from "@/components/live/RoomTabs";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { RoomAuthState, RoomDetail } from "@/lib/roomTypes";
import type { RoomMonetization } from "@/lib/creatorEconomyTypes";

interface RoomExperienceProps {
  room: RoomDetail;
  related: RoomDetail[];
  monetization: RoomMonetization;
}

function friendlyRoomError(message: string): string {
  if (message.includes("insufficient_tokens")) {
    return "Not enough tokens to unlock this private room.";
  }
  if (message.includes("auth_required")) {
    return "Sign in to unlock this private room.";
  }
  if (message.includes("stream_not_live")) {
    return "This room is no longer live.";
  }
  return message.replace(/_/g, " ");
}

export function RoomExperience({
  room,
  related,
  monetization,
}: RoomExperienceProps) {
  const supabase = React.useMemo(() => createSupabaseBrowserClient(), []);
  const [authState, setAuthState] = React.useState<RoomAuthState>("loading");
  const [userId, setUserId] = React.useState<string | null>(null);
  const [privateUnlocked, setPrivateUnlocked] = React.useState(false);
  const [unlocking, setUnlocking] = React.useState(false);
  const [unlockError, setUnlockError] = React.useState<string | null>(null);
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  React.useEffect(() => {
    if (!supabase) {
      setAuthState("guest");
      setUserId(null);
      return;
    }

    let active = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (!active) return;
      setUserId(data.user?.id ?? null);
      setAuthState(data.user ? "authed" : "guest");
    });

    const { data: subscription } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setUserId(session?.user?.id ?? null);
        setAuthState(session?.user ? "authed" : "guest");
      }
    );

    return () => {
      active = false;
      subscription?.subscription?.unsubscribe();
    };
  }, [supabase]);

  React.useEffect(() => {
    setPrivateUnlocked(false);
    setUnlocking(false);
    setUnlockError(null);
  }, [room.href]);

  React.useEffect(() => {
    if (
      room.kind !== "community" ||
      !room.isPrivate ||
      !room.streamId ||
      authState !== "authed" ||
      !supabase ||
      !userId
    ) {
      return;
    }

    let active = true;
    void (async () => {
      const { data } = await supabase
        .from("stream_private_access")
        .select("stream_id")
        .eq("user_id", userId)
        .eq("stream_id", room.streamId)
        .maybeSingle();
      if (active) setPrivateUnlocked(Boolean(data));
    })();

    return () => {
      active = false;
    };
  }, [
    authState,
    room.href,
    room.isPrivate,
    room.kind,
    room.streamId,
    supabase,
    userId,
  ]);

  const isLocked =
    room.kind === "community" &&
    room.isPrivate &&
    !privateUnlocked &&
    room.isLive;

  const unlockPrivateRoom = async () => {
    if (!room.streamId || unlocking) return;
    if (authState !== "authed") {
      toast.error("Sign in to unlock this private room.");
      return;
    }

    setUnlockError(null);
    setUnlocking(true);
    try {
      const response = await fetch("/api/live/private/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ streamId: room.streamId }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof payload?.error === "string"
            ? payload.error
            : "Failed to unlock private room"
        );
      }

      setPrivateUnlocked(true);
      window.dispatchEvent(new Event("nexus:wallet-changed"));
      toast.success("Private room unlocked", {
        description: `Access is active for @${room.username}.`,
      });
    } catch (error) {
      const message = friendlyRoomError(
        error instanceof Error ? error.message : "Failed to unlock private room"
      );
      setUnlockError(message);
      toast.error(message);
    } finally {
      setUnlocking(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1500px] space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-semibold text-neutral-400 transition-colors hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to live rooms
        </Link>
        <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-neutral-600">
          {room.kind === "community"
            ? "NexusLive community room"
            : "Live partner room"}
        </span>
      </div>

      <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_340px] lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_390px]">
        <section aria-label="Live stage" className="min-w-0 space-y-4">
          <RoomStage
            key={room.href}
            room={room}
            locked={isLocked}
            authState={authState}
            unlocking={unlocking}
            unlockError={unlockError}
            onUnlock={() => void unlockPrivateRoom()}
            mounted={mounted}
          />
          <RoomTabs
            room={room}
            monetization={monetization}
            about={<RoomMeta room={room} />}
          />
        </section>

        <RoomSidePanel
          room={room}
          locked={isLocked}
          privateUnlocked={privateUnlocked}
          authState={authState}
          unlocking={unlocking}
          unlockError={unlockError}
          onUnlock={() => void unlockPrivateRoom()}
          viewer={monetization.viewer}
        />
      </div>

      <RelatedRooms currentRoom={room} rooms={related} />
    </div>
  );
}

function RoomMeta({ room }: { room: RoomDetail }) {
  const initial = (room.displayName || room.username || "?").charAt(0).toUpperCase();
  const image = room.avatarUrl || room.previewUrl;

  return (
    <div aria-label="Creator details">
      <div className="flex items-start gap-3">
        <div className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-neutral-900 text-base font-bold text-neutral-500">
          {image ? (
            <img src={image} alt="" className="h-full w-full object-cover" />
          ) : (
            initial
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h1 className="truncate text-lg font-bold tracking-tight text-white">
              {room.displayName}
            </h1>
            <span className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-neutral-500">
              {room.kind === "community" ? "Community" : "Partner room"}
            </span>
          </div>

          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500">
            <span>@{room.username}</span>
            {room.country ? (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3 w-3" />
                {room.country.toUpperCase()}
              </span>
            ) : null}
          </p>

          {room.title && room.title !== room.displayName ? (
            <p className="mt-2 text-sm leading-relaxed text-neutral-300">
              {room.title}
            </p>
          ) : null}

          {room.description ? (
            <p className="mt-1.5 text-xs leading-relaxed text-neutral-400">
              {room.description}
            </p>
          ) : null}

          {room.tags.length > 0 ? (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {room.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-md bg-white/[0.04] px-2 py-1 text-[10px] font-medium text-neutral-400"
                >
                  {tag}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
