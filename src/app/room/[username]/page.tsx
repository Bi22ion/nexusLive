import Link from "next/link";
import { ArrowLeft, Radio, WifiOff } from "lucide-react";
import { RelatedRooms } from "@/components/live/RelatedRooms";
import { RoomExperience } from "@/components/live/RoomExperience";
import { getRoomPageData } from "@/lib/liveRooms";
import { getRoomMonetization } from "@/lib/creatorEconomyServer";
import { decodeRoomUsername } from "@/lib/roomTypes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function RoomPage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username: rawUsername } = await params;
  const username = decodeRoomUsername(rawUsername);
  const { room, related, feedUnavailable } = await getRoomPageData(username);

  if (!room) {
    return (
      <div className="mx-auto max-w-5xl space-y-8 pb-6">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-semibold text-neutral-400 transition-colors hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to live rooms
        </Link>

        <section className="rounded-2xl border border-white/10 bg-neutral-900/40 px-6 py-14 text-center shadow-2xl shadow-black/30">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-neutral-400">
            {feedUnavailable ? (
              <WifiOff className="h-6 w-6" />
            ) : (
              <Radio className="h-6 w-6" />
            )}
          </div>
          <h1 className="mt-4 text-xl font-bold tracking-tight text-white">
            {feedUnavailable ? "Room feed is temporarily unavailable" : "This room isn't live right now"}
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-neutral-400">
            {feedUnavailable
              ? "We couldn't reach the live room directory. Try again shortly or browse the rooms that are still online."
              : `@${username} isn't broadcasting at the moment. Pick another live room below to keep watching.`}
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex items-center justify-center rounded-xl bg-red-600 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-red-500"
          >
            Browse live rooms
          </Link>
        </section>

        <RelatedRooms rooms={related} />
      </div>
    );
  }

  const monetization = await getRoomMonetization(room);
  return <RoomExperience room={room} related={related} monetization={monetization} />;
}
