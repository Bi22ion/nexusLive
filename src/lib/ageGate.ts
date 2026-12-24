export const AGE_VERIFIED_COOKIE = "nexuslive_age_verified";
export const AGE_BLOCKED_COOKIE = "nexuslive_underage_blocked";
export const AGE_VERIFIED_STORAGE_KEY = "nexuslive_age_verified";
export const AGE_BLOCKED_STORAGE_KEY = "nexuslive_underage_blocked";
export const AGE_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;
export const AGE_EXIT_URL = "https://www.google.com";

const EXEMPT_PREFIXES = ["/legal", "/support", "/auth"];

export function isAgeGateExempt(pathname: string): boolean {
  const normalized = (pathname || "/").toLowerCase();
  return EXEMPT_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
}
