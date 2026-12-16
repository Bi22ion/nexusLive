export const DIAMOND_TIP = 50;
export const PRIVATE_ROOM_DIAMONDS = 100;

export type ActiveModelRef = {
  username: string;
  label: string;
  returnTo: string;
  roomUrl?: string;
};

const STORAGE_KEY = "nexuslive.activeModel";

export function saveActiveModel(ref: ActiveModelRef) {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(ref));
  } catch {
    /* storage can be unavailable */
  }
}

export function loadActiveModel(): ActiveModelRef | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveModelRef;
    if (!parsed?.username || !parsed.returnTo?.startsWith("/")) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function walletPath(ref: ActiveModelRef): string {
  const params = new URLSearchParams({
    model: ref.username,
    name: ref.label,
    return: ref.returnTo,
  });
  return `/wallet?${params.toString()}`;
}

export function safeReturnPath(value: string | null | undefined, fallback = "/"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return fallback;
  return value;
}
