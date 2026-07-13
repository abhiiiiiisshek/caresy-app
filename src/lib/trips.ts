// Trip domain types + RPC wrappers. Mirrors the backend in
// caresy_phone/supabase/migrations/16_TRIPS_AND_LIVE_TRACKING.sql.
import { supabase } from '@/lib/supabase';

export type TripStatus =
  | 'assigned'
  | 'en_route_pickup'
  | 'picked_up'
  | 'en_route_hospital'
  | 'arrived'
  | 'completed'
  | 'cancelled';

export const TRIP_STATUS_LABEL: Record<TripStatus, string> = {
  assigned: 'Assigned',
  en_route_pickup: 'En route to pickup',
  picked_up: 'Picked up',
  en_route_hospital: 'En route to hospital',
  arrived: 'Arrived',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

// The five journey legs shown on the customer's progress stepper (terminal
// states completed/cancelled are not steps).
export const TRIP_STEPS: TripStatus[] = [
  'assigned',
  'en_route_pickup',
  'picked_up',
  'en_route_hospital',
  'arrived',
];

// Forward-only order used to compute the companion's "next" action. `completed`
// is the terminal success state; `cancelled` is reachable from anywhere and is
// handled separately.
const ORDER: TripStatus[] = [
  'assigned',
  'en_route_pickup',
  'picked_up',
  'en_route_hospital',
  'arrived',
  'completed',
];

export function nextTripStatus(current: TripStatus): TripStatus | null {
  const i = ORDER.indexOf(current);
  if (i < 0 || i >= ORDER.length - 1) return null;
  return ORDER[i + 1];
}

// Index into TRIP_STEPS for the stepper fill. `completed` fills all steps;
// `cancelled` returns -1 (no fill).
export function stepIndex(status: TripStatus | null): number {
  if (!status) return -1;
  if (status === 'completed') return TRIP_STEPS.length - 1;
  if (status === 'cancelled') return -1;
  return TRIP_STEPS.indexOf(status);
}

export function isTerminal(status: TripStatus | null): boolean {
  return status === 'completed' || status === 'cancelled';
}

export interface Trip {
  id: string;
  booking_id: string;
  customer_user_id: string;
  companion_user_id: string;
  status: TripStatus;
  last_lat: number | null;
  last_lng: number | null;
  last_location_at: string | null;
  eta_seconds: number | null;
}

// Shape of the Broadcast 'location' event payload (companion -> customer).
export interface LocationPing {
  lat: number;
  lng: number;
  heading: number | null;
  speed: number | null;
  at: number; // ms epoch from the device
}

export async function fetchTrip(tripId: string): Promise<Trip | null> {
  const { data, error } = await supabase
    .from('trips')
    .select(
      'id, booking_id, customer_user_id, companion_user_id, status, last_lat, last_lng, last_location_at, eta_seconds',
    )
    .eq('id', tripId)
    .maybeSingle();
  if (error) throw error;
  return (data as Trip | null) ?? null;
}

// Create (or fetch, if it already exists) the trip for a booking. The backend
// RPC derives customer/companion from the booking, so no ids are passed here.
export async function startTripForBooking(bookingId: string): Promise<string> {
  const { data, error } = await supabase.rpc('start_trip_for_booking', {
    p_booking: bookingId,
  });
  if (error) throw error;
  return data as string;
}

export interface ActiveTrip {
  id: string;
  role: 'companion' | 'customer';
}

// The caller's current (non-terminal) trip, if any, with the role they play in
// it — so the app can route straight to the right screen without a typed id.
// RLS ensures only a participant's own trip comes back.
export async function fetchActiveTrip(): Promise<ActiveTrip | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from('trips')
    .select('id, companion_user_id')
    .not('status', 'in', '(completed,cancelled)')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  return {
    id: data.id,
    role: data.companion_user_id === user.id ? 'companion' : 'customer',
  };
}

// Advance the server-authoritative state machine. Only the assigned companion
// is allowed; the RPC rejects illegal/terminal transitions.
export async function advanceTripStatus(
  tripId: string,
  next: TripStatus,
): Promise<void> {
  const { error } = await supabase.rpc('advance_trip_status', {
    p_trip: tripId,
    p_next: next,
  });
  if (error) throw error;
}
