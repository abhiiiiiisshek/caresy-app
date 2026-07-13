// Reads the caller's active bookings (as customer AND/OR companion) so the home
// screen can offer real entry points into a trip. RLS returns only bookings the
// caller participates in; the embedded trip (if any) comes from the
// trips.booking_id FK and is likewise RLS-gated.
import { supabase } from '@/lib/supabase';
import type { TripStatus } from '@/lib/trips';

export type BookingStatus =
  | 'DRAFT'
  | 'PENDING'
  | 'ASSIGNED'
  | 'ACCEPTED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'EXPIRED';

// Booking states where a companion is assigned and a live trip is expected.
const TRACKABLE: BookingStatus[] = ['ACCEPTED', 'IN_PROGRESS'];

export interface ActiveJob {
  bookingId: string;
  referenceCode: string | null;
  serviceType: string;
  serviceLabel: string;
  status: BookingStatus;
  role: 'companion' | 'customer';
  tripId: string | null;
}

interface BookingRow {
  id: string;
  reference_code: string | null;
  service_type: string;
  status: BookingStatus;
  customer_user_id: string;
  companion_user_id: string | null;
  trips: { id: string; status: TripStatus }[] | null;
}

// "HOSPITAL_COMPANION" -> "Hospital companion"
export function serviceLabel(serviceType: string): string {
  const s = serviceType.replace(/_/g, ' ').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export async function fetchMyActiveJobs(): Promise<ActiveJob[]> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from('bookings')
    .select(
      'id, reference_code, service_type, status, customer_user_id, companion_user_id, trips(id, status)',
    )
    .in('status', TRACKABLE)
    .is('deleted_at', null)
    .order('created_at', { ascending: false });
  if (error) throw error;

  return ((data ?? []) as BookingRow[]).map((b) => {
    const live = (b.trips ?? []).find(
      (t) => t.status !== 'completed' && t.status !== 'cancelled',
    );
    return {
      bookingId: b.id,
      referenceCode: b.reference_code,
      serviceType: b.service_type,
      serviceLabel: serviceLabel(b.service_type),
      status: b.status,
      role: b.companion_user_id === user.id ? 'companion' : 'customer',
      tripId: (live ?? b.trips?.[0])?.id ?? null,
    };
  });
}
