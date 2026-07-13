import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';

import { refreshRealtimeAuth, supabase } from '@/lib/supabase';

// Tracks the current auth session and keeps Realtime's JWT in sync so private
// channels keep authorizing across token refreshes.
export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
      void refreshRealtimeAuth();
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      void refreshRealtimeAuth();
    });

    return () => subscription.unsubscribe();
  }, []);

  return { session, loading };
}
