import { unstable_cache } from "next/cache";
import { resolveCreatorAvatarUrl } from "@/lib/creatorAvatar";
import { getPublicEnvSafe } from "@/lib/env";
import { playableStreamUrl } from "@/lib/mediaUrl";
import type { StripcashModel } from "@/lib/modelFilters";
import {
  roomHref,
  stableRoomViewers,
  type RoomDetail,
} from "@/lib/roomTypes";
import { getFeedPool } from "@/lib/stripcashFeed";
import { fetchStripcashModels } from "@/lib/stripcashServer";
import { buildAffiliateUrl } from "@/lib/stripcashUtils";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type CommunityProfile = {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  country_code?: string | null;
};

type CommunityStream = {
  id: string;
  host: string;
  status?: string | null;
  category?: string | null;
  title?: string | null;
  description?: string | null;
  media_url?: string | null;
  cover_image?: string | null;
  is_private?: boolean | null;
  private_entry_tokens?: number | null;
  host_profile?: CommunityProfile | CommunityProfile[] | null;
};

export interface RoomPageData {
  room: RoomDetail | null;
  related: RoomDetail[];
  feedUnavailable: boolean;
}

const getOnlineDirectory = unstable_cache(
  () => fetchStripcashModels({ limit: 400, path: "models/online" }),
  ["nexuslive-online-directory-v2"],
  { revalidate: 30 }
);

const PROFILE_COLUMNS = "id, username, display_name, avatar_url, country_code";
const RELATED_STREAM_SELECT = `
  id,
  host,
  status,
  category,
  title,
  description,
  media_url,
  cover_image,
  is_private,
  private_entry_tokens,
  host_profile:profiles!program_schedule_host_fkey(id, username, display_name, avatar_url, country_code)
`;

function firstProfile(value: unknown): CommunityProfile | null {
  if (Array.isArray(value)) {
    const first = value[0];
    return first && typeof first === "object" ? (first as CommunityProfile) : null;
  }
  return value && typeof value === "object" ? (value as CommunityProfile) : null;
}

function toCommunityRoom(
  profile: CommunityProfile,
  stream: CommunityStream | null,
  fallbackUsername: string
): RoomDetail {
  const username = profile.username?.trim() || fallbackUsername;
  const isLive = Boolean(stream && (stream.status === null || stream.status === undefined || stream.status === "live"));
  const title = stream?.title?.trim() || null;
  const description = stream?.description?.trim() || null;
  const avatarUrl = resolveCreatorAvatarUrl(profile.avatar_url);

  return {
    kind: "community",
    username,
    displayName: profile.display_name?.trim() || username,
    href: roomHref(username),
    avatarUrl,
    previewUrl: stream?.cover_image || avatarUrl || null,
    title: title || (isLive ? "Live now" : null),
    description,
    category: stream?.category?.trim() || null,
    tags: [],
    viewers: isLive && stream ? stableRoomViewers(`${profile.id}-${stream.id}`) : 0,
    isLive,
    isHd: false,
    resolution: null,
    country: profile.country_code || null,
    streamId: stream?.id || null,
    hostId: profile.id,
    mediaUrl: stream?.media_url || null,
    streamUrl: null,
    isPrivate: Boolean(stream?.is_private),
    privateEntryTokens: stream?.private_entry_tokens ?? 100,
    officialUrl: null,
  };
}

