import { useEffect, useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MapView, { AnimatedRegion, MarkerAnimated, Polyline, type LatLng } from 'react-native-maps';

import { TripStepper } from '@/components/TripStepper';
import { refreshRealtimeAuth, supabase } from '@/lib/supabase';
import { fetchEta, formatEta } from '@/lib/eta';
import { fetchTrip, isTerminal, type LocationPing } from '@/lib/trips';
import { useTripStatus } from '@/lib/useTripStatus';

const ETA_REFRESH_MS = 45_000;

// Fallback map center (Noida / Greater Noida service area) until the first ping.
const FALLBACK: LatLng = { latitude: 28.5355, longitude: 77.391 };
const DELTA = { latitudeDelta: 0.02, longitudeDelta: 0.02 };

export default function CustomerTripScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tripId = String(id);
  const { status } = useTripStatus(tripId);

  const [ready, setReady] = useState(false);
  const [hasFix, setHasFix] = useState(false);
  const [path, setPath] = useState<LatLng[]>([]);
  const [lastAt, setLastAt] = useState<number | null>(null);
  const [etaSeconds, setEtaSeconds] = useState<number | null>(null);

  const mapRef = useRef<MapView | null>(null);
  const coordinate = useRef(
    new AnimatedRegion({ ...FALLBACK, ...DELTA }),
  ).current;
  // Latest companion position, read by the ETA refresh loop without re-subscribing.
  const lastCoordRef = useRef<{ lat: number; lng: number } | null>(null);

  // Seed the marker from the trip's last known location, then follow live pings.
  useEffect(() => {
    let active = true;

    fetchTrip(tripId)
      .then((trip) => {
        if (!active) return;
        if (trip?.last_lat != null && trip?.last_lng != null) {
          const seed = { latitude: trip.last_lat, longitude: trip.last_lng };
          coordinate.setValue({ ...seed, ...DELTA });
          setPath([seed]);
          setHasFix(true);
          lastCoordRef.current = { lat: trip.last_lat, lng: trip.last_lng };
          mapRef.current?.animateToRegion({ ...seed, ...DELTA }, 0);
        }
      })
      .finally(() => active && setReady(true));

    let channel: ReturnType<typeof supabase.channel> | null = null;
    (async () => {
      await refreshRealtimeAuth();
      channel = supabase.channel(`trip:${tripId}`, { config: { private: true } });
      channel
        .on('broadcast', { event: 'location' }, ({ payload }) => {
          const ping = payload as LocationPing;
          const point: LatLng = { latitude: ping.lat, longitude: ping.lng };
          // Glide the marker to the new point instead of snapping. The
          // react-native-maps AnimatedRegion.timing typing spuriously demands a
          // `toValue`; the coordinates ARE the target, so cast the config.
          coordinate
            .timing({
              ...point,
              ...DELTA,
              duration: 500,
              useNativeDriver: false,
            } as Parameters<typeof coordinate.timing>[0])
            .start();
          setPath((prev) => [...prev.slice(-500), point]);
          setLastAt(ping.at);
          setHasFix(true);
          lastCoordRef.current = { lat: ping.lat, lng: ping.lng };
          mapRef.current?.animateCamera({ center: point }, { duration: 500 });
        })
        .subscribe();
    })();

    return () => {
      active = false;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [tripId, coordinate]);

  // Refresh the ETA on a timer (~45s) off the latest known position. Stops once
  // the trip is terminal. Kept separate from the per-ping stream to cap cost.
  useEffect(() => {
    if (!hasFix || isTerminal(status) || status === 'arrived') {
      setEtaSeconds(null);
      return;
    }
    let active = true;
    const tick = async () => {
      const origin = lastCoordRef.current;
      if (!origin) return;
      try {
        const { eta_seconds } = await fetchEta(tripId, origin);
        if (active) setEtaSeconds(eta_seconds);
      } catch {
        // Transient (network / Routes quota); keep the previous value.
      }
    };
    void tick();
    const timer = setInterval(tick, ETA_REFRESH_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [tripId, hasFix, status]);

  const etaLabel = formatEta(etaSeconds);

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <View style={styles.mapWrap}>
        <MapView
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          initialRegion={{ ...FALLBACK, ...DELTA }}
          showsUserLocation={false}
        >
          {hasFix && <MarkerAnimated coordinate={coordinate as unknown as LatLng} title="Companion" />}
          {path.length > 1 && (
            <Polyline coordinates={path} strokeColor="#208AEF" strokeWidth={4} />
          )}
        </MapView>

        {!ready && (
          <View style={styles.mapOverlay}>
            <ActivityIndicator />
          </View>
        )}
        {ready && !hasFix && (
          <View style={styles.mapOverlay} pointerEvents="none">
            <Text style={styles.waiting}>Waiting for the companion to start sharing…</Text>
          </View>
        )}
      </View>

      <View style={styles.sheet}>
        {etaLabel && (
          <View style={styles.etaRow}>
            <Text style={styles.etaValue}>{etaLabel}</Text>
            <Text style={styles.etaCaption}>estimated arrival</Text>
          </View>
        )}
        <TripStepper status={status} />
        <Text style={styles.updated}>
          {lastAt ? `Location updated ${timeAgo(lastAt)}` : 'No live location yet'}
        </Text>
      </View>
    </SafeAreaView>
  );
}

function timeAgo(atMs: number): string {
  const s = Math.max(0, Math.round((Date.now() - atMs) / 1000));
  if (s < 5) return 'just now';
  if (s < 60) return `${s}s ago`;
  return `${Math.round(s / 60)}m ago`;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4F6F8' },
  mapWrap: { flex: 1 },
  mapOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waiting: {
    backgroundColor: 'rgba(255,255,255,0.9)',
    color: '#3A4753',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    overflow: 'hidden',
  },
  sheet: {
    backgroundColor: '#fff',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 8,
    gap: 12,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    marginTop: -20,
  },
  updated: { fontSize: 13, color: '#8A97A6', textAlign: 'center' },
  etaRow: { alignItems: 'center', gap: 2 },
  etaValue: { fontSize: 26, fontWeight: '800', color: '#0B1B2B' },
  etaCaption: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    color: '#8A97A6',
  },
});
