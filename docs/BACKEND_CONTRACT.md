# Backend contract (Supabase)

This app talks to a Supabase project **defined in the `caresy_phone` repo**
(`supabase/migrations/16–18`, `supabase/functions/trip-eta`). You do **not** need
that repo open to work here — this file is the self-contained contract. If the
backend changes, update this file to match.

All access is RLS-enforced: a caller only ever sees a trip/booking they
participate in. Never trust client-supplied user ids.

## Env

| Var | Purpose |
| --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Publishable/anon key |
| `EXPO_PUBLIC_MAP_STYLE_URL` | (optional) MapLibre style URL; defaults to demo tiles |

## Enums

- `trip_status`: `assigned` → `en_route_pickup` → `picked_up` → `en_route_hospital` → `arrived` → `completed`, plus `cancelled`.
- booking `status` (relevant values): `ACCEPTED`, `IN_PROGRESS` are the trackable states (a companion is assigned and a trip is expected); `COMPLETED` / `CANCELLED` / `EXPIRED` are terminal.

## Tables (via `supabase.from(...)`, RLS-gated)

**`trips`** — read: `id, booking_id, customer_user_id, companion_user_id, status, last_lat, last_lng, last_location_at, eta_seconds`.
- Live status: subscribe `postgres_changes` UPDATE on `trips`, filter `id=eq.<id>`.

**`bookings`** — read: `id, reference_code, service_type, status, customer_user_id, companion_user_id`, plus embedded `trips(id, status)` (via the `trips.booking_id` FK). Filter `status in (ACCEPTED, IN_PROGRESS)`, `deleted_at is null`.

## RPCs (`supabase.rpc(...)`)

| RPC | Args | Returns | Notes |
| --- | --- | --- | --- |
| `start_trip_for_booking` | `p_booking uuid` | `uuid` (trip id) | Only the assigned companion or an admin. Idempotent. |
| `advance_trip_status` | `p_trip uuid, p_next trip_status` | void | Only the assigned companion; legal transitions only. |
| `get_active_trip_for_user` | — | `uuid` or null | Caller's current non-terminal trip. |

## Realtime — location pings

- **Private** channel `trip:<trip_id>` (`config: { private: true }`). Call `supabase.realtime.setAuth(<jwt>)` before subscribing.
- Broadcast event **`location`**, payload `{ lat, lng, heading, speed, at }`.
- Only the assigned companion may **send** on a live trip; participants may **receive** (enforced by RLS on `realtime.messages`).
- Requires **Realtime → "Allow public access" disabled** in the Supabase dashboard.

## Edge Function

- **`trip-eta`** — `supabase.functions.invoke('trip-eta', { body: { trip_id, origin: { lat, lng } } })` → `{ eta_seconds, distance_meters }`. `origin` is the companion's latest ping. Uses OpenRouteService server-side (free-flow ETA, no live traffic). Needs the `OPENROUTESERVICE_API_KEY` secret set on the project.

## Trip lifecycle (server-driven)

Trips are created/closed automatically from the booking state machine (a DB
trigger): `ACCEPTED`/`IN_PROGRESS` + assigned companion → trip exists;
`CANCELLED`/`EXPIRED` → trip cancelled; `COMPLETED` → trip completed. The app
never has to create a trip directly, but `start_trip_for_booking` is available as
an explicit, idempotent ensure-and-fetch.
