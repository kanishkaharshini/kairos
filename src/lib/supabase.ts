import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** False until the project URL and publishable key are set in .env.local; the app then stays on-device only. */
export const supabaseConfigured = Boolean(url && key);

export const supabase: SupabaseClient | null = supabaseConfigured
  ? createClient(url!, key!, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        // On web, the email confirmation link returns here with the session in the URL.
        detectSessionInUrl: Platform.OS === 'web',
      },
    })
  : null;

/**
 * Where the confirmation email's link should land. On web that's this app; on a phone,
 * the link opens in the browser and only confirms the email, after which you sign in.
 */
export function emailRedirectUrl(): string | undefined {
  if (Platform.OS === 'web' && typeof window !== 'undefined') return window.location.origin;
  return undefined;
}

// Refresh the session only while the app is in front (recommended for mobile).
if (supabase && Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
