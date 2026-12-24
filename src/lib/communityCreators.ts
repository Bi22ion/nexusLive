import { resolveCreatorAvatarUrl } from "@/lib/creatorAvatar";
import { clientFilterModel } from "@/lib/modelFilters";
import { roomHref, stableRoomViewers } from "@/lib/roomTypes";

export interface CommunityProfileRow {
  id: string;
  username: string | null;
  display_name?: string | null;
  avatar_url?: string | null;
  role?: string | null;
  age?: number | null;
  ethnicity?: string | null;
  body_type?: string | null;
  tags?: string[] | null;
  stealth_mode?: boolean | null;
  is_banned?: boolean | null;
}

export interface CommunityStreamRow {
  id: string;
  host: string;
  status?: string | null;
  title?: string | null;
  category?: string | null;
  is_pk?: boolean | null;
  host_profile?: CommunityProfileRow | CommunityProfileRow[] | null;
}

export interface CommunityCreator {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  role: string;
  href: string;
  isLive: boolean;
  liveTitle: string | null;
  liveCategory: string | null;
  viewers: number;
  age: number | null;
  ethnicity: string | null;
  bodyType: string | null;
  tags: string[];
}

export interface CommunityFilterFields {
  age?: number | null;
  ethnicity?: string | null;
  bodyType?: string | null;
  tags?: string[] | null;
}

export function firstProfile(value: unknown): CommunityProfileRow | null {
  if (Array.isArray(value)) {
    const first = value[0];
    return first && typeof first === "object" ? (first as CommunityProfileRow) : null;
  }
  return value && typeof value === "object" ? (value as CommunityProfileRow) : null;
}

export function communityFieldsMatchFilter(
  fields: CommunityFilterFields,
  filter?: string,
  filterValue?: string
): boolean {
  if (!filter || !filterValue) return true;
  return clientFilterModel(
    {
      age: fields.age ?? null,
      ethnicity: fields.ethnicity ?? null,
      bodyType: fields.bodyType ?? null,
      tags: fields.tags ?? [],
    },
    { filter, value: filterValue }
  );
}

export function creatorMatchesFilter(
  creator: CommunityCreator,
  filter?: string,
  filterValue?: string
): boolean {
  return communityFieldsMatchFilter(
    {
      age: creator.age,
      ethnicity: creator.ethnicity,
      bodyType: creator.bodyType,
      tags: creator.tags,
    },
    filter,
    filterValue
  );
}

export function buildCommunityCreators(
  profiles: CommunityProfileRow[],
  liveStreams: CommunityStreamRow[]
): CommunityCreator[] {
  const liveByHost = new Map<string, CommunityStreamRow>();
  for (const stream of liveStreams) {
    if (!stream || stream.status !== "live") continue;
    if (!liveByHost.has(stream.host)) liveByHost.set(stream.host, stream);
  }

  const profilesById = new Map<string, CommunityProfileRow>();
  const addProfile = (profile: CommunityProfileRow | null) => {
    if (!profile || !profile.id || !profile.username?.trim()) return;
    if (profile.stealth_mode || profile.is_banned) return;
    if (!profilesById.has(profile.id)) profilesById.set(profile.id, profile);
  };

  for (const profile of profiles) addProfile(profile);
  // Keep live hosts visible even when the directory query fails or omits them.
  for (const stream of liveByHost.values()) addProfile(firstProfile(stream.host_profile));

  const seenUsernames = new Set<string>();
  const creators: CommunityCreator[] = [];

  for (const profile of profilesById.values()) {
    const username = profile.username!.trim();
    const key = username.toLowerCase();
    if (seenUsernames.has(key)) continue;
    seenUsernames.add(key);

    const stream = liveByHost.get(profile.id) ?? null;
    const isLive = Boolean(stream);

    creators.push({
      id: profile.id,
      username,
      displayName: profile.display_name?.trim() || username,
      avatarUrl: resolveCreatorAvatarUrl(profile.avatar_url),
      role: profile.role || "creator",
      href: roomHref(username),
      isLive,
      liveTitle: stream?.title?.trim() || (isLive ? "Live now" : null),
      liveCategory: stream?.category?.trim() || null,
      viewers: stream ? stableRoomViewers(`${profile.id}-${stream.id}`) : 0,
      age: profile.age ?? null,
      ethnicity: profile.ethnicity ?? null,
      bodyType: profile.body_type ?? null,
      tags: Array.isArray(profile.tags) ? profile.tags : [],
    });
  }

  return creators.sort((left, right) => {
    if (left.isLive !== right.isLive) return left.isLive ? -1 : 1;
    if (left.isLive && right.isLive && left.viewers !== right.viewers) {
      return right.viewers - left.viewers;
    }
    return left.username.localeCompare(right.username);
  });
}
