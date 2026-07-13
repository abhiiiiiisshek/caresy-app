import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Camera,
  type CameraRef,
  GeoJSONSource,
  Layer,
  Map,
  Marker,
  type LngLat,
} from '@maplibre/maplibre-react-native';

import { TripStepper } from '@/components/TripStepper';
import { refreshRealtimeAuth, supabase } from '@/lib/supabase';
import { fetchEta, formatEta } from '@/lib/eta';
import { fetchTrip, isTerminal, type LocationPing } from '@/lib/trips';
import { useTripStatus } from '@/lib/useTripStatus';

// MapLibre uses [longitude, latitude]. Fallback center: Noida / Greater Noida.
const FALLBACK: LngLat = [77.391, 28.5355];
// Free OSM vector tiles with no API key (MapLibre's demo style). For production
// set EXPO_PUBLIC_MAP_STYLE_URL to a MapTiler/Protomaps style or self-hosted tiles.
const STYLE_URL =
  process.env.EXPO_PUBLIC_MAP_STYLE_URL ?? 'https://demotiles.maplibre.org/style.json';
const ETA_REFRESH_MS = 45_000;

export default function CustomerTripScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tripId = String(id);
  const { status } = useTripStatus(tripId);

  const [ready, setReady] = useState(false);
  const [hasFix, setHasFix] = useState(false);
  const [path, setPath] = useState<LngLat[]>([]);
  const [marker, setMarker] = useState<LngLat>(FALLBACK);
  const [lastAt, setLastAt] = useState<number | null>(null);
  const [etaSeconds, setEtaSeconds] = useState<number | null>(null);

  const cameraRef = useRef<CameraRef | null>(null);
  const lastCoordRef = useRef<{ lat: number; lng: number } | null>(null);
  const markerRef = useRef<LngLat>(FALLBACK);
  const rafRef = useRef<number | null>(null);

  // Glide the marker from its current spot to the new ping over ~500ms so it
  // moves smoothly rather than jumping (MapLibre has no AnimatedRegion).
  const glideTo = useCallback((to: LngLat) => {
    const from = markerRef.current;
    const start = Date.now();
    const duration = 500;
    if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    const step = () => {
      const t = Math.min(1, (Date.now() - start) / duration);
      const next: LngLat = [
        from[0] + (to[0] - from[0]) * t,
        from[1] + (to[1] - from[1]) * t,
      ];
      markerRef.current = next;
      setMarker(next);
      if (t < 1) rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
  }, []);

  const placeMarker = useCallback((point: LngLat) => {
    markerRef.current = point;
    setMarker(point);
  }, []);

  useEffect(() => {
    let active = true;

    // Seed the marker from the trip's last known location.
    fetchTrip(tripId)
      .then((trip) => {
        if (!active) return;
        if (trip?.last_lat != null && trip?.last_lng != null) {
          const seed: LngLat = [trip.last_lng, trip.last_lat];
          placeMarker(seed);
          setPath([seed]);
          setHasFix(true);
          lastCoordRef.current = { lat: trip.last_lat, lng: trip.last_lng };
          cameraRef.current?.easeTo({ center: seed, zoom: 14, duration: 0 });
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
          const point: LngLat = [ping.lng, ping.lat];
          glideTo(point);
          setPath((prev) => [...prev.slice(-500), point]);
          setLastAt(ping.at);
          setHasFix(true);
          lastCoordRef.current = { lat: ping.lat, lng: ping.lng };
          cameraRef.current?.easeTo({ center: point, duration: 500 });
        })
        .subscribe();
    })();

    return () => {
      active = false;
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [tripId, glideTo, placeMarker]);

  // Refresh the ETA on a timer (~45s) off the latest known position; stops once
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
        // Transient (network / routing quota); keep the previous value.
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
  const lineData: GeoJSON.Feature<GeoJSON.LineString> = {
    type: 'Feature',
    properties: {},
    geometry: { type: 'LineString', coordinates: path },
  };

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <View style={styles.mapWrap}>
        <Map style={StyleSheet.absoluteFill} mapStyle={STYLE_URL}>
          <Camera
            ref={cameraRef}
            initialViewState={{ center: FALLBACK, zoom: 12 }}
          />
          {path.length > 1 && (
            <GeoJSONSource id="trip-path" data={lineData}>
              <Layer
                id="trip-path-line"
                type="line"
                source="trip-path"
                paint={{ 'line-color': '#208AEF', 'line-width': 4 }}
                layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              />
            </GeoJSONSource>
          )}
          {hasFix && (
            <Marker lngLat={marker}>
              <View style={styles.markerOuter}>
                <View style={styles.markerInner} />
              </View>
            </Marker>
          )}
        </Map>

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
  markerOuter: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(32,138,239,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  markerInner: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#208AEF',
    borderWidth: 2,
    borderColor: '#fff',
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
