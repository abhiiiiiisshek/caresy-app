# Caresy — mobile app

Expo (SDK 57 / React Native 0.86) client for **companions** and **customers**,
built around real-time trip location tracking. It shares **one Supabase project**
with the web portals in [`caresy_phone`](https://github.com/abhiiiiiisshek/caresy_phone);
the trip backend (tables, RLS, Realtime authorization, RPCs) is defined in
`caresy_phone/supabase/migrations/16_TRIPS_AND_LIVE_TRACKING.sql`.

## What's here

```
src/
  app/
    _layout.tsx                 Root stack + SafeAreaProvider
    index.tsx                   Dev harness: email-OTP sign-in → open a trip by id
    (companion)/trip/[id].tsx   Foreground location → Broadcast pings + status controls
    (customer)/trip/[id].tsx    Map with animated marker + polyline + live stepper
  components/  Button, TripStepper
  lib/        supabase client, trip types/RPC wrappers, session + status hooks
```

### How tracking works

- **Location pings → Realtime Broadcast** on a private channel `trip:<id>`.
  Fire-and-forget, **zero DB writes per ping**; only the assigned companion may
  send (RLS on `realtime.messages`).
- **Trip status → Postgres Changes.** Server-authoritative via the
  `advance_trip_status` RPC; drives the tamper-proof stepper on both screens.
- The customer animates a `MarkerAnimated` (react-native-maps `AnimatedRegion`)
  and draws the traveled path with a `Polyline`.

Only **foreground / "When In Use"** location is used — the companion has the app
open during the trip. This sidesteps the strictest store-review paths. If the
user declines location on the companion device, the app stays usable and offers
a link to Settings.

## Setup

```bash
npm install
cp .env.example .env      # fill in EXPO_PUBLIC_SUPABASE_URL / _ANON_KEY
npx expo start
```

**Requires a development build, not Expo Go** — `react-native-maps` and
`expo-location` need native modules:

```bash
npx expo run:ios      # or run:android (needs Xcode / Android SDK)
```

### Google Maps on Android

The default Android map provider is Google Maps and needs an API key. Put yours
in `app.json` at `expo.android.config.googleMaps.apiKey` (left blank here). iOS
uses Apple Maps and needs no key.

### Supabase dashboard

Ensure the `16_TRIPS_AND_LIVE_TRACKING.sql` migration has been run and, in
**Realtime → Settings, "Allow public access" is disabled** so the private
`trip:<id>` channel policies are enforced.

## Testing the loop end to end

1. Create a trip: an assigned companion (or admin) calls the
   `start_trip_for_booking(booking_id)` RPC; it returns the trip id.
2. Sign in on two devices (companion + customer), open the same trip id in each.
3. Companion taps **Start sharing location**; the customer sees the marker move
   and the stepper advance as the companion taps through the statuses.
