"use client";

import * as React from "react";
import { Info, PlayCircle } from "lucide-react";
import { ReplaysPanel } from "@/components/creator/ReplaysPanel";
import { cn } from "@/lib/cn";
import type { RoomDetail } from "@/lib/roomTypes";
import type { RoomMonetization } from "@/lib/creatorEconomyTypes";

type RoomTab = "about" | "replays";

const TABS: Array<{
  id: RoomTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "about", label: "About", icon: Info },
  { id: "replays", label: "Videos / Replays", icon: PlayCircle },
];

interface RoomTabsProps {
  room: RoomDetail;
  monetization: RoomMonetization;
  about: React.ReactNode;
}

export function RoomTabs({ room, monetization, about }: RoomTabsProps) {
  const [tab, setTab] = React.useState<RoomTab>("about");
  const tabRefs = React.useRef<Array<HTMLButtonElement | null>>([]);

  React.useEffect(() => {
    setTab("about");
  }, [room.href]);

  const focusTab = (index: number) => {
    const next = TABS[index];
    if (!next) return;
    setTab(next.id);
    tabRefs.current[index]?.focus();
  };

  const replayCount = monetization.replays.length;
  const loginUrl = `/login?next=${encodeURIComponent(room.href)}`;

  return (
    <section
      aria-label="Creator content"
      className="rounded-2xl border border-white/10 bg-neutral-900/30"
    >
      <div
        role="tablist"
        aria-label="Creator content sections"
        className="flex border-b border-white/[0.08]"
      >
        {TABS.map((item, index) => {
          const active = tab === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              type="button"
              role="tab"
              id={`room-content-tab-${item.id}`}
              aria-selected={active}
              aria-controls={`room-content-panel-${item.id}`}
              tabIndex={active ? 0 : -1}
              onClick={() => setTab(item.id)}
              onKeyDown={(event) => {
                if (
                  !["ArrowLeft", "ArrowRight", "Home", "End"].includes(
                    event.key
                  )
                ) {
                  return;
                }
                event.preventDefault();
                const nextIndex =
                  event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? TABS.length - 1
                      : (index +
                          (event.key === "ArrowRight" ? 1 : -1) +
                          TABS.length) %
                        TABS.length;
                focusTab(nextIndex);
              }}
              className={cn(
                "relative flex flex-1 items-center justify-center gap-1.5 px-3 py-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-red-500/60",
                active ? "text-white" : "text-neutral-500 hover:text-neutral-300"
              )}
            >
              <Icon
                className={cn(
                  "h-3.5 w-3.5",
                  active ? "text-red-400" : "text-neutral-600"
                )}
              />
              {item.label}
              {item.id === "replays" && replayCount > 0 ? (
                <span className="rounded-full bg-white/[0.07] px-1.5 py-0.5 text-[9px] font-bold leading-none tabular-nums text-neutral-300">
                  {replayCount}
                </span>
              ) : null}
              <span
                className={cn(
                  "absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-red-500 transition-opacity",
                  active ? "opacity-100" : "opacity-0"
                )}
              />
            </button>
          );
        })}
      </div>

      <div
        id={`room-content-panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`room-content-tab-${tab}`}
        className="p-4"
      >
        {tab === "about" ? (
          about
        ) : (
          <ReplaysPanel
            creatorName={room.username}
            initialReplays={monetization.replays}
            viewer={{
              authed: monetization.viewer.authed,
              isOwner: monetization.viewer.isOwner,
              diamondBalance: monetization.viewer.diamondBalance,
            }}
            loginUrl={loginUrl}
          />
        )}
      </div>
    </section>
  );
}
