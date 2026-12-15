"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { useRouter } from "next/navigation";
import { Menu, Search, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { WalletHeader } from "@/components/wallet/WalletHeader";
import { Sidebar } from "@/components/layout/Sidebar";
import { Footer } from "@/components/layout/Footer";
import { AgeGate } from "@/components/layout/AgeGate";
import { LiveFavoritesProvider } from "@/components/live/LiveFavorites";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [isFinding, setIsFinding] = React.useState(false);
  const supabase = React.useMemo(() => createSupabaseBrowserClient(), []);
  const [isLoggedIn, setIsLoggedIn] = React.useState(false);

  React.useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const query = params.get("q") || "";
    if (!query) return;
    setSearchQuery(query);
    window.dispatchEvent(new CustomEvent("nexuslive-search", { detail: query }));
  }, []);

  React.useEffect(() => {
    if (!supabase) return;
    let active = true;
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (active) setIsLoggedIn(!!data.user);
    })();
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      setIsLoggedIn(!!session?.user);
    });
    return () => {
      active = false;
      subscription?.subscription?.unsubscribe();
    };
  }, [supabase]);

  const handleFindMostWatched = async () => {
    if (!supabase) return;
    setIsFinding(true);
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("username")
        .eq("role", "host")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error || !data) {
        toast.info("No active streams found right now.");
        return;
      }

      router.push(`/model/${data.username}`);
    } catch {
      toast.error("Could not find a stream.");
    } finally {
      setIsFinding(false);
    }
  };

  const publishSearch = (value: string) => {
    setSearchQuery(value);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("nexuslive-search", { detail: value }));
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const query = searchQuery.trim();
    if (!query) return;
    router.push(`/?q=${encodeURIComponent(query)}`);
  };

  return (
    <div className="min-h-screen bg-[#070409] text-neutral-100">
      <header className="sticky top-0 z-50 border-b border-rose-500/20 bg-[#100814]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-3 px-3 sm:px-4">
          <button
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-neutral-300 transition-colors hover:bg-white/[0.06] sm:hidden"
            onClick={() => setSidebarOpen(true)}
            type="button"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>

          <Link href="/" className="flex items-center gap-2">
            <span className="text-lg font-black uppercase italic tracking-tighter text-white">
              Nexus<span className="bg-gradient-to-r from-rose-400 via-pink-400 to-amber-300 bg-clip-text text-transparent">Live</span>
            </span>
          </Link>

          <div className="flex-1" />

          {/* Search */}
          <form onSubmit={handleSearch} className="relative hidden min-w-0 max-w-md flex-1 sm:block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500" />
            <input
              value={searchQuery}
              onChange={(e) => publishSearch(e.target.value)}
              placeholder="Search creators and tags…"
              className="h-10 w-full rounded-full border border-rose-500/20 bg-[#170C1D]/70 pl-9 pr-32 text-sm text-rose-50 outline-none backdrop-blur-xl transition-colors placeholder:text-rose-100/35 focus:border-rose-500/60"
            />
            <button
              type="button"
              disabled={isFinding}
              onClick={handleFindMostWatched}
              className="absolute right-1.5 top-1/2 inline-flex -translate-y-1/2 items-center gap-1.5 rounded-full bg-gradient-to-r from-rose-600 via-pink-600 to-fuchsia-800 px-3 py-1.5 text-xs font-semibold text-white shadow-[0_0_18px_rgba(225,29,72,0.45)] transition-transform hover:scale-105 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {isFinding ? "Finding…" : "Top Stream"}
            </button>
          </form>

          <div className="flex items-center gap-2">
            <WalletHeader />
            {!isLoggedIn && (
              <div className="hidden items-center gap-2 sm:flex">
                <Link
                  href="/login"
                  className="rounded-full px-3.5 py-2 text-sm font-medium text-neutral-300 transition-colors hover:bg-white/[0.06] hover:text-white"
                >
                  Login
                </Link>
                <Link
                  href="/login?mode=signup"
                  className="rounded-full bg-gradient-to-r from-rose-600 via-pink-600 to-fuchsia-800 px-4 py-2 text-sm font-semibold text-white shadow-[0_0_18px_rgba(225,29,72,0.35)] transition-opacity hover:opacity-90"
                >
                  Sign up
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1600px]">
        {/* Desktop sidebar */}
        <aside className="hidden w-56 shrink-0 border-r border-rose-500/15 bg-[#100814] lg:block">
          <div className="sticky top-14 h-[calc(100vh-3.5rem)]">
            <React.Suspense fallback={<div className="h-full bg-[#100814]" aria-label="Loading sidebar" />}>
              <Sidebar />
            </React.Suspense>
          </div>
        </aside>

        {/* Mobile sidebar drawer */}
        <AnimatePresence>
          {sidebarOpen && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-40 bg-black/80 backdrop-blur-sm lg:hidden"
                onClick={() => setSidebarOpen(false)}
              />
              <motion.aside
                initial={{ x: "-100%" }}
                animate={{ x: 0 }}
                exit={{ x: "-100%" }}
                transition={{ type: "spring", stiffness: 300, damping: 30 }}
                className="fixed left-0 top-0 z-50 h-full w-72 border-r border-rose-500/20 bg-[#100814] lg:hidden"
              >
                <button
                  className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-lg text-neutral-400 hover:bg-white/5"
                  onClick={() => setSidebarOpen(false)}
                  type="button"
                  aria-label="Close menu"
                >
                  <X className="h-5 w-5" />
                </button>
                <React.Suspense fallback={<div className="h-full bg-[#100814]" aria-label="Loading sidebar" />}>
                  <Sidebar />
                </React.Suspense>
              </motion.aside>
            </>
          )}
        </AnimatePresence>

        <main className="min-w-0 flex-1 px-3 py-4 sm:px-5 sm:py-6">
          <LiveFavoritesProvider>
            <div data-age-sensitive>{children}</div>
            <div className="relative z-[210]">
              <Footer />
            </div>
          </LiveFavoritesProvider>
        </main>
        <AgeGate />
      </div>
    </div>
  );
}
