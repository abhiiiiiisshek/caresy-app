import { useEffect, useState } from 'react';

import { supabase } from '@/lib/supabase';
import { fetchTrip, type TripStatus } from '@/lib/trips';

// Loads a trip's current status and keeps it live via Postgres Changes (the
// durable, tamper-proof channel — drives the stepper on both sides).
export function useTripStatus(tripId?: string) {
  const [status, setStatus] = useState<TripStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!tripId) return;
    let active = true;

    fetchTrip(tripId)
      .then((trip) => {
        if (!active) return;
        setStatus(trip?.status ?? null);
      })
      .catch((e: unknown) => {
        if (active) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const channel = supabase
      .channel(`trip-status:${tripId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'trips', filter: `id=eq.${tripId}` },
        (payload) => {
          const row = payload.new as { status?: TripStatus };
          if (row?.status) setStatus(row.status);
        },
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [tripId]);

  return { status, setStatus, loading, error };
}
