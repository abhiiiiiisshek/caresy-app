import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import * as Location from 'expo-location';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { RealtimeChannel } from '@supabase/supabase-js';

import { Button } from '@/components/Button';
import { TripStepper } from '@/components/TripStepper';
import { refreshRealtimeAuth, supabase } from '@/lib/supabase';
import {
  advanceTripStatus,
  isTerminal,
  nextTripStatus,
  TRIP_STATUS_LABEL,
  type LocationPing,
} from '@/lib/trips';
import { useTripStatus } from '@/lib/useTripStatus';

type Perm = 'unknown' | 'granted' | 'denied';

export default function CompanionTripScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tripId = String(id);
  const { status, loading } = useTripStatus(tripId);

  const [perm, setPerm] = useState<Perm>('unknown');
  const [sharing, setSharing] = useState(false);
  const [lastPing, setLastPing] = useState<LocationPing | null>(null);
  const [advancing, setAdvancing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const watcherRef = useRef<Location.LocationSubscription | null>(null);

  const stopSharing = useCallback(() => {
    watcherRef.current?.remove();
    watcherRef.current = null;
    if (channelRef.current) {
      void supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }
    setSharing(false);
  }, []);

  const startSharing = useCallback(async () => {
    setError(null);
    const { status: permStatus } = await Location.requestForegroundPermissionsAsync();
    if (permStatus !== 'granted') {
      setPerm('denied');
      return; // App stays usable; UI offers a link to Settings.
    }
    setPerm('granted');

    // Private channel: only the assigned companion may broadcast (enforced by
    // RLS on realtime.messages). Refresh the JWT first so the join authorizes.
    await refreshRealtimeAuth();
    const channel = supabase.channel(`trip:${tripId}`, {
      config: { private: true, broadcast: { self: false } },
    });
    await channel.subscribe();
    channelRef.current = channel;

    watcherRef.current = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.High, // ~10m
        timeInterval: 4000, // ~4s
        distanceInterval: 15, // OR every 15m moved (reliable throttle on Android)
      },
      (loc) => {
        const ping: LocationPing = {
          lat: loc.coords.latitude,
          lng: loc.coords.longitude,
          heading: loc.coords.heading ?? null,
          speed: loc.coords.speed ?? null,
          at: loc.timestamp,
        };
        setLastPing(ping);
        // Fire-and-forget Broadcast — nothing is written to the DB per ping.
        void channelRef.current?.send({ type: 'broadcast', event: 'location', payload: ping });
      },
    );
    setSharing(true);
  }, [tripId]);

  // Stop broadcasting once the trip reaches a terminal / arrived state, and
  // always clean up on unmount (leaked channels are the #1 cause of hitting
  // connection limits).
  useEffect(() => {
    if (status === 'arrived' || isTerminal(status)) stopSharing();
  }, [status, stopSharing]);

  useEffect(() => stopSharing, [stopSharing]);

  const next = status ? nextTripStatus(status) : null;

  async function advance(to: NonNullable<typeof next>) {
    setAdvancing(true);
    setError(null);
    try {
      await advanceTripStatus(tripId, to);
      // status refreshes via the Postgres Changes subscription in useTripStatus.
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setAdvancing(false);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <TripStepper status={status} />

        <View style={styles.card}>
          <Text style={styles.cardLabel}>Location sharing</Text>
          {perm === 'denied' ? (
            <>
              <Text style={styles.body}>
                Location permission is off, so the customer can&apos;t see you. You can still use
                the app and update trip status.
              </Text>
              <Button
                label="Open Settings"
                variant="secondary"
                onPress={() => Linking.openSettings()}
              />
            </>
          ) : sharing ? (
            <>
              <Text style={styles.live}>● Sharing live location</Text>
              {lastPing && (
                <Text style={styles.mono}>
                  {lastPing.lat.toFixed(5)}, {lastPing.lng.toFixed(5)}
                  {lastPing.speed != null && lastPing.speed >= 0
                    ? `  ·  ${Math.round(lastPing.speed * 3.6)} km/h`
                    : ''}
                </Text>
              )}
              <Button label="Stop sharing" variant="danger" onPress={stopSharing} />
            </>
          ) : (
            <>
              <Text style={styles.body}>
                Share your live location so the customer can watch you approach during the trip.
              </Text>
              <Button
                label="Start sharing location"
                onPress={startSharing}
                disabled={isTerminal(status)}
              />
            </>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardLabel}>Trip status</Text>
          <Text style={styles.statusNow}>
            {loading ? 'Loading…' : status ? TRIP_STATUS_LABEL[status] : 'Unknown'}
          </Text>
          {next && (
            <Button
              label={`Mark: ${TRIP_STATUS_LABEL[next]}`}
              onPress={() => advance(next)}
              loading={advancing}
            />
          )}
          {status && !isTerminal(status) && (
            <Button
              label="Cancel trip"
              variant="danger"
              onPress={() => advance('cancelled')}
              loading={advancing}
            />
          )}
        </View>

        {error && <Text style={styles.error}>{error}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4F6F8' },
  content: { padding: 16, gap: 16 },
  card: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  cardLabel: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    color: '#8A97A6',
  },
  body: { fontSize: 15, color: '#3A4753', lineHeight: 21 },
  statusNow: { fontSize: 22, fontWeight: '700', color: '#0B1B2B' },
  live: { color: '#2FA84F', fontWeight: '700' },
  mono: { fontFamily: 'monospace', color: '#3A4753' },
  error: { color: '#E5484D', paddingHorizontal: 4 },
});
