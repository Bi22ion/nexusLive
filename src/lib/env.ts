import { z } from "zod";

const PublicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(10),
});

export function getPublicEnv() {
  const parsed = PublicEnvSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });

  if (!parsed.success) {
    // Keep runtime error readable during early bootstrapping.
    throw new Error(
      `Missing/invalid public env vars: ${parsed.error.issues
        .map((i) => i.path.join("."))
        .join(", ")}`
    );
  }

  return parsed.data;
}

export function getPublicEnvSafe() {
  const parsed = PublicEnvSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
  return parsed.success ? parsed.data : null;
}

const DEFAULT_FEED_API_BASE = "https://go.whitetrafsa.com";

/** Server-side live feed settings. Not prefixed for the browser bundle. */
export function getFeedEnv() {
  const configured = process.env.STRIPCASH_API_BASE || DEFAULT_FEED_API_BASE;
  const apiBase = configured.replace(/\/+$/, "").replace(/\/api$/i, "");
  const userId = process.env.STRIPCASH_USER_ID || "";
  return { apiBase, userId };
}

