# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v57.0.0/ before
writing any code. This app is Expo SDK 57 / React Native 0.86 / expo-router
(file-based routing under `src/app`).

## Caresy app

The companion + customer live-tracking client. Shares ONE Supabase project with
the web portals (repo: caresy_phone). The backend surface this app depends on
(tables, RPCs, Realtime channel, ETA function) is captured self-contained in
`docs/BACKEND_CONTRACT.md` — you do NOT need the caresy_phone repo open to work
here. The backend itself lives in
`caresy_phone/supabase/migrations/16_TRIPS_AND_LIVE_TRACKING.sql`.

- Location pings go over Supabase Realtime **Broadcast** on a private channel
  `trip:<id>` — never per-ping DB writes.
- Trip status is server-authoritative (`advance_trip_status` RPC) and read live
  via Postgres Changes.
- All access is enforced by RLS; never trust client-supplied user ids.
