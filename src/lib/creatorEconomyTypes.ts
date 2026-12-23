export const CREATOR_SHARE_BPS = 7000;
export const PLATFORM_SHARE_BPS = 10000 - CREATOR_SHARE_BPS;

export const BOOKING_DURATIONS = [15, 30, 45, 60, 90, 120] as const;
export const BOOKING_QUOTE_MIN = 10;
export const BOOKING_QUOTE_MAX = 100000;
export const REPLAY_PRICE_MIN = 1;
export const REPLAY_PRICE_MAX = 100000;

export const PAYOUT_PROVIDERS = [
  { id: "mtn_momo", label: "MTN Mobile Money" },
  { id: "airtel_money", label: "Airtel Money" },
] as const;

export type PayoutProviderId = (typeof PAYOUT_PROVIDERS)[number]["id"];

export const DIAMOND_PACKAGES = [
  { id: "starter", diamonds: 50, amountUgx: 5000 },
  { id: "creator", diamonds: 150, amountUgx: 14000 },
  { id: "studio", diamonds: 500, amountUgx: 45000 },
] as const;

export type DiamondPackageId = (typeof DIAMOND_PACKAGES)[number]["id"];

export type BookingStatus = "pending" | "accepted" | "declined" | "cancelled";

export const BOOKING_STATUSES: BookingStatus[] = [
  "pending",
  "accepted",
  "declined",
  "cancelled",
];

export interface RequesterSummary {
  id: string;
  username: string | null;
  displayName: string;
  avatarUrl: string | null;
}

export interface ReplayView {
  id: string;
  creatorId: string;
  title: string;
  mediaUrl: string | null;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  isLocked: boolean;
  diamondPrice: number;
  createdAt: string;
  unlocked: boolean;
}

export interface BookingView {
  id: string;
  durationMinutes: number;
  diamondQuote: number;
  scheduledFor: string | null;
  notes: string;
  status: BookingStatus;
  createdAt: string;
  updatedAt: string;
  requester: RequesterSummary | null;
}

export interface PayoutSettingsView {
  provider: string | null;
  providerLabel: string | null;
  maskedPhone: string | null;
  hasPhone: boolean;
}

export interface EarningsSummary {
  pendingCreatorDiamonds: number;
  totalCreatorDiamonds: number;
}

export interface StudioMonetizationData {
  creatorId: string;
  creatorUsername: string;
  payout: PayoutSettingsView;
  replays: ReplayView[];
  bookings: BookingView[];
  earnings: EarningsSummary;
}

export interface RoomViewerState {
  authed: boolean;
  userId: string | null;
  isOwner: boolean;
  diamondBalance: number;
  bookings: BookingView[];
}

export interface RoomMonetization {
  creatorId: string | null;
  replays: ReplayView[];
  viewer: RoomViewerState;
}

export function emptyRoomMonetization(
  viewer: Partial<RoomViewerState> = {}
): RoomMonetization {
  return {
    creatorId: null,
    replays: [],
    viewer: {
      authed: false,
      userId: null,
      isOwner: false,
      diamondBalance: 0,
      bookings: [],
      ...viewer,
    },
  };
}

export function isPayoutProviderId(value: unknown): value is PayoutProviderId {
  return PAYOUT_PROVIDERS.some((provider) => provider.id === value);
}

export function payoutProviderLabel(id: string | null | undefined): string | null {
  if (!id) return null;
  const match = PAYOUT_PROVIDERS.find((provider) => provider.id === id);
  return match ? match.label : id;
}

export function normalizeBookingStatus(value: unknown): BookingStatus {
  return BOOKING_STATUSES.includes(value as BookingStatus)
    ? (value as BookingStatus)
    : "pending";
}

export function splitDiamonds(grossDiamonds: number): {
  creatorDiamonds: number;
  platformDiamonds: number;
} {
  const safe = Math.max(0, Math.floor(Number.isFinite(grossDiamonds) ? grossDiamonds : 0));
  const creatorDiamonds = Math.floor((safe * CREATOR_SHARE_BPS) / 10000);
  return { creatorDiamonds, platformDiamonds: safe - creatorDiamonds };
}

export function formatDuration(seconds: number | null | undefined): string {
  const total = Number(seconds);
  if (!Number.isFinite(total) || total <= 0) return "";
  const rounded = Math.round(total);
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${minutes}:${String(secs).padStart(2, "0")}`;
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(date)} UTC`;
}

export function formatUgx(amount: number): string {
  return `UGX ${Math.round(amount).toLocaleString("en-US")}`;
}

export function maskPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length <= 3) return "•••";
  const tail = digits.slice(-3);
  const prefix = phone.trim().startsWith("+") ? `+${digits.slice(0, 3)} ` : "";
  return `${prefix}••• ••• ${tail}`;
}

export function normalizePhoneInput(raw: string): string | null {
  const compact = raw.trim().replace(/[\s().-]/g, "");
  if (!/^\+?\d{9,15}$/.test(compact)) return null;
  if (/^0\d{9}$/.test(compact)) return `+256${compact.slice(1)}`;
  if (/^256\d{9}$/.test(compact)) return `+${compact}`;
  if (/^\+\d{10,15}$/.test(compact)) return compact;
  return null;
}
