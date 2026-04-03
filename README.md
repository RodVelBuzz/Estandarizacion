# Territory Runner MVP (React Native + Firebase)

A simple mobile MVP for a **gamified running platform with territory conquest**.

## What this app includes

- Anonymous auth with Firebase Authentication
- Firestore collections for users, zones, and runs
- GPS run tracking (start/stop)
- Grid-based territory map (12x12 zones)
- Territory capture when runs pass through zones
- Multiplayer takeover logic (zones can be captured from other users)
- Leaderboard by territories owned
- Basic profile with distance + territory stats

## Tech stack

- React Native (Expo)
- Firebase (Auth + Firestore)
- `expo-location` for GPS
- `react-native-maps` for map view

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure Firebase credentials in `src/services/firebase.ts`:
   - `apiKey`
   - `authDomain`
   - `projectId`
   - `storageBucket`
   - `messagingSenderId`
   - `appId`
3. Start app:
   ```bash
   npm run start
   ```

## Firestore collections used

- `users/{userId}`
  - `displayName`, `totalDistanceMeters`, `territoriesOwned`, `runsCount`
- `zones/{zoneId}`
  - `row`, `col`, `ownerId`, `updatedAt`
- `runs/{runId}`
  - `userId`, `distanceMeters`, `durationSeconds`, `path`, `capturedZoneIds`, `createdAt`

## Notes

- The grid origin and zone sizing are set in `src/services/firebase.ts`.
- For MVP simplicity, auth is anonymous and no anti-cheat validation is added.
- First app start seeds all zones into Firestore.
