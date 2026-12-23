import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getPublicEnvSafe } from "@/lib/env";

export function createAdminClient(): SupabaseClient | null {
  const env = getPublicEnvSafe();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!env || !serviceRoleKey) return null;

  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
