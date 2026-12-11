import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, AppState, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import RoadSensor from '../../../modules/road-sensor';
import { knownPotholes, loadPotholes } from '../../lib/alerts';
import { loadSettings } from '../../lib/db';
import { markFeltOne, startDrive, stopDrive } from '../../lib/driveSession';
import { DriveState, useDriveState } from '../../lib/store';
import { card, colors, eyebrow, fonts } from '../../theme';

const MPH_PER_MPS = 2.23694;
const FEET_PER_METER = 3.28084;
/** How much road the "ahead" strip covers. */
const STRIP_FEET = 500;

type IconName = keyof typeof Ionicons.glyphMap;
type LocationAccess = 'always' | 'whenInUse' | 'denied' | 'unasked';
type Readiness = { location: LocationAccess; sensor: boolean; voice: boolean };

function distanceLabel(meters: number): { value: string; unit: string } {
  const feet = meters * FEET_PER_METER;
  if (feet < 1000) return { value: String(Math.round(feet / 10) * 10), unit: 'feet' };
  return { value: (feet / 5280).toFixed(1), unit: 'miles' };
}

async function readLocationAccess(): Promise<LocationAccess> {
  const foreground = await Location.getForegroundPermissionsAsync();
  if (!foreground.granted) return foreground.canAskAgain ? 'unasked' : 'denied';
  const background = await Location.getBackgroundPermissionsAsync();
  return background.granted ? 'always' : 'whenInUse';
}

export default function DriveScreen() {
  const state = useDriveState();
  const [busy, setBusy] = useState(false);
  const [marked, setMarked] = useState(0);
  const [ready, setReady] = useState<Readiness>({ location: 'unasked', sensor: true, voice: true });

  const refreshReadiness = useCallback(() => {
    const sensor = RoadSensor.isAvailable();
    const voice = loadSettings().voice;
    readLocationAccess()
      .then((location) => setReady({ location, sensor, voice }))
      .catch(() => setReady((current) => ({ ...current, sensor, voice })));
  }, []);

  // Re-check when the tab is shown and when the driver comes back from the Settings app.
  useFocusEffect(
    useCallback(() => {
      refreshReadiness();
      const subscription = AppState.addEventListener('change', (next) => {
        if (next === 'active') refreshReadiness();
      });
      return () => subscription.remove();
    }, [refreshReadiness])
  );

  async function toggleDrive() {
    setBusy(true);
    try {
      if (state.driving) {
        await stopDrive();
      } else {
        const result = await startDrive();
        if (!result.ok) {
          Alert.alert('Could not start', result.reason);
        } else {
          setMarked(0);
          if (!result.background) {
            Alert.alert(
              'Works on screen only',
              'To keep Road working with the phone locked, set Location to "Always" for Road in the Settings app.'
            );
          }
        }
      }
    } finally {
      setBusy(false);
      refreshReadiness();
    }
  }

  function feltOne() {
    if (markFeltOne()) setMarked((count) => count + 1);
  }

  return (
    <SafeAreaView style={styles.screen} edges={state.driving ? ['top', 'bottom'] : ['top']}>
      <View style={styles.header}>
        <Text style={styles.wordmark}>road</Text>
        <View style={styles.pill}>
          <View style={[styles.dot, { backgroundColor: state.driving ? colors.ok : colors.outline }]} />
          <Text style={styles.pillText}>{state.driving ? 'Listening' : 'Off'}</Text>
        </View>
      </View>

      {state.driving ? (
        <Driving state={state} marked={marked} busy={busy} onFeltOne={feltOne} onEnd={toggleDrive} />
      ) : (
        <Ready ready={ready} dataVersion={state.dataVersion} busy={busy} onStart={toggleDrive} />
      )}
    </SafeAreaView>
  );
}

// ---- Not driving ----

