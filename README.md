# Road

Warns drivers about potholes ahead, and finds new ones by feeling the jolt through the phone.
This is the test build: iPhone only, one driver, works with or without a backend.

## Where things are

```
app.json                     App name, permissions, background modes
eas.json                     Build profiles (development, preview, production)
.env.example                 Supabase values. Optional for the first test
supabase/schema.sql          Tables, the merge trigger and the nearby function

modules/road-sensor/         Native module (Swift). The part Expo cannot do alone
  ios/RoadSensorEngine.swift   GPS session + motion sensor + jolt detection
  ios/RoadSensorModule.swift   The functions and events JavaScript can use
  src/                         TypeScript types for the module

src/app/                     Screens (Expo Router)
  (tabs)/index.tsx             Drive: readiness check, next pothole, start and end, "I felt one"
  (tabs)/map.tsx               Map of potholes and the spots you marked
  (tabs)/settings.tsx          Voice, warning distance, sensitivity, link to Diagnostics
  diagnostics.tsx              Test tools: counts, recent hits, sync, raw recording

src/theme.ts                 Colours, fonts and the shared card style

src/lib/
  config.ts                    Every number worth tuning
  driveSession.ts              Starts and stops a drive, connects everything
  alerts.ts                    Finds the next pothole ahead and speaks the warning
  db.ts                        On-phone storage (hits, potholes, settings)
  sync.ts                      Upload hits, fetch the shared map
  geo.ts                       Distance and direction maths
  store.ts                     Live state the screens read
```

## How a drive works

1. `startDrive()` asks for location permission, then starts the native module.
2. The native module runs a GPS session, which keeps the app alive when the phone is locked,
   and reads the motion sensor 50 times a second.
3. A sharp vertical spike at speed becomes a hit, pinned to where the car was.
4. Hits are saved on the phone, grouped into potholes, and uploaded if a backend is set up.
5. On every GPS update, `alerts.ts` looks for a pothole ahead and speaks once per pothole per trip.

## Run it

```
npm install
cp .env.example .env          # leave empty to run on the phone only
```

The iOS bundle identifier is set in `app.json`. It cannot change once the app exists in App Store Connect.

Development build on your iPhone (needs a Mac with Xcode, phone plugged in):

```
npx expo run:ios --device
```

Or build in the cloud:

```
npx eas-cli@latest build --profile development --platform ios
npm start
```

TestFlight:

```
npx eas-cli@latest build --profile production --platform ios --auto-submit
```

This cannot run in Expo Go, because of the native module.

## Backend (optional for day one)

1. Create a Supabase project.
2. Run `supabase/schema.sql` in the SQL editor.
3. Put the project URL and anon key in `.env`, then rebuild.

Without it, hits stay on the phone and warnings come from your own hits.

## First test drive

1. Settings: leave "Record raw sensor data" on.
2. Drive tab: Start drive. Allow location, and choose "Always" when asked.
3. Lock the phone and put it somewhere it cannot slide.
4. Drive a bad road. Tap "I felt one" each time you feel a real pothole (screen on for that pass).
5. Drive the same road again. You should hear a warning before each pothole from the first pass.
6. Drive a smooth road as a control.
7. Debug tab: compare "Flagged" with "You felt", then Share recording to keep the raw data.

Pass: hits appear where you felt them, the smooth road stays quiet, and the phone warns you
on the second pass while locked.

## What has and has not been checked

Checked: TypeScript type-check, JavaScript bundle for iOS, the generated Info.plist
(background modes and permission text), and that the native module is picked up by autolinking.

Not checked: the Swift code has never been compiled or run. It was written without access to
Xcode, so expect to fix a few compile errors on the first build. Three things can only be
answered on a real drive:

- whether iOS keeps delivering motion readings for a whole locked drive
- whether spoken warnings play while the phone is locked (if not, add a local notification with sound)
- whether the starting detection numbers in `src/lib/config.ts` suit your car

## Not built yet

Android, starting a drive automatically, area notifications, the nightly clean-up job,
patched detection, camera detection, onboarding, and the designed UI from the canvas.
