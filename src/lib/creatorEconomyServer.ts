import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { RoomDetail } from "@/lib/roomTypes";
import {
  BOOKING_STATUSES,
  emptyRoomMonetization,
  maskPhone,
  normalizeBookingStatus,
  payoutProviderLabel,
  type BookingStatus,
  type BookingView,
  type EarningsSummary,
  type PayoutSettingsView,
  type RequesterSummary,
  type ReplayView,
  type RoomMonetization,
  type StudioMonetizationData,
} from "@/lib/creatorEconomyTypes";

export type ProfileSummary = {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
};

export type CreatorRow = {
  id: string;
  user_id: string | null;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  payout_phone: string | null;
  payout_provider: string | null;
};

export type ReplayRow = {
  id: string;
  creator_id: string;
  title: string;
  media_url: string;
  thumbnail_url: string | null;
  duration_seconds: number | null;
  is_locked: boolean;
  diamond_price: number;
  created_at: string;
};

export type BookingRow = {
  id: string;
  creator_id: string;
  requester_id: string;
  duration_minutes: number;
  diamond_quote: number;
  scheduled_for: string | null;
  notes: string | null;
  status: string;
  created_at: string;
  updated_at: string;
};

const PROFILE_COLUMNS = "id, username, display_name, avatar_url";
const CREATOR_COLUMNS =
  "id, user_id, username, display_name, avatar_url, payout_phone, payout_provider";
const REPLAY_COLUMNS =
  "id, creator_id, title, media_url, thumbnail_url, duration_seconds, is_locked, diamond_price, created_at";
const BOOKING_COLUMNS =
  "id, creator_id, requester_id, duration_minutes, diamond_quote, scheduled_for, notes, status, created_at, updated_at";

function friendlyDisplayName(profile: {
  display_name?: string | null;
  username?: string | null;
}): string {
  return profile.display_name?.trim() || profile.username?.trim() || "Viewer";
}

export async function getProfileSummary(
  admin: SupabaseClient,
  profileId: string
): Promise<ProfileSummary | null> {
  const { data, error } = await admin
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", profileId)
    .maybeSingle();
  if (error || !data) return null;
  return data as ProfileSummary;
}

export async function getProfileByUsername(
  admin: SupabaseClient,
  username: string
): Promise<ProfileSummary | null> {
  const { data, error } = await admin
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("username", username)
    .maybeSingle();
  if (error || !data) return null;
  return data as ProfileSummary;
}

export async function getOrCreateProfileForUser(
  admin: SupabaseClient,
  user: User,
  defaultRole: "host" | "viewer" = "viewer"
): Promise<ProfileSummary> {
  const existing = await getProfileSummary(admin, user.id);
  if (existing) return existing;

  const metadata = (user.user_metadata ?? {}) as Record<string, unknown>;
  const metadataName =
    typeof metadata.display_name === "string"
      ? metadata.display_name.trim()
      : typeof metadata.username === "string"
        ? metadata.username.trim()
        : "";
  const displayName =
    metadataName || user.email?.split("@")[0]?.trim() || `user_${user.id.slice(0, 8)}`;
  const username = `user_${user.id.slice(0, 8)}`;

  const { data, error } = await admin
    .from("profiles")
    .insert({
      id: user.id,
      username,
      display_name: displayName,
      role: typeof metadata.user_role === "string" ? metadata.user_role : defaultRole,
    })
    .select(PROFILE_COLUMNS)
    .single();

  if (!error && data) return data as ProfileSummary;

  const refetched = await getProfileSummary(admin, user.id);
  if (refetched) return refetched;
  throw new Error(error?.message || "Could not load your profile.");
}

