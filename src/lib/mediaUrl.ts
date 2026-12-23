function pathnameOf(url: string): string {
  return (url.split(/[?#]/, 1)[0] || "").toLowerCase();
}

export function isHlsUrl(url?: string | null): boolean {
  return Boolean(url && pathnameOf(url).endsWith(".m3u8"));
}

export function isDirectVideoUrl(url?: string | null): boolean {
  if (!url) return false;
  const path = pathnameOf(url);
  return (
    path.endsWith(".m3u8") ||
    path.endsWith(".mp4") ||
    path.endsWith(".webm") ||
    path.endsWith(".ogg") ||
    path.endsWith(".mov")
  );
}

export function isWebrtcSignalUrl(url?: string | null): boolean {
  if (!url) return true;
  const value = url.trim().toLowerCase();
  return value === "webrtc" || value.startsWith("webrtc://");
}

export function toSafeHttpUrl(url?: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function playableStreamUrl(url?: string | null): string | null {
  const safe = toSafeHttpUrl(url);
  if (!safe) return null;
  return isDirectVideoUrl(safe) ? safe : null;
}
