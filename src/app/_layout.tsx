import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Stack>
        <Stack.Screen name="index" options={{ title: 'Caresy' }} />
        <Stack.Screen
          name="(companion)/trip/[id]"
          options={{ title: 'Companion — Trip' }}
        />
        <Stack.Screen name="(customer)/trip/[id]" options={{ title: 'Live Trip' }} />
      </Stack>
    </SafeAreaProvider>
  );
}