function Ready({
  ready,
  dataVersion,
  busy,
  onStart,
}: {
  ready: Readiness;
  dataVersion: number;
  busy: boolean;
  onStart: () => void;
}) {
  // Reload whenever hits or the shared map change.
  const known = useMemo(() => {
    loadPotholes();
    const all = knownPotholes();
    return { total: all.length, severe: all.filter((pothole) => pothole.severity === 2).length };
  }, [dataVersion]);

  const location = LOCATION_ROW[ready.location];

  return (
    <>
      <View style={styles.hero}>
        <Text style={eyebrow}>Not driving</Text>
        <Text style={styles.headline}>Ready when you are.</Text>
        <Text style={styles.heroLine}>Start a drive and put the phone down. Road does the rest.</Text>
      </View>

      <View style={[card, styles.known]}>
        <Text style={styles.knownCount}>{known.total}</Text>
        <View style={styles.knownText}>
          <Text style={styles.knownTitle}>
            {known.total === 1 ? 'pothole known near you' : 'potholes known near you'}
          </Text>
          <Text style={styles.muted}>
            {known.total === 0 ? 'Road finds them as you drive.' : `${known.severe} severe`}
          </Text>
        </View>
      </View>

      <View style={[card, styles.checks]}>
        <Check
          icon="location-outline"
          label="Location"
          value={location.value}
          color={location.color}
          // Only the Settings app can change this once iOS has asked.
          onPress={
            ready.location === 'always' || ready.location === 'unasked'
              ? undefined
              : () => void Linking.openSettings()
          }
        />
        <Check
          icon="pulse-outline"
          label="Motion sensor"
          value={ready.sensor ? 'Ready' : 'Not available'}
          color={ready.sensor ? colors.ok : colors.severe}
        />
        <Check
          icon="volume-high-outline"
          label="Voice warnings"
          value={ready.voice ? 'On' : 'Off'}
          color={ready.voice ? colors.ok : colors.outline}
          last
        />
      </View>

      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={onStart}
        style={({ pressed }) => [styles.startButton, (pressed || busy) && styles.pressed]}>
        <Ionicons name="play" size={18} color={colors.ground} />
        <Text style={styles.startText}>Start drive</Text>
      </Pressable>
    </>
  );
}

const LOCATION_ROW: Record<LocationAccess, { value: string; color: string }> = {
  always: { value: 'Always', color: colors.ok },
  whenInUse: { value: 'On screen only', color: colors.yellow },
  denied: { value: 'Off', color: colors.severe },
  unasked: { value: 'Asked when you start', color: colors.outline },
};

