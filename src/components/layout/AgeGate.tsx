"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const STORAGE_KEY = "nexuslive-age-ok";

function unlockDocument() {
  document.documentElement.classList.remove("age-locked");
}

export function AgeGate() {
  const pathname = usePathname();
  const isLegal = pathname.startsWith("/legal");
  const [verified, setVerified] = React.useState<boolean | null>(null);

  React.useEffect(() => {
    let stored = false;
    try {
      stored = window.localStorage.getItem(STORAGE_KEY) === "1";
    } catch {
      stored = false;
    }
    setVerified(stored);
    if (stored || isLegal) unlockDocument();
  }, [isLegal]);

  if (isLegal || verified !== false) return null;

  const enter = () => {
    try {
      window.localStorage.setItem(STORAGE_KEY, "1");
    } catch {
      /* storage unavailable; still let this visit continue */
    }
    setVerified(true);
    unlockDocument();
  };

  const exit = () => {
    window.location.href = "https://www.google.com";
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-[#070409]/95 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="age-gate-title"
        className="w-full max-w-md rounded-3xl border border-rose-500/30 bg-[#100814] p-6 text-center shadow-[0_30px_80px_rgba(0,0,0,0.45)]"
      >
        <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-rose-200/70">NexusLive</p>
        <h2 id="age-gate-title" className="mt-2 text-2xl font-black text-white">
          Adults only
        </h2>
        <p className="mt-3 text-sm leading-6 text-rose-100/70">
          This catalog includes live creator rooms intended for people 18 or older. Confirm your age to continue.
        </p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={enter}
            className="rounded-full bg-gradient-to-r from-rose-600 via-pink-600 to-fuchsia-800 px-5 py-2.5 text-sm font-bold text-white"
          >
            Enter (18+)
          </button>
          <button
            type="button"
            onClick={exit}
            className="rounded-full border border-white/15 px-5 py-2.5 text-sm font-semibold text-rose-50"
          >
            Exit
          </button>
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-rose-100/60">
          <Link href="/legal/privacy" className="underline-offset-2 hover:text-white hover:underline">
            Privacy
          </Link>
          <Link href="/legal/2257" className="underline-offset-2 hover:text-white hover:underline">
            2257
          </Link>
          <Link href="/legal/dmca" className="underline-offset-2 hover:text-white hover:underline">
            DMCA
          </Link>
        </div>
      </div>
    </div>
  );
}
