import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, Share, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import RoadSensor from '../../modules/road-sensor';
import { loadPotholes } from '../lib/alerts';
import {
  clearAllData,
  listHits,
  listPotholes,
  loadSettings,
  pendingHits,
  rebuildLocalPotholes,
  saveSettings,
} from '../lib/db';
import { getState, setState, useDriveState } from '../lib/store';
import { supabase } from '../lib/supabase';
import { refreshNearby, uploadPendingHits } from '../lib/sync';
import { Hit } from '../lib/types';
import { colors, fonts } from '../theme';

const MPH_PER_MPS = 2.23694;

// A test-only screen, opened from Settings. TestFlight builds show no logs, so this is how you see what the app did.
export default function DiagnosticsScreen() {
  const state = useDriveState();
  const [message, setMessage] = useState('');
  const [recordRaw, setRecordRaw] = useState(() => loadSettings().recordRaw);

  function toggleRecordRaw(next: boolean) {
    setRecordRaw(next);
    saveSettings({ ...loadSettings(), recordRaw: next });
  }

  const hits = useMemo(() => listHits(200), [state.dataVersion]);
  const potholeCount = useMemo(() => listPotholes().length, [state.dataVersion]);
  const waiting = useMemo(() => pendingHits().length, [state.dataVersion]);
  const flagged = hits.filter((hit) => hit.kind === 'hit').length;
  const felt = hits.filter((hit) => hit.kind === 'truth').length;

  const bump = () => setState({ dataVersion: getState().dataVersion + 1 });

  async function syncNow() {
    if (!supabase) {
      setMessage('No backend yet. Add the two Supabase values to .env and rebuild.');
      return;
    }
    try {
      const sent = await uploadPendingHits();
      const location = getState().location;
      const fetched = location ? await refreshNearby(location.lat, location.lng) : 0;
      loadPotholes();
      bump();
      setMessage(`Sent ${sent} hits. Fetched ${fetched} shared potholes.`);
    } catch (error) {
      setMessage(`Sync failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async function shareRecording() {
    const path = RoadSensor.recordingPath();
    if (!path) {
      setMessage('No recording yet. Turn on "Record raw sensor data" and do a drive.');
      return;
    }
    await Share.share({ url: `file://${path}` });
  }

  function clearData() {
    Alert.alert('Delete all hits and potholes on this phone?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          clearAllData();
          rebuildLocalPotholes();
          loadPotholes();
          bump();
          setMessage('Deleted.');
        },
      },
    ]);
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <FlatList
        data={hits}
        keyExtractor={(hit) => hit.id}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <View style={{ gap: 12 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back to Settings"
              hitSlop={8}
              onPress={() => router.back()}
              style={({ pressed }) => [styles.back, pressed && { opacity: 0.7 }]}>
              <Ionicons name="chevron-back" size={22} color={colors.textSoft} />
              <Text style={styles.backText}>Settings</Text>
            </Pressable>
            <Text style={styles.title}>Diagnostics</Text>
            <View style={styles.stats}>
              <Stat value={flagged} label="Flagged" />
              <Stat value={felt} label="You felt" />
              <Stat value={potholeCount} label="Potholes" />
              <Stat value={waiting} label="Not sent" />
            </View>
            <Text style={styles.muted}>
              Backend: {supabase ? 'connected' : 'not set up (phone only)'} · Sensor:{' '}
              {RoadSensor.isRunning() ? 'running' : 'stopped'}
            </Text>
            <View style={styles.buttons}>
              <Button label="Sync now" onPress={syncNow} />
              <Button label="Share recording" onPress={shareRecording} />
              <Button label="Delete data" onPress={clearData} />
            </View>
            {message !== '' && <Text style={styles.message}>{message}</Text>}
            <View style={styles.rawRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rawTitle}>Record raw sensor data</Text>
                <Text style={styles.muted}>Saves each drive so it can be replayed. Applies from the next drive.</Text>
              </View>
              <Switch
                accessibilityLabel="Record raw sensor data"
                value={recordRaw}
                onValueChange={toggleRecordRaw}
                trackColor={{ true: colors.yellow, false: colors.outline }}
                ios_backgroundColor={colors.outline}
              />
            </View>
            <Text style={styles.section}>Recent hits</Text>
          </View>
        }
        ListEmptyComponent={<Text style={styles.muted}>Nothing recorded yet.</Text>}
        renderItem={({ item }) => <HitRow hit={item} />}
      />
    </SafeAreaView>
  );
}

function HitRow({ hit }: { hit: Hit }) {
  const time = new Date(hit.hitAt).toLocaleTimeString();
  return (
    <View style={styles.row}>
      <View style={[styles.dot, { backgroundColor: hit.kind === 'truth' ? colors.you : colors.yellow }]} />
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>
          {hit.kind === 'truth' ? 'You felt one' : `${hit.peakG.toFixed(2)} g`}
        </Text>
        <Text style={styles.muted}>
          {time} · {Math.round(hit.speed * MPH_PER_MPS)} mph · {hit.lat.toFixed(5)}, {hit.lng.toFixed(5)}
        </Text>
      </View>
      {hit.kind === 'hit' && <Text style={styles.muted}>{hit.uploaded ? 'Sent' : 'On phone'}</Text>}
    </View>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.muted}>{label}</Text>
    </View>
  );
}

function Button({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && { opacity: 0.7 }]}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.ground },
  content: { paddingHorizontal: 20, paddingBottom: 32 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44, marginLeft: -6, paddingTop: 4 },
  backText: { color: colors.textSoft, fontFamily: fonts.medium, fontSize: 16 },
  title: { color: colors.text, fontFamily: fonts.display, fontSize: 34, lineHeight: 38 },
  rawRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.line,
  },
  rawTitle: { color: colors.text, fontFamily: fonts.medium, fontSize: 16 },
  stats: { flexDirection: 'row', gap: 8 },
  statValue: { color: colors.text, fontSize: 28, fontWeight: '700', fontVariant: ['tabular-nums'] },
  muted: { color: colors.textMuted, fontSize: 13 },
  buttons: { flexDirection: 'row', gap: 8 },
  button: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  buttonText: { color: colors.text, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  message: { color: colors.textSoft, fontSize: 14 },
  section: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginTop: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  rowTitle: { color: colors.text, fontSize: 17, fontWeight: '600' },
});