function Check({
  icon,
  label,
  value,
  color,
  last,
  onPress,
}: {
  icon: IconName;
  label: string;
  value: string;
  color: string;
  last?: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${label}: ${value}`}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.check, !last && styles.checkLine, pressed && styles.pressed]}>
      <Ionicons name={icon} size={20} color={colors.textMuted} />
      <Text style={styles.checkLabel}>{label}</Text>
      <Text style={styles.checkValue}>{value}</Text>
      <View style={[styles.dot, { backgroundColor: color }]} />
      {onPress && <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />}
    </Pressable>
  );
}

// ---- Driving ----

function Driving({
  state,
  marked,
  busy,
  onFeltOne,
  onEnd,
}: {
  state: DriveState;
  marked: number;
  busy: boolean;
  onFeltOne: () => void;
  onEnd: () => void;
}) {
  const next = state.nextHazard;
  const distance = next ? distanceLabel(next.meters) : null;
  const severe = next?.pothole.severity === 2;
  const tone = severe ? colors.severe : colors.yellow;
  const mph = state.location ? Math.round(state.location.speed * MPH_PER_MPS) : 0;
  // Where the pothole sits on the strip, 0 to 1. Null when it is further than the strip shows.
  const along = next ? (next.meters * FEET_PER_METER) / STRIP_FEET : null;
  const onStrip = along !== null && along <= 1 ? along : null;

  return (
    <>
      <View style={styles.hero}>
        {next && distance ? (
          <>
            <Text style={eyebrow}>Next pothole</Text>
            <View style={styles.distanceRow}>
              <Text style={[styles.distance, { color: tone }]} numberOfLines={1} adjustsFontSizeToFit>
                {distance.value}
              </Text>
              <Text style={styles.unit}>{distance.unit}</Text>
            </View>
            <View style={styles.chipRow}>
              <View style={[styles.chip, { backgroundColor: tone }]}>
                <Text style={styles.chipText}>{severe ? 'Severe' : 'Moderate'}</Text>
              </View>
              <Text style={styles.chipNote}>
                {next.pothole.hitCount} {next.pothole.hitCount === 1 ? 'hit' : 'hits'} recorded
              </Text>
            </View>
          </>
        ) : (
          <>
            <Text style={eyebrow}>Road ahead</Text>
            <Text style={styles.clear}>Clear</Text>
            <Text style={styles.chipNote}>No known potholes in front of you.</Text>
          </>
        )}

        <View style={[card, styles.strip]} accessible={false} importantForAccessibility="no-hide-descendants">
          <View style={styles.stripLabels}>
            <Text style={styles.muted}>Ahead of you</Text>
            <Text style={styles.muted}>{STRIP_FEET} ft</Text>
          </View>
          <View style={styles.track}>
            <View style={styles.trackLine} />
            {onStrip !== null && (
              <View style={[styles.trackLine, styles.trackFill, { width: `${onStrip * 100}%` }]} />
            )}
            <View style={styles.trackYou} />
            {onStrip !== null && (
              <View style={[styles.trackHazardSlot, { left: `${onStrip * 100}%` }]}>
                <View style={[styles.trackHazard, { borderColor: tone }]}>
                  <View style={[styles.trackHazardCore, { backgroundColor: tone }]} />
                </View>
              </View>
            )}
          </View>
        </View>
      </View>

      <View style={styles.stats}>
        <Stat value={String(state.tripHits)} label="Hits flagged" />
        <Stat value={String(marked)} label="You felt" />
        <Stat value={String(mph)} label="mph" />
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={onFeltOne}
        style={({ pressed }) => [styles.feltButton, pressed && styles.pressed]}>
        <Ionicons name="pulse" size={24} color={colors.you} />
        <Text style={styles.feltText}>I felt one</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={onEnd}
        style={({ pressed }) => [styles.endButton, (pressed || busy) && styles.pressed]}>
        <View style={styles.endSquare} />
        <Text style={styles.endText}>End drive</Text>
      </Pressable>
    </>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={[card, styles.stat]}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.ground, paddingHorizontal: 20, paddingBottom: 16, gap: 20 },
  pressed: { opacity: 0.7 },
  muted: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 13 },

  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8 },
  wordmark: { color: colors.text, fontFamily: fonts.display, fontSize: 30, letterSpacing: 0.5 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  pillText: { color: colors.textSoft, fontFamily: fonts.medium, fontSize: 14 },

  hero: { flex: 1, justifyContent: 'center', gap: 12 },
  headline: { color: colors.text, fontFamily: fonts.display, fontSize: 44, lineHeight: 46 },
  heroLine: { color: colors.textSoft, fontFamily: fonts.body, fontSize: 17, lineHeight: 24 },

  known: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 14, paddingHorizontal: 16 },
  knownCount: {
    color: colors.yellow,
    fontFamily: fonts.display,
    fontSize: 44,
    lineHeight: 46,
    fontVariant: ['tabular-nums'],
  },
  knownText: { flex: 1, gap: 2 },
  knownTitle: { color: colors.text, fontFamily: fonts.medium, fontSize: 16 },

  checks: { paddingHorizontal: 16 },
  check: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  checkLine: { borderBottomWidth: 1, borderBottomColor: colors.line },
  checkLabel: { flex: 1, color: colors.text, fontFamily: fonts.body, fontSize: 15 },
  checkValue: { color: colors.textSoft, fontFamily: fonts.body, fontSize: 14 },

  startButton: {
    height: 64,
    borderRadius: 18,
    backgroundColor: colors.yellow,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  startText: { color: colors.ground, fontFamily: fonts.semibold, fontSize: 18 },

  distanceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  distance: {
    flexShrink: 1,
    fontFamily: fonts.display,
    fontSize: 168,
    lineHeight: 168,
    fontVariant: ['tabular-nums'],
  },
  unit: { color: colors.text, fontFamily: fonts.semibold, fontSize: 28 },
  clear: { color: colors.text, fontFamily: fonts.display, fontSize: 112, lineHeight: 116 },
  chipRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  chip: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999 },
  chipText: { color: colors.ground, fontFamily: fonts.semibold, fontSize: 13 },
  chipNote: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 15 },

  strip: { marginTop: 10, padding: 16, gap: 16 },
  stripLabels: { flexDirection: 'row', justifyContent: 'space-between' },
  track: { height: 20, justifyContent: 'center' },
  trackLine: { position: 'absolute', left: 0, right: 0, height: 6, borderRadius: 3, backgroundColor: colors.line },
  trackFill: { right: undefined, backgroundColor: colors.outline },
  trackYou: {
    position: 'absolute',
    left: 0,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.you,
    borderWidth: 3,
    borderColor: colors.text,
  },
  // Zero-width slot at the pothole's position, so the marker centres on it.
  trackHazardSlot: { position: 'absolute', width: 0, alignItems: 'center' },
  trackHazard: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    padding: 3,
    backgroundColor: colors.surface,
  },
  trackHazardCore: { flex: 1, borderRadius: 8 },

  stats: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14 },
  statValue: {
    color: colors.text,
    fontFamily: fonts.display,
    fontSize: 32,
    lineHeight: 36,
    fontVariant: ['tabular-nums'],
  },
  statLabel: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 12, marginTop: 2 },

  feltButton: {
    height: 76,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.outline,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  feltText: { color: colors.text, fontFamily: fonts.semibold, fontSize: 20 },
  endButton: {
    height: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  endSquare: { width: 12, height: 12, borderRadius: 3, backgroundColor: colors.severe },
  endText: { color: colors.severe, fontFamily: fonts.semibold, fontSize: 16 },
});
