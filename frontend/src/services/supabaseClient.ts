import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Public Supabase URL and Publishable Key (protected by Postgres Row Level Security).
// Can be overridden via VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.
export const SUPABASE_PROJECT_URL = (
  import.meta.env.VITE_SUPABASE_URL ?? 'https://sngjjkbmrprnngqbtyec.supabase.co'
).trim();

const SUPABASE_PUBLISHABLE_KEY = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  import.meta.env.VITE_SUPABASE_ANON_KEY ??
  'sb_publishable_kpTfCUb6-uUGuQGSMVsPqg_bKwj7BZo'
).trim();

export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_PROJECT_URL && SUPABASE_PUBLISHABLE_KEY);
}

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (!cachedClient) {
    cachedClient = createClient(SUPABASE_PROJECT_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return cachedClient;
}