export async function findCreatorForProfile(
  admin: SupabaseClient,
  profileId: string
): Promise<CreatorRow | null> {
  const { data: byUser } = await admin
    .from("creators")
    .select(CREATOR_COLUMNS)
    .eq("user_id", profileId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (byUser) return byUser as CreatorRow;

  const { data: byId } = await admin
    .from("creators")
    .select(CREATOR_COLUMNS)
    .eq("id", profileId)
    .maybeSingle();
  return (byId as CreatorRow | null) ?? null;
}

export async function ensureCreatorForProfile(
  admin: SupabaseClient,
  profile: ProfileSummary
): Promise<CreatorRow> {
  const existing = await findCreatorForProfile(admin, profile.id);
  if (existing) {
    if (!existing.user_id) {
      await admin.from("creators").update({ user_id: profile.id }).eq("id", existing.id);
      return { ...existing, user_id: profile.id };
    }
    return existing;
  }

  const username = (profile.username?.trim() || `user_${profile.id.slice(0, 8)}`).slice(0, 60);
  const payload = {
    id: profile.id,
    user_id: profile.id,
    username,
    display_name: profile.display_name?.trim() || username,
    avatar_url: profile.avatar_url || null,
    creator_type: "community",
    room_slug: username,
    is_live: false,
  };

  let { data, error } = await admin
    .from("creators")
    .insert(payload)
    .select(CREATOR_COLUMNS)
    .single();

  if (error?.code === "23505") {
    ({ data, error } = await admin
      .from("creators")
      .insert({ ...payload, username: `${username}_${profile.id.slice(0, 4)}`.slice(0, 60) })
      .select(CREATOR_COLUMNS)
      .single());
  }

  if (!error && data) return data as CreatorRow;

  const refetched = await findCreatorForProfile(admin, profile.id);
  if (refetched) return refetched;
  throw new Error(error?.message || "Could not initialize creator profile.");
}

export async function getOwnedCreator(
  admin: SupabaseClient,
  user: User
): Promise<CreatorRow> {
  const profile = await getOrCreateProfileForUser(admin, user, "host");
  return ensureCreatorForProfile(admin, profile);
}

export function toReplayView(
  row: ReplayRow,
  options: { unlocked: boolean; revealMedia: boolean }
): ReplayView {
  return {
    id: row.id,
    creatorId: row.creator_id,
    title: row.title,
    mediaUrl: options.revealMedia ? row.media_url : null,
    thumbnailUrl: row.thumbnail_url ?? null,
    durationSeconds: row.duration_seconds ?? null,
    isLocked: Boolean(row.is_locked),
    diamondPrice: Number(row.diamond_price ?? 0),
    createdAt: row.created_at,
    unlocked: options.unlocked,
  };
}

export function toBookingView(
  row: BookingRow,
  requester: RequesterSummary | null = null
): BookingView {
  const status = BOOKING_STATUSES.includes(row.status as BookingStatus)
    ? (row.status as BookingStatus)
    : normalizeBookingStatus(row.status);
  return {
    id: row.id,
    durationMinutes: Number(row.duration_minutes),
    diamondQuote: Number(row.diamond_quote),
    scheduledFor: row.scheduled_for ?? null,
    notes: row.notes ?? "",
    status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    requester,
  };
}

async function loadRequesterMap(
  admin: SupabaseClient,
  ids: string[]
): Promise<Map<string, RequesterSummary>> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  const map = new Map<string, RequesterSummary>();
  if (unique.length === 0) return map;

  const { data } = await admin
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .in("id", unique);

  for (const row of (data ?? []) as ProfileSummary[]) {
    map.set(row.id, {
      id: row.id,
      username: row.username,
      displayName: friendlyDisplayName(row),
      avatarUrl: row.avatar_url,
    });
  }
  return map;
}

async function loadBookingViews(
  admin: SupabaseClient,
  rows: BookingRow[],
  options: { includeRequester: boolean }
): Promise<BookingView[]> {
  if (!options.includeRequester || rows.length === 0) {
    return rows.map((row) => toBookingView(row));
  }
  const requesterMap = await loadRequesterMap(
    admin,
    rows.map((row) => row.requester_id)
  );
  return rows.map((row) => toBookingView(row, requesterMap.get(row.requester_id) ?? null));
}

