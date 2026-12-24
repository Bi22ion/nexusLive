import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getPublicEnvSafe } from "@/lib/env";
import {
  AGE_BLOCKED_COOKIE,
  AGE_VERIFIED_COOKIE,
  isAgeGateExempt,
} from "@/lib/ageGate";

function isAgeGateBypass(pathname: string): boolean {
  if (pathname.startsWith("/api") || pathname.startsWith("/_next")) return true;
  if (pathname.startsWith("/images") || pathname === "/favicon.ico") return true;
  return /\.[a-zA-Z0-9]+$/.test(pathname);
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const requestHeaders = new Headers(request.headers);
  // Always overwrite so a client-supplied header can never spoof an exempt route.
  requestHeaders.set("x-pathname", pathname);

  // 1. Hard 18+ gate for page requests. Rewrite unverified visitors to a
  // content-free route so protected page segments (rooms, previews, profiles)
  // never render or stream data to the browser before verification.
  if (
    !isAgeGateBypass(pathname) &&
    pathname !== "/verify" &&
    !isAgeGateExempt(pathname)
  ) {
    const verified = request.cookies.get(AGE_VERIFIED_COOKIE)?.value === "1";
    const blocked = request.cookies.get(AGE_BLOCKED_COOKIE)?.value === "1";
    if (!verified || blocked) {
      const gateUrl = request.nextUrl.clone();
      gateUrl.pathname = "/verify";
      gateUrl.search = "";
      return NextResponse.rewrite(gateUrl, { request: { headers: requestHeaders } });
    }
  }

  // 2. Refresh the Supabase session for every remaining request.
  let response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  // Public routes remain available when preview env values have not loaded yet.
  // Protected studio access fails closed until Supabase can verify the session.
  const publicEnv = getPublicEnvSafe();
  if (!publicEnv) {
    if (pathname.startsWith("/studio")) {
      return NextResponse.redirect(new URL("/", request.url));
    }
    return response;
  }

  const supabase = createServerClient(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          // If cookies are updated, update the request and response
          request.cookies.set({ name, value, ...options });
          response = NextResponse.next({
            request: {
              headers: requestHeaders,
            },
          });
          response.cookies.set({ name, value, ...options });
        },
        remove(name: string, options: CookieOptions) {
          // If cookies are removed, update the request and response
          request.cookies.set({ name, value: "", ...options });
          response = NextResponse.next({
            request: {
              headers: requestHeaders,
            },
          });
          response.cookies.set({ name, value: "", ...options });
        },
      },
    }
  );

  /**
   * Do not use supabase.auth.getSession().
   * getUser() is more secure as it re-validates the user against the database.
   */
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // 3. Protect studio routes: unauthenticated visitors go back to home.
  if (!user && pathname.startsWith("/studio")) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  return response;
}

/**
 * Match all request paths except static assets.
 */
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
