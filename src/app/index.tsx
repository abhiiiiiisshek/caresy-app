import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { supabase } from '@/lib/supabase';
import { fetchMyActiveJobs, type ActiveJob } from '@/lib/bookings';
import { startTripForBooking } from '@/lib/trips';
import { useSession } from '@/lib/useSession';

export default function HomeScreen() {
  const { session, loading } = useSession();

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  return session ? <Home /> : <SignIn />;
}

function SignIn() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendCode() {
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim() });
    setBusy(false);
    if (error) setError(error.message);
    else setSent(true);
  }

  async function verify() {
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token: code.trim(),
      type: 'email',
    });
    setBusy(false);
    if (error) setError(error.message);
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>Caresy</Text>
          <Text style={styles.subtitle}>Sign in to continue</Text>

          <TextInput
            style={styles.input}
            placeholder="you@example.com"
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
            value={email}
            onChangeText={setEmail}
            editable={!sent}
          />

          {sent && (
            <TextInput
              style={styles.input}
              placeholder="6-digit code"
              keyboardType="number-pad"
              value={code}
              onChangeText={setCode}
            />
          )}

          {error && <Text style={styles.error}>{error}</Text>}

          {sent ? (
            <>
              <Button label="Verify & sign in" onPress={verify} loading={busy} />
              <Button
                label="Use a different email"
                variant="secondary"
                onPress={() => {
                  setSent(false);
                  setCode('');
                }}
              />
            </>
          ) : (
            <Button
              label="Email me a code"
              onPress={sendCode}
              loading={busy}
              disabled={!email.includes('@')}
            />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Home() {
  const router = useRouter();
  const [jobs, setJobs] = useState<ActiveJob[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setJobs(await fetchMyActiveJobs());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const openJob = useCallback(
    async (job: ActiveJob) => {
      setError(null);
      if (job.role === 'companion') {
        // Ensure the trip exists (idempotent) before opening the sharing screen.
        setBusyId(job.bookingId);
        try {
          const tripId = job.tripId ?? (await startTripForBooking(job.bookingId));
          router.push(`/(companion)/trip/${tripId}`);
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
        } finally {
          setBusyId(null);
        }
      } else if (job.tripId) {
        router.push(`/(customer)/trip/${job.tripId}`);
      }
    },
    [router],
  );

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <Text style={styles.title}>Your trips</Text>
        <Text style={styles.subtitle}>Active bookings you can track or share.</Text>

        {jobs === null && !error && <ActivityIndicator style={styles.loader} />}
        {error && <Text style={styles.error}>{error}</Text>}
        {jobs !== null && jobs.length === 0 && (
          <Text style={styles.empty}>No active trips right now. Pull down to refresh.</Text>
        )}

        {jobs?.map((job) => (
          <JobCard
            key={job.bookingId}
            job={job}
            busy={busyId === job.bookingId}
            onOpen={() => openJob(job)}
          />
        ))}

        <View style={styles.spacer} />
        <Button label="Sign out" variant="danger" onPress={() => supabase.auth.signOut()} />
        <DevOpenById />
      </ScrollView>
    </SafeAreaView>
  );
}

function JobCard({
  job,
  busy,
  onOpen,
}: {
  job: ActiveJob;
  busy: boolean;
  onOpen: () => void;
}) {
  const isCompanion = job.role === 'companion';
  const canTrack = !isCompanion && !!job.tripId;
  return (
    <View style={styles.card}>
      <View style={styles.cardHeadRow}>
        <Text style={styles.cardTitle}>{job.serviceLabel}</Text>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{isCompanion ? 'Companion' : 'Customer'}</Text>
        </View>
      </View>
      {job.referenceCode && <Text style={styles.cardMeta}>#{job.referenceCode}</Text>}
      <Text style={styles.cardMeta}>Status: {job.status.replace(/_/g, ' ').toLowerCase()}</Text>

      {isCompanion ? (
        <Button label="Share your location" onPress={onOpen} loading={busy} />
      ) : canTrack ? (
        <Button label="Track live" variant="secondary" onPress={onOpen} />
      ) : (
        <Button label="Not started yet" variant="secondary" disabled onPress={() => {}} />
      )}
    </View>
  );
}

// Testing convenience while there's no in-app booking creation: open any trip by id.
function DevOpenById() {
  const router = useRouter();
  const [tripId, setTripId] = useState('');
  const valid = tripId.trim().length > 0;
  return (
    <View style={styles.devBox}>
      <Text style={styles.devLabel}>Developer — open a trip by id</Text>
      <TextInput
        style={styles.input}
        placeholder="trip uuid"
        autoCapitalize="none"
        autoCorrect={false}
        value={tripId}
        onChangeText={setTripId}
      />
      <Button
        label="Open as companion"
        disabled={!valid}
        onPress={() => router.push(`/(companion)/trip/${tripId.trim()}`)}
      />
      <Button
        label="Open as customer"
        variant="secondary"
        disabled={!valid}
        onPress={() => router.push(`/(customer)/trip/${tripId.trim()}`)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, backgroundColor: '#F4F6F8' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' },
  content: { padding: 24, gap: 14, flexGrow: 1, justifyContent: 'center', backgroundColor: '#fff' },
  listContent: { padding: 20, gap: 14 },
  loader: { marginTop: 24 },
  title: { fontSize: 28, fontWeight: '700', color: '#0B1B2B' },
  subtitle: { fontSize: 15, color: '#5A6773', marginBottom: 8 },
  empty: { fontSize: 15, color: '#8A97A6', marginTop: 24, textAlign: 'center' },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: '#D3D8DE',
    borderRadius: 12,
    paddingHorizontal: 16,
    fontSize: 16,
    color: '#0B1B2B',
    backgroundColor: '#fff',
  },
  error: { color: '#E5484D' },
  spacer: { height: 24 },
  card: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    gap: 10,
  },
  cardHeadRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { fontSize: 17, fontWeight: '700', color: '#0B1B2B', flexShrink: 1 },
  badge: { backgroundColor: '#E7F0FB', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { fontSize: 11, fontWeight: '700', color: '#208AEF', textTransform: 'uppercase' },
  cardMeta: { fontSize: 13, color: '#5A6773' },
  devBox: {
    marginTop: 32,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E7EC',
    borderStyle: 'dashed',
    gap: 10,
  },
  devLabel: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    color: '#8A97A6',
  },
});
