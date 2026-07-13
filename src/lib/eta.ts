import { supabase } from '@/lib/supabase';

export interface EtaResult {
  eta_seconds: number | null;
  distance_meters: number | null;
}

// Calls the `trip-eta` Edge Function, which looks up the trip's destination
// server-side and asks Google Routes for a traffic-aware ETA. `origin` is the
// companion's latest position (from the last Broadcast ping). Refresh this
// roughly every 45s rather than per ping to control cost.
export async function fetchEta(
  tripId: string,
  origin: { lat: number; lng: number },
): Promise<EtaResult> {
  const { data, error } = await supabase.functions.invoke<EtaResult>('trip-eta', {
    body: { trip_id: tripId, origin },
  });
  if (error) throw error;
  return data ?? { eta_seconds: null, distance_meters: null };
}

export function formatEta(seconds: number | null): string | null {
  if (seconds == null || !Number.isFinite(seconds)) return null;
  const mins = Math.max(1, Math.round(seconds / 60));
  return mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)}h ${mins % 60}m`;
}
