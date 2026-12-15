"use client";

import * as React from "react";
import { toast } from "sonner";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const STORAGE_KEY = "nexuslive.liveFavorites";

type LiveFavoritesValue = {
  has: (username: string) => boolean;
  toggle: (username: string) => void;
};

const LiveFavoritesContext = React.createContext<LiveFavoritesValue>({
  has: () => false,
  toggle: () => undefined,
});

function readStored(): string[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map((item) => String(item).toLowerCase()) : [];
  } catch {
    return [];
  }
}

export function LiveFavoritesProvider({ children }: { children: React.ReactNode }) {
  const supabase = React.useMemo(() => createSupabaseBrowserClient(), []);
  const [names, setNames] = React.useState<string[]>([]);

  React.useEffect(() => {
    setNames(readStored());
    let active = true;

    (async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user || !active) return;
      const { data: favorites } = await supabase
        .from("user_favorites")
        .select("model_id")
        .eq("user_id", auth.user.id);
      const ids = (favorites ?? []).map((row) => row.model_id).filter(Boolean);
      if (!ids.length || !active) return;
      const { data: profiles } = await supabase.from("profiles").select("username").in("id", ids);
      const usernames = (profiles ?? [])
        .map((profile) => profile.username?.toLowerCase())
        .filter((username): username is string => Boolean(username));
      if (!active || usernames.length === 0) return;
      setNames((current) => {
        const next = Array.from(new Set([...current, ...usernames]));
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        return next;
      });
    })().catch(() => undefined);

    return () => {
      active = false;
    };
  }, [supabase]);

  const toggle = React.useCallback(
    (username: string) => {
      const key = username.trim().toLowerCase();
      if (!key) return;

      setNames((current) => {
        const removing = current.includes(key);
        const next = removing ? current.filter((name) => name !== key) : [...current, key];
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        toast.success(removing ? "Removed from favorites" : "Saved to favorites");

        void (async () => {
          const { data: auth } = await supabase.auth.getUser();
          if (!auth.user) return;
          const { data: profile } = await supabase
            .from("profiles")
            .select("id")
            .eq("username", username)
            .maybeSingle();
          if (!profile?.id) return;
          if (removing) {
            await supabase
              .from("user_favorites")
              .delete()
              .eq("user_id", auth.user.id)
              .eq("model_id", profile.id);
            return;
          }
          const { error } = await supabase
            .from("user_favorites")
            .insert({ user_id: auth.user.id, model_id: profile.id });
          if (error && error.code !== "23505") return;
        })().catch(() => undefined);

        return next;
      });
    },
    [supabase]
  );

  const value = React.useMemo<LiveFavoritesValue>(
    () => ({
      has: (username: string) => names.includes(username.trim().toLowerCase()),
      toggle,
    }),
    [names, toggle]
  );

  return <LiveFavoritesContext.Provider value={value}>{children}</LiveFavoritesContext.Provider>;
}

export function useLiveFavorites() {
  return React.useContext(LiveFavoritesContext);
}
