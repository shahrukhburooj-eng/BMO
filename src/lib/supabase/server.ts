import { cache } from "react";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Profile } from "@/types/database";
import { isSupabaseConfigured } from "./config";

export const createClient = cache(async () => {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(
          cookiesToSet: Array<{
            name: string;
            value: string;
            options?: Record<string, unknown>;
          }>
        ) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Called from a Server Component where setting cookies is a no-op
          }
        },
      },
    }
  );
});

export const getAuthUser = cache(async () => {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user ?? null;
});

// Short-lived in-memory profile cache (30s TTL) across warm serverless invocations
// Eliminates redundant profiles+roles+departments DB roundtrips on rapid clicks & API calls
const profileCache = new Map<string, { profile: Profile; expiresAt: number }>();
const PROFILE_TTL_MS = 30_000;

export const getCurrentProfile = cache(async (): Promise<Profile | null> => {
  if (!isSupabaseConfigured()) return null;
  const user = await getAuthUser();
  if (!user) return null;

  const cached = profileCache.get(user.id);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.profile;
  }

  const supabase = await createClient();
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("*, role:roles(*), department:departments(*)")
    .eq("id", user.id)
    .eq("status", "active")
    .maybeSingle();

  if (error) {
    console.error("[getCurrentProfile] Supabase error:", error.message);
  }

  if (profile) {
    profileCache.set(user.id, {
      profile: profile as Profile,
      expiresAt: Date.now() + PROFILE_TTL_MS,
    });
  }

  return (profile as Profile | null) ?? null;
});
