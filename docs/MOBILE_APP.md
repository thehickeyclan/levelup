# Guild iPhone app (Expo)

Parent-first native app for booking privates, realtime alerts, inbox, and Guild Market.

## Location

- App: [`apps/mobile`](../apps/mobile)
- Bundle ID: `com.wrestlingguild.app`
- Scheme: `guild://`

## Backend pieces (this repo)

| Piece | Path |
|-------|------|
| Bearer JWT on API clients | [`lib/supabase/server.ts`](../lib/supabase/server.ts) |
| Push token register | `POST/DELETE /api/devices/push-token` |
| Expo push on notify | [`lib/expo-push.ts`](../lib/expo-push.ts) + [`lib/notifications.ts`](../lib/notifications.ts) |
| Parent coaches / bookings | `/api/mobile/coaches`, `/api/mobile/bookings` |
| Token table | `supabase/migrations/20260731120000_user_push_tokens.sql` |
| Notifications realtime | `supabase/migrations/20260731130000_notifications_realtime.sql` |
| Universal links | [`public/.well-known/apple-app-site-association`](../public/.well-known/apple-app-site-association) |

Apply both migrations on Supabase before testing push/realtime.

## Local setup

```bash
cd apps/mobile
cp .env.example .env
# Fill EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY, EXPO_PUBLIC_API_URL
npm start
# press i for iOS simulator (push requires a physical device)
```

Send `x-tenant-slug: guild` is automatic from the app API client. Point `EXPO_PUBLIC_API_URL` at production or a tunnel to local Next (`http://localhost:3000` on simulator).

## TestFlight / EAS

1. Apple Developer Program membership + App Store Connect app for `com.wrestlingguild.app`.
2. Install EAS CLI: `npm i -g eas-cli` and `eas login`.
3. In `apps/mobile`: `eas init` — replace `REPLACE_WITH_EAS_PROJECT_ID` in `app.json`.
4. Follow the storefront link release gate below before changing the Apple association or its server fallback.
5. Build internal TestFlight: `npm run eas:build:ios` (preview profile) or `eas build --platform ios --profile production`.
6. Submit: `eas submit --platform ios --latest`.
7. Invite 5–10 wrestling parents; verify push on booking confirmed + new message.

### Push checklist

- Physical iPhone (not simulator) for APNs
- Notification permission granted in Account → Enable push alerts
- Row in `user_push_tokens` for the user
- Trigger any `createNotification` (e.g. market offer / booking) and confirm device alert

## Phases

1. **Done in repo:** scaffold, auth, Find / Bookings / Inbox / Alerts / Market browse, push + realtime plumbing.
2. **Checkout:** booking still opens mobile web Stripe Checkout; Payment Sheet later.
3. **Coach app:** same binary, role-based home (Phase 3).

### Storefront link release gate (December 29, 2026)

Read-only inspection of the signed entitlements in [Guild iOS build 73](https://expo.dev/accounts/wrestling-guild/projects/guild-wrestling/builds/cca567e8-de78-4f70-98f5-fe014bc72143) verified team `S2Z5D78NTV`, application identifier `S2Z5D78NTV.com.wrestlingguild.app` and both Guild web domains. That build predates the storefront router. Keep the web association unchanged during this source-only review. Replacing TEAMID alone would send broad /market/* traffic to older installed apps without matching routes.

- Test a signed candidate containing the router on a physical iPhone with disposable sellers. Start with the app terminated, then repeat while it is running. Tap links in Notes. Check the canonical ID, a current name, a retired name, a removed name and an offline short link. Confirm the exact seller ID, safe Market fallback, Back navigation and unchanged non-storefront links. Use an isolated associated test domain and test backend for name resolution. Never enable production handles for QA.
- Before enabling Universal Links, verify supported build coverage and narrow the paths to tested routes. Verify both association responses directly over HTTPS, with HTTP 200 JSON and no redirect, including Apple's cached association. The www response still has a placeholder and the bare host redirected during this review. Coordinate the static file and server fallback together.
- Record device, iOS version, build number, association version and cold/warm results before sign-off. The Expo route map and unsigned export cannot verify OS handoff. Reverting the source patch requires a replacement build for installed apps. Web association caches can outlast a rollback.
