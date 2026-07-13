# Caresy — mobile app

Expo (SDK 57 / React Native 0.86) client for **companions** and **customers**,
built around real-time trip location tracking. It shares **one Supabase project**
with the web portals in [`caresy_phone`](https://github.com/abhiiiiiisshek/caresy_phone);
the trip backend (tables, RLS, Realtime authorization, RPCs) is defined in
`caresy_phone/supabase/migrations/16_TRIPS_AND_LIVE_TRACKING.sql`.

**New developer? Start here:**
[caresy_phone/docs/DEV_ONBOARDING.md](https://github.com/abhiiiiiisshek/caresy_phone/blob/claude/new-session-t5fgt2/docs/DEV_ONBOARDING.md)
— what this is, how to import & run both repos, do's/don'ts, and next steps.

**Backend contract (self-contained, no other repo needed):**
[`docs/BACKEND_CONTRACT.md`](docs/BACKEND_CONTRACT.md) — tables, RPCs, Realtime
channel, and the ETA function this app depends on.

**Full picture — status, setup checklist, next steps & vision:**
`caresy_phone/docs/LIVE_TRACKING_HANDOFF.md`.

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
- The customer renders a **MapLibre** map (OSM tiles, no Google), gliding a
  `Marker` to each ping and drawing the traveled path as a `GeoJSONSource` line.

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

**Requires a development build, not Expo Go** — MapLibre and `expo-location`
need native modules:

```bash
npx expo run:ios      # or run:android (needs Xcode / Android SDK)
```

### Maps (MapLibre — no Google)

The map uses **MapLibre** with OpenStreetMap tiles, so there's no Google Maps
dependency or API key on either platform. By default it loads MapLibre's
no-key demo style; for production set `EXPO_PUBLIC_MAP_STYLE_URL` to a
MapTiler/Protomaps style (or self-hosted tiles) in `.env`.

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
