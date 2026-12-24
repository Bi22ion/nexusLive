"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Lock, ShieldAlert } from "lucide-react";
import {
  AGE_BLOCKED_COOKIE,
  AGE_BLOCKED_STORAGE_KEY,
  AGE_COOKIE_MAX_AGE,
  AGE_EXIT_URL,
  AGE_VERIFIED_COOKIE,
  AGE_VERIFIED_STORAGE_KEY,
} from "@/lib/ageGate";

type AgeGateMode = "gate" | "blocked";

interface AgeGateProps {
  mode: AgeGateMode;
}

function writeCookie(name: string, value: string, maxAge: number) {
  if (typeof document === "undefined") return;
  const isHttps = window.location.protocol === "https:";
  const secure = isHttps ? "; Secure" : "";
  const sameSite = isHttps ? "None" : "Lax";
  document.cookie = `${name}=${value}; Max-Age=${maxAge}; Path=/; SameSite=${sameSite}${secure}`;
}

function clearCookie(name: string) {
  writeCookie(name, "", 0);
}

export function AgeGate({ mode }: AgeGateProps) {
  const router = useRouter();
  const [effectiveMode, setEffectiveMode] = React.useState<AgeGateMode>(mode);
  const [unlocking, setUnlocking] = React.useState(false);
  const [isPending, startTransition] = React.useTransition();
  const dialogRef = React.useRef<HTMLElement | null>(null);
  const enterButtonRef = React.useRef<HTMLButtonElement | null>(null);
  const exitLinkRef = React.useRef<HTMLAnchorElement | null>(null);
  const unlockTimerRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    setEffectiveMode(mode);
  }, [mode]);

  React.useEffect(() => {
    const previousHtmlOverflow = document.documentElement.style.overflow;
    const previousBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = previousHtmlOverflow;
      document.body.style.overflow = previousBodyOverflow;
    };
  }, []);

  React.useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (event.key !== "Tab") return;
      const node = dialogRef.current;
      if (!node) return;
      const focusable = Array.from(
        node.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((element) => element.offsetParent !== null);
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, []);

  React.useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      if (effectiveMode === "blocked") {
        exitLinkRef.current?.focus();
      } else {
        enterButtonRef.current?.focus();
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [effectiveMode]);

  React.useEffect(() => {
    if (mode !== "gate") return;
    try {
      if (window.localStorage.getItem(AGE_BLOCKED_STORAGE_KEY) === "1") {
        writeCookie(AGE_BLOCKED_COOKIE, "1", AGE_COOKIE_MAX_AGE);
        clearCookie(AGE_VERIFIED_COOKIE);
        setEffectiveMode("blocked");
        return;
      }
      if (window.localStorage.getItem(AGE_VERIFIED_STORAGE_KEY) === "1") {
        writeCookie(AGE_VERIFIED_COOKIE, "1", AGE_COOKIE_MAX_AGE);
        setUnlocking(true);
        startTransition(() => {
          router.refresh();
        });
      }
    } catch {
      // Storage can be unavailable in private or sandboxed contexts; the gate still works.
    }
  }, [mode, router, startTransition]);

  React.useEffect(() => {
    if (effectiveMode !== "blocked") return;
    const timer = window.setTimeout(() => {
      try {
        window.location.replace(AGE_EXIT_URL);
      } catch {
        window.location.href = AGE_EXIT_URL;
      }
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [effectiveMode]);

  React.useEffect(() => {
    return () => {
      if (unlockTimerRef.current) window.clearTimeout(unlockTimerRef.current);
    };
  }, []);

  const handleEnter = () => {
    if (unlocking) return;
    try {
      window.localStorage.setItem(AGE_VERIFIED_STORAGE_KEY, "1");
      window.localStorage.removeItem(AGE_BLOCKED_STORAGE_KEY);
    } catch {
      // Ignore unavailable storage.
    }
    writeCookie(AGE_VERIFIED_COOKIE, "1", AGE_COOKIE_MAX_AGE);
    clearCookie(AGE_BLOCKED_COOKIE);
    setUnlocking(true);
    startTransition(() => {
      router.refresh();
    });
    if (unlockTimerRef.current) window.clearTimeout(unlockTimerRef.current);
    unlockTimerRef.current = window.setTimeout(() => {
      window.location.reload();
    }, 3500);
  };

  const handleExit = () => {
    try {
      window.localStorage.setItem(AGE_BLOCKED_STORAGE_KEY, "1");
      window.localStorage.removeItem(AGE_VERIFIED_STORAGE_KEY);
    } catch {
      // Ignore unavailable storage.
    }
    writeCookie(AGE_BLOCKED_COOKIE, "1", AGE_COOKIE_MAX_AGE);
    clearCookie(AGE_VERIFIED_COOKIE);
    setEffectiveMode("blocked");
  };

  const busy = unlocking || isPending;

  return (
    <div className="fixed inset-0 z-[200] overflow-y-auto bg-neutral-950 text-neutral-100">
      <BlurredShell />
      <div className="relative z-10 flex min-h-full items-center justify-center px-4 py-10">
        <section
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="age-gate-title"
          aria-describedby="age-gate-description"
          tabIndex={-1}
          className="w-full max-w-lg rounded-2xl border border-white/10 bg-neutral-900/95 p-6 shadow-2xl shadow-black/70 backdrop-blur-xl outline-none sm:p-8"
        >
          <div className="flex items-center justify-between gap-4">
            <span className="text-lg font-black uppercase italic tracking-tighter text-white">
              Nexus<span className="text-red-500">Live</span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-red-500/30 bg-red-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-red-300">
              {effectiveMode === "blocked" ? (
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              18+
            </span>
          </div>

          {effectiveMode === "blocked" ? (
            <div className="mt-6 space-y-5">
              <div>
                <h1
                  id="age-gate-title"
                  className="text-2xl font-black tracking-tight text-white text-balance"
                >
                  Access Denied — You must be 18 or older to view this site
                </h1>
                <p id="age-gate-description" className="mt-3 text-sm leading-relaxed text-neutral-300">
                  NexusLive is an adults-only platform. Access has been locked on this device
                  because you indicated that you are under 18. You are being redirected away
                  from this site.
                </p>
              </div>

              <a
                ref={exitLinkRef}
                href={AGE_EXIT_URL}
                rel="nofollow noopener noreferrer"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-red-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-900"
              >
                Leave site now
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </a>

              <p className="text-xs leading-relaxed text-neutral-500">
                If you believe this is a mistake, clear this site&apos;s cookies and browser
                storage, then reload the page.
              </p>

              <LegalLinks />
            </div>
          ) : (
            <div className="mt-6 space-y-5">
              <div>
                <h1
                  id="age-gate-title"
                  className="text-2xl font-black tracking-tight text-white text-balance sm:text-[1.7rem]"
                >
                  18+ Adults Only — Age Verification Required
                </h1>
                <p id="age-gate-description" className="mt-3 text-sm leading-relaxed text-neutral-300">
                  NexusLive contains age-restricted adult live content. By entering, you confirm
                  that you are at least 18 years old (or the age of majority in your
                  jurisdiction) and that you agree to the Terms of Service, Privacy Policy,
                  18 U.S.C. 2257 Statement, and DMCA Policy.
                </p>
              </div>

              <div className="space-y-3">
                <button
                  ref={enterButtonRef}
                  type="button"
                  onClick={handleEnter}
                  disabled={busy}
                  aria-busy={busy}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-red-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-900 disabled:cursor-wait disabled:opacity-80"
                >
                  {busy ? "Verifying your age…" : "I am 18 or older — Enter"}
                </button>
                <button
                  type="button"
                  onClick={handleExit}
                  disabled={busy}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.03] px-4 py-3 text-sm font-semibold text-neutral-300 transition-colors hover:border-white/25 hover:bg-white/[0.07] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:opacity-50"
                >
                  I am under 18 — Exit
                </button>
              </div>

              <p className="text-xs leading-relaxed text-neutral-500">
                Your choice is stored on this device for 30 days. Live rooms, previews, and
                profiles stay hidden until your age is confirmed.
              </p>

              <LegalLinks />
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function LegalLinks() {
  const linkClass =
    "underline decoration-white/25 underline-offset-2 transition-colors hover:text-white hover:decoration-white/60";
  return (
    <nav aria-label="Legal policies" className="border-t border-white/10 pt-4">
      <ul className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-neutral-400">
        <li>
          <Link href="/legal/terms" className={linkClass}>
            Terms of Service
          </Link>
        </li>
        <li>
          <Link href="/legal/privacy" className={linkClass}>
            Privacy Policy
          </Link>
        </li>
        <li>
          <Link href="/legal/2257" className={linkClass}>
            18 U.S.C. 2257 Statement
          </Link>
        </li>
        <li>
          <Link href="/legal/dmca" className={linkClass}>
            DMCA Policy
          </Link>
        </li>
        <li>
          <Link href="/support/contact#report-abuse" className={linkClass}>
            Report Abuse / Content Removal
          </Link>
        </li>
      </ul>
    </nav>
  );
}

function BlurredShell() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 select-none overflow-hidden blur-[6px]"
    >
      <div className="min-h-screen bg-neutral-950">
        <div className="flex h-14 items-center gap-3 border-b border-white/[0.06] bg-neutral-950/80 px-4">
          <div className="h-5 w-28 rounded bg-neutral-800" />
          <div className="ml-auto h-9 w-40 rounded-full bg-neutral-900" />
        </div>
        <div className="mx-auto flex max-w-[1600px]">
          <div className="hidden w-56 shrink-0 space-y-2.5 border-r border-white/[0.06] p-4 lg:block">
            {Array.from({ length: 9 }).map((_, index) => (
              <div key={index} className="h-8 rounded-lg bg-neutral-900" />
            ))}
          </div>
          <div className="min-w-0 flex-1 space-y-6 p-5">
            <div className="space-y-2">
              <div className="h-5 w-44 rounded bg-neutral-800" />
              <div className="h-3 w-72 rounded bg-neutral-900" />
            </div>
            <div className="flex gap-2">
              {Array.from({ length: 6 }).map((_, index) => (
                <div key={index} className="h-7 w-20 rounded-full bg-neutral-900" />
              ))}
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {Array.from({ length: 8 }).map((_, index) => (
                <div
                  key={index}
                  className="aspect-video rounded-xl border border-white/[0.06] bg-neutral-900"
                />
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="absolute inset-0 bg-neutral-950/70" />
    </div>
  );
}
