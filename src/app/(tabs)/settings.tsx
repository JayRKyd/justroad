import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { loadSettings, saveSettings } from '../../lib/db';
import { Settings } from '../../lib/types';
import { card, colors, eyebrow, fonts } from '../../theme';

const DISTANCES: Settings['aheadFeet'][] = [150, 300, 500];
const MIN_G = 0.2;
const MAX_G = 0.9;
const STEP_G = 0.05;

export default function SettingsScreen() {
  const [settings, setSettings] = useState<Settings>(() => loadSettings());

  function update(patch: Partial<Settings>) {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveSettings(next);
  }

  function nudgeSensitivity(step: number) {
    const minG = Math.min(MAX_G, Math.max(MIN_G, Math.round((settings.minG + step) * 100) / 100));
    update({ minG });
  }

  const along = (Math.min(MAX_G, Math.max(MIN_G, settings.minG)) - MIN_G) / (MAX_G - MIN_G);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.titleBlock}>
          <Text style={styles.title}>Settings</Text>
          <Text style={styles.note}>Changes apply from your next drive.</Text>
        </View>

        <View style={styles.group}>
          <Text style={eyebrow}>Alerts</Text>
          <View style={[card, styles.cardPad]}>
            <Row title="Voice warnings" subtitle="Spoken over your music" line>
              <Toggle label="Voice warnings" value={settings.voice} onChange={(voice) => update({ voice })} />
            </Row>
            <View style={[styles.block, styles.line]}>
              <Text style={styles.rowTitle}>Warn me this far ahead</Text>
              <View style={styles.segments}>
                {DISTANCES.map((feet) => {
                  const on = settings.aheadFeet === feet;
                  return (
                    <Pressable
                      key={feet}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      onPress={() => update({ aheadFeet: feet })}
                      style={[styles.segment, on && styles.segmentOn]}>
                      <Text style={[styles.segmentText, on && styles.segmentTextOn]}>{feet} ft</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <Row title="Severe potholes only" subtitle="Fewer, more important warnings">
              <Toggle
                label="Severe potholes only"
                value={settings.severeOnly}
                onChange={(severeOnly) => update({ severeOnly })}
              />
            </Row>
          </View>
        </View>

        <View style={styles.group}>
          <Text style={eyebrow}>Detection</Text>
          <View style={[card, styles.sensitivity]}>
            <View style={styles.sensitivityHead}>
              <Text style={styles.rowTitle}>Sensitivity</Text>
              <Text style={styles.sensitivityValue}>{settings.minG.toFixed(2)} g</Text>
            </View>
            <View style={styles.sensitivityRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="More sensitive"
                disabled={settings.minG <= MIN_G}
                onPress={() => nudgeSensitivity(-STEP_G)}
                style={({ pressed }) => [
                  styles.nudge,
                  (pressed || settings.minG <= MIN_G) && styles.nudgeDim,
                ]}>
                <Ionicons name="remove" size={22} color={colors.text} />
              </Pressable>
              <View style={styles.track}>
                <View style={styles.trackLine} />
                <View style={[styles.trackLine, styles.trackFill, { width: `${along * 100}%` }]} />
                <View style={[styles.thumbSlot, { left: `${along * 100}%` }]}>
                  <View style={styles.thumb} />
                </View>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Less sensitive"
                disabled={settings.minG >= MAX_G}
                onPress={() => nudgeSensitivity(STEP_G)}
                style={({ pressed }) => [
                  styles.nudge,
                  (pressed || settings.minG >= MAX_G) && styles.nudgeDim,
                ]}>
                <Ionicons name="add" size={22} color={colors.text} />
              </Pressable>
            </View>
            <View style={styles.sensitivityEnds}>
              <Text style={styles.endLabel}>Catches more bumps</Text>
              <Text style={styles.endLabel}>Big hits only</Text>
            </View>
          </View>
        </View>

        <View style={styles.last}>
          <View style={styles.privacy}>
            <Ionicons name="shield-checkmark-outline" size={22} color={colors.ok} />
            <Text style={styles.privacyText}>
              Road saves where a pothole was hit. It does not save your trips, your name or your number plate.
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/diagnostics')}
            style={({ pressed }) => [card, styles.link, pressed && styles.nudgeDim]}>
            <Text style={styles.linkText}>Diagnostics</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({
  title,
  subtitle,
  line,
  children,
}: {
  title: string;
  subtitle: string;
  line?: boolean;
  children: React.ReactNode;
}) {
  return (
    <View style={[styles.row, line && styles.line]}>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowSubtitle}>{subtitle}</Text>
      </View>
      {children}
    </View>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <Switch
      accessibilityLabel={label}
      value={value}
      onValueChange={onChange}
      trackColor={{ true: colors.yellow, false: colors.outline }}
      ios_backgroundColor={colors.outline}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.ground },
  content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 32, gap: 18 },
  titleBlock: { gap: 4 },
  title: { color: colors.text, fontFamily: fonts.display, fontSize: 34, lineHeight: 38 },
  note: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 13, lineHeight: 18 },

  group: { gap: 8 },
  cardPad: { paddingHorizontal: 16 },
  line: { borderBottomWidth: 1, borderBottomColor: colors.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 8 },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { color: colors.text, fontFamily: fonts.medium, fontSize: 16, lineHeight: 20 },
  rowSubtitle: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 13 },
  block: { paddingVertical: 14, gap: 10 },
  segments: { flexDirection: 'row', gap: 8 },
  segment: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentOn: { backgroundColor: colors.yellow, borderColor: colors.yellow },
  segmentText: { color: colors.textSoft, fontFamily: fonts.semibold, fontSize: 15 },
  segmentTextOn: { color: colors.ground },

  sensitivity: { paddingVertical: 14, paddingHorizontal: 16, gap: 10 },
  sensitivityHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  sensitivityValue: {
    color: colors.yellow,
    fontFamily: fonts.displaySemibold,
    fontSize: 18,
    lineHeight: 20,
    fontVariant: ['tabular-nums'],
  },
  sensitivityRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  nudge: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nudgeDim: { opacity: 0.5 },
  // The thumb is 20 wide, so the track is inset by 10 each side to keep it inside at both ends.
  track: { flex: 1, height: 20, justifyContent: 'center', marginHorizontal: 10 },
  trackLine: { position: 'absolute', left: 0, right: 0, height: 6, borderRadius: 3, backgroundColor: colors.line },
  trackFill: { right: undefined, backgroundColor: colors.yellow },
  thumbSlot: { position: 'absolute', width: 0, alignItems: 'center' },
  thumb: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.text },
  sensitivityEnds: { flexDirection: 'row', justifyContent: 'space-between' },
  endLabel: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 12, lineHeight: 16 },

  last: { gap: 10 },
  privacy: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
  },
  privacyText: { flex: 1, color: colors.textSoft, fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 16 },
  linkText: { flex: 1, color: colors.text, fontFamily: fonts.medium, fontSize: 16 },
});
