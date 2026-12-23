export type RoomKind = "community" | "external";
export type RoomAuthState = "loading" | "guest" | "authed";

export interface RoomDetail {
  kind: RoomKind;
  username: string;
  displayName: string;
  href: string;
  avatarUrl: string | null;
  previewUrl: string | null;
  title: string | null;
  description: string | null;
  category: string | null;
  tags: string[];
  viewers: number;
  isLive: boolean;
  isHd: boolean;
  resolution: string | null;
  country: string | null;
  streamId: string | null;
  hostId: string | null;
  mediaUrl: string | null;
  streamUrl: string | null;
  isPrivate: boolean;
  privateEntryTokens: number;
  officialUrl: string | null;
}

export function roomHref(username: string): string {
  return `/room/${encodeURIComponent(username)}`;
}

export function decodeRoomUsername(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function stableRoomViewers(seed: string): number {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) >>> 0;
  }
  return 120 + (hash % 500);
}

export function canPinRoom(room: RoomDetail): boolean {
  if (!room.isLive) return false;
  if (room.kind === "external") return Boolean(room.streamUrl);
  return Boolean(room.streamId && room.hostId && !room.isPrivate);
}

export function isSameRoomPath(pathname: string, href: string): boolean {
  if (pathname === href) return true;
  try {
    return decodeURIComponent(pathname) === decodeURIComponent(href);
  } catch {
    return false;
  }
}
