import { redirect } from "next/navigation";
import { decodeRoomUsername, roomHref } from "@/lib/roomTypes";

export default async function ModelPage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  redirect(roomHref(decodeRoomUsername(username)));
}
