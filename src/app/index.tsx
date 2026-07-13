import { useCallback, useState } from 'react';
import { useRouter } from 'expo-router';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { supabase } from '@/lib/supabase';
import { fetchActiveTrip } from '@/lib/trips';
import { useSession } from '@/lib/useSession';

// Dev harness home screen: sign in with an email OTP (no deep links needed),
// then open a trip as either the companion or the customer. In production these
// entry points are reached from the booking flow, not typed by hand.
export default function HomeScreen() {
  const { session, loading } = useSession();

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  return session ? <TripPicker /> : <SignIn />;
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

function TripPicker() {
  const router = useRouter();
  const [tripId, setTripId] = useState('');
  const [finding, setFinding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const valid = tripId.trim().length > 0;

  const openActive = useCallback(async () => {
    setFinding(true);
    setNotice(null);
    try {
      const active = await fetchActiveTrip();
      if (!active) {
        setNotice('No active trip right now.');
        return;
      }
      const group = active.role === 'companion' ? '(companion)' : '(customer)';
      router.push(`/${group}/trip/${active.id}`);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    } finally {
      setFinding(false);
    }
  }, [router]);

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Open a trip</Text>
        <Text style={styles.subtitle}>
          Jump to your current trip, or paste a trip id to test a role.
        </Text>

        <Button label="Open my active trip" onPress={openActive} loading={finding} />
        {notice && <Text style={styles.subtitle}>{notice}</Text>}

        <View style={styles.spacer} />

        <TextInput
          style={styles.input}
          placeholder="trip uuid"
          autoCapitalize="none"
          autoCorrect={false}
          value={tripId}
          onChangeText={setTripId}
        />

        <Button
          label="Open as companion (share location)"
          disabled={!valid}
          onPress={() => router.push(`/(companion)/trip/${tripId.trim()}`)}
        />
        <Button
          label="Open as customer (watch on map)"
          variant="secondary"
          disabled={!valid}
          onPress={() => router.push(`/(customer)/trip/${tripId.trim()}`)}
        />

        <View style={styles.spacer} />
        <Button label="Sign out" variant="danger" onPress={() => supabase.auth.signOut()} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, backgroundColor: '#fff' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 24, gap: 14, flexGrow: 1, justifyContent: 'center' },
  title: { fontSize: 28, fontWeight: '700', color: '#0B1B2B' },
  subtitle: { fontSize: 15, color: '#5A6773', marginBottom: 8 },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: '#D3D8DE',
    borderRadius: 12,
    paddingHorizontal: 16,
    fontSize: 16,
    color: '#0B1B2B',
  },
  error: { color: '#E5484D' },
  spacer: { height: 24 },
});
