// Supabase client for the Caresy Expo app.
//
// Shares the SAME Supabase project as the web portals (see caresy_phone). The
// user authenticates once per client but it is the same account + JWT identity,
// so RLS permissions are identical everywhere.
import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  // Surfaces a clear error in dev instead of a cryptic network failure later.
  throw new Error(
    'Missing EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY. ' +
      'Copy .env.example to .env and fill in your Supabase project values.',
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    // The app parses auth callbacks itself (deep links), so don't let supabase-js
    // try to read them from a URL — there is no window.location on native.
    detectSessionInUrl: false,
  },
});

// Point Realtime at the current user's JWT so PRIVATE channels authorize against
// the realtime.messages RLS policies. Call after sign-in and before subscribing.
export async function refreshRealtimeAuth() {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  supabase.realtime.setAuth(session?.access_token ?? null);
}
