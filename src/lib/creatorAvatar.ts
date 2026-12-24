// Shared stock portraits that were seeded onto multiple creator profiles.
// They must never be rendered as a creator's own profile photo.
const SHARED_STOCK_AVATAR_MARKERS = ["photo-1534528741775-53994a69daeb"];

export function isSharedStockAvatarUrl(url?: string | null): boolean {
  const value = typeof url === "string" ? url.trim() : "";
  if (!value) return false;
  return SHARED_STOCK_AVATAR_MARKERS.some((marker) => value.includes(marker));
}

export function isCustomCreatorAvatarUrl(url?: string | null): boolean {
  const value = typeof url === "string" ? url.trim() : "";
  if (!value || isSharedStockAvatarUrl(value)) return false;
  if (value.startsWith("/")) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function resolveCreatorAvatarUrl(url?: string | null): string | null {
  return isCustomCreatorAvatarUrl(url) ? (url as string).trim() : null;
}

export function creatorInitials(
  name?: string | null,
  username?: string | null
): string {
  const label = (name ?? "").trim() || (username ?? "").trim();
  if (!label) return "?";

  const words = label.split(/[\s._-]+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0].charAt(0)}${words[1].charAt(0)}`.toUpperCase();
  }

  const compact = label.replace(/[^a-zA-Z0-9]/g, "");
  if (compact.length >= 2) return compact.slice(0, 2).toUpperCase();
  return (compact || label).charAt(0).toUpperCase();
}

export const MONOGRAM_TONE_COUNT = 6;

export function monogramToneIndex(seed: string): number {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash) % MONOGRAM_TONE_COUNT;
}