function sameHandle(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

function externalCategory(model: StripcashModel): string | null {
  if (model.isVr) return "VR";
  const firstTag = Array.isArray(model.tags) ? model.tags.find((tag) => tag.trim()) : undefined;
  if (firstTag) return firstTag;
  const gender = (model.gender || "").toLowerCase();
  if (gender === "malefemale" || gender.includes("couple")) return "Couple";
  return null;
}

function toExternalRoom(model: StripcashModel): RoomDetail | null {
  const username = model.username?.trim();
  if (!username) return null;

  const streamUrl = playableStreamUrl(model.hlsUrl) || playableStreamUrl(model.streamUrl);
  const subject = model.subject?.trim();
  const title = subject && subject.toLowerCase() !== "public" ? subject : "Live now";
  const tags = Array.isArray(model.tags)
    ? model.tags.map((tag) => tag.trim()).filter(Boolean).slice(0, 3)
    : [];

  return {
    kind: "external",
    username,
    displayName: model.displayName?.trim() || model.name?.trim() || username,
    href: roomHref(username),
    avatarUrl: model.avatar || null,
    previewUrl:
      model.previewUrl ||
      model.snapshotUrl ||
      model.widgetPreviewUrl ||
      model.popularSnapshotUrl ||
      model.imageUrl ||
      model.thumbnailUrl ||
      null,
    title,
    description: null,
    category: externalCategory(model),
    tags,
    viewers: model.viewersCount ?? model.usersCount ?? stableRoomViewers(username),
    isLive: model.isLive !== false,
    isHd: Boolean(model.isHd || model.resolution),
    resolution: model.resolution || null,
    country: model.country || null,
    streamId: null,
    hostId: null,
    mediaUrl: null,
    streamUrl,
    isPrivate: false,
    privateEntryTokens: 0,
    officialUrl: buildAffiliateUrl(model),
  };
}

function relatedScore(target: RoomDetail, candidate: RoomDetail): number {
  let score = 0;
  if (target.category && candidate.category && sameHandle(target.category, candidate.category)) {
    score += 2;
  }
  if (target.country && candidate.country && sameHandle(target.country, candidate.country)) {
    score += 1;
  }
  for (const tag of target.tags) {
    if (candidate.tags.some((candidateTag) => sameHandle(tag, candidateTag))) {
      score += 3;
    }
  }
  return score;
}

function rankExternalRelated(target: RoomDetail, rooms: RoomDetail[]): RoomDetail[] {
  const unique = new Map<string, RoomDetail>();
  for (const room of rooms) {
    const key = room.username.toLowerCase();
    if (key !== target.username.toLowerCase() && !unique.has(key)) {
      unique.set(key, room);
    }
  }

  return Array.from(unique.values())
    .sort((left, right) => {
      const scoreDifference = relatedScore(target, right) - relatedScore(target, left);
      return scoreDifference !== 0 ? scoreDifference : right.viewers - left.viewers;
    })
    .slice(0, 8);
}

async function loadCommunityRoom(
  username: string
): Promise<{ room: RoomDetail; related: RoomDetail[] } | null> {
  if (!getPublicEnvSafe()) return null;

  try {
    const supabase = await createSupabaseServerClient();
    let { data: profile } = await supabase
      .from("profiles")
      .select(PROFILE_COLUMNS)
      .eq("username", username)
      .maybeSingle();

    if (!profile && /^[0-9a-fA-F-]{36}$/.test(username)) {
      const { data: profileById } = await supabase
        .from("profiles")
        .select(PROFILE_COLUMNS)
        .eq("id", username)
        .maybeSingle();
      profile = profileById;
    }

    if (!profile) return null;

    const typedProfile = profile as CommunityProfile;
    const { data: stream } = await supabase
      .from("program_schedule")
      .select("*")
      .eq("host", typedProfile.id)
      .eq("status", "live")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const room = toCommunityRoom(
      typedProfile,
      stream ? (stream as CommunityStream) : null,
      username
    );

    const { data: relatedRows } = await supabase
      .from("program_schedule")
      .select(RELATED_STREAM_SELECT)
      .eq("status", "live")
      .neq("host", typedProfile.id)
      .order("created_at", { ascending: false })
      .limit(8);

    const related = (relatedRows ?? [])
      .map((row) => {
        const rowProfile = firstProfile((row as CommunityStream).host_profile);
        if (!rowProfile || !rowProfile.username) return null;
        return toCommunityRoom(
          rowProfile,
          row as CommunityStream,
          rowProfile.username
        );
      })
      .filter((item): item is RoomDetail => item !== null);

    return { room, related };
  } catch {
    return null;
  }
}

function uniqueRooms(rooms: RoomDetail[]): RoomDetail[] {
  const unique = new Map<string, RoomDetail>();
  for (const room of rooms) {
    const key = room.username.toLowerCase();
    if (!unique.has(key)) unique.set(key, room);
  }
  return Array.from(unique.values());
}

export async function getRoomPageData(rawUsername: string): Promise<RoomPageData> {
  const username = rawUsername.trim();
  if (!username) {
    return { room: null, related: [], feedUnavailable: false };
  }

  const community = await loadCommunityRoom(username);
  if (community) {
    return { room: community.room, related: community.related, feedUnavailable: false };
  }

  let poolRooms: RoomDetail[] = [];
  try {
    const { pool } = await getFeedPool();
    poolRooms = pool
      .map(toExternalRoom)
      .filter((room): room is RoomDetail => room !== null);
  } catch {
    poolRooms = [];
  }

  const fromPool = poolRooms.find(
    (room) => sameHandle(room.username, username) || sameHandle(room.displayName, username)
  );
  if (fromPool) {
    return {
      room: fromPool,
      related: rankExternalRelated(fromPool, poolRooms),
      feedUnavailable: false,
    };
  }

  let directoryRooms: RoomDetail[] = [];
  let directoryFailed = true;
  try {
    const directory = await getOnlineDirectory();
    if (!directory.error) {
      directoryFailed = false;
      directoryRooms = directory.models
        .map(toExternalRoom)
        .filter((room): room is RoomDetail => room !== null);
    }
  } catch {
    directoryFailed = true;
  }

  const fromDirectory = directoryRooms.find(
    (room) => sameHandle(room.username, username) || sameHandle(room.displayName, username)
  );
  if (fromDirectory) {
    const relatedSource = poolRooms.length > 0 ? poolRooms : directoryRooms;
    return {
      room: fromDirectory,
      related: rankExternalRelated(fromDirectory, relatedSource),
      feedUnavailable: false,
    };
  }

  if (poolRooms.length === 0 && (directoryFailed || directoryRooms.length === 0)) {
    return { room: null, related: [], feedUnavailable: true };
  }

  const relatedSource = poolRooms.length > 0 ? poolRooms : directoryRooms;
  return {
    room: null,
    related: uniqueRooms(relatedSource).slice(0, 8),
    feedUnavailable: false,
  };
}