export async function getRoomMonetization(
  room: RoomDetail
): Promise<RoomMonetization> {
  if (room.kind !== "community" || !room.hostId) {
    return emptyRoomMonetization();
  }

  let userId: string | null = null;
  try {
    const server = await createSupabaseServerClient();
    const { data } = await server.auth.getUser();
    userId = data.user?.id ?? null;
  } catch {
    userId = null;
  }

  const admin = createAdminClient();
  if (!admin) {
    return emptyRoomMonetization({
      authed: Boolean(userId),
      userId,
      isOwner: Boolean(userId && userId === room.hostId),
    });
  }

  try {
    const isOwner = Boolean(userId && userId === room.hostId);
    const creator = await findCreatorForProfile(admin, room.hostId);

    let diamondBalance = 0;
    if (userId) {
      const { data: wallet } = await admin
        .from("diamond_wallets")
        .select("balance")
        .eq("user_id", userId)
        .maybeSingle();
      diamondBalance = Number(wallet?.balance ?? 0);
    }

    if (!creator) {
      return emptyRoomMonetization({
        authed: Boolean(userId),
        userId,
        isOwner,
        diamondBalance,
      });
    }

    const { data: replayRows } = await admin
      .from("creator_replays")
      .select(REPLAY_COLUMNS)
      .eq("creator_id", creator.id)
      .order("created_at", { ascending: false })
      .limit(30);

    const rows = (replayRows ?? []) as ReplayRow[];
    let unlockedIds = new Set<string>();
    if (userId && rows.length > 0) {
      const { data: unlockRows } = await admin
        .from("replay_unlocks")
        .select("replay_id")
        .eq("user_id", userId)
        .in(
          "replay_id",
          rows.map((row) => row.id)
        );
      unlockedIds = new Set(
        (unlockRows ?? []).map((row) => String((row as { replay_id: string }).replay_id))
      );
    }

    const replays = rows.map((row) => {
      const unlocked = isOwner || !row.is_locked || unlockedIds.has(row.id);
      return toReplayView(row, {
        unlocked,
        revealMedia: unlocked,
      });
    });

    let bookings: BookingView[] = [];
    if (userId) {
      let query = admin
        .from("creator_bookings")
        .select(BOOKING_COLUMNS)
        .eq("creator_id", creator.id)
        .order("created_at", { ascending: false })
        .limit(isOwner ? 20 : 10);
      if (!isOwner) query = query.eq("requester_id", userId);
      const { data: bookingRows } = await query;
      bookings = await loadBookingViews(admin, (bookingRows ?? []) as BookingRow[], {
        includeRequester: isOwner,
      });
    }

    return {
      creatorId: creator.id,
      replays,
      viewer: {
        authed: Boolean(userId),
        userId,
        isOwner,
        diamondBalance,
        bookings,
      },
    };
  } catch {
    return emptyRoomMonetization({
      authed: Boolean(userId),
      userId,
      isOwner: Boolean(userId && userId === room.hostId),
    });
  }
}

export async function getBookingsForRoomApi(
  admin: SupabaseClient,
  creatorId: string,
  userId: string,
  isOwner: boolean
): Promise<BookingView[]> {
  let query = admin
    .from("creator_bookings")
    .select(BOOKING_COLUMNS)
    .eq("creator_id", creatorId)
    .order("created_at", { ascending: false })
    .limit(isOwner ? 30 : 15);
  if (!isOwner) query = query.eq("requester_id", userId);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return loadBookingViews(admin, (data ?? []) as BookingRow[], {
    includeRequester: isOwner,
  });
}

export function buildPayoutSettings(creator: CreatorRow): PayoutSettingsView {
  return {
    provider: creator.payout_provider,
    providerLabel: payoutProviderLabel(creator.payout_provider),
    maskedPhone: maskPhone(creator.payout_phone),
    hasPhone: Boolean(creator.payout_phone),
  };
}

export async function getStudioMonetizationData(
  admin: SupabaseClient,
  creator: CreatorRow
): Promise<StudioMonetizationData> {
  const { data: replayRows } = await admin
    .from("creator_replays")
    .select(REPLAY_COLUMNS)
    .eq("creator_id", creator.id)
    .order("created_at", { ascending: false })
    .limit(100);

  const replays = ((replayRows ?? []) as ReplayRow[]).map((row) =>
    toReplayView(row, { unlocked: true, revealMedia: true })
  );

  const { data: bookingRows } = await admin
    .from("creator_bookings")
    .select(BOOKING_COLUMNS)
    .eq("creator_id", creator.id)
    .order("created_at", { ascending: false })
    .limit(50);

  const bookings = await loadBookingViews(admin, (bookingRows ?? []) as BookingRow[], {
    includeRequester: true,
  });

  const { data: ledgerRows } = await admin
    .from("earnings_ledger")
    .select("creator_diamonds, payout_status")
    .eq("creator_id", creator.id)
    .limit(2000);

  const earnings: EarningsSummary = { pendingCreatorDiamonds: 0, totalCreatorDiamonds: 0 };
  for (const row of (ledgerRows ?? []) as Array<{
    creator_diamonds?: number | null;
    payout_status?: string | null;
  }>) {
    const amount = Number(row.creator_diamonds ?? 0);
    earnings.totalCreatorDiamonds += amount;
    const status = String(row.payout_status ?? "pending").toLowerCase();
    if (status !== "paid" && status !== "completed" && status !== "released") {
      earnings.pendingCreatorDiamonds += amount;
    }
  }

  return {
    creatorId: creator.id,
    creatorUsername: creator.username || "creator",
    payout: buildPayoutSettings(creator),
    replays,
    bookings,
    earnings,
  };
}

export function toRequesterSummary(profile: ProfileSummary | null): RequesterSummary | null {
  if (!profile) return null;
  return {
    id: profile.id,
    username: profile.username,
    displayName: friendlyDisplayName(profile),
    avatarUrl: profile.avatar_url,
  };
}
