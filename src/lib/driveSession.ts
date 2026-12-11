import { setAudioModeAsync } from 'expo-audio';
import * as Location from 'expo-location';
import { AppState } from 'react-native';

import RoadSensor, { RoadHit, RoadLocation } from '../../modules/road-sensor';
import { findNextHazard, loadPotholes, resetTrip, warnIfNeeded } from './alerts';
import { DETECTION, MAP } from './config';
import { insertHit, loadSettings, rebuildLocalPotholes } from './db';
import { distanceMeters } from './geo';
import { getState, setState } from './store';
import { refreshNearby, uploadPendingHits } from './sync';
import { Settings } from './types';

type Subscription = { remove: () => void };

let subscriptions: Subscription[] = [];
let settings: Settings = loadSettings();
let lastRefresh: { lat: number; lng: number } | null = null;
// Native hits are both sent as events and kept in a buffer. This stops double counting.
const seenHits = new Set<number>();

export type StartResult = { ok: true; background: boolean } | { ok: false; reason: string };

export async function startDrive(): Promise<StartResult> {
  if (getState().driving) return { ok: true, background: true };
  if (!RoadSensor.isAvailable()) {
    return { ok: false, reason: 'This device has no motion sensor.' };
  }

  const foreground = await Location.requestForegroundPermissionsAsync();
  if (!foreground.granted) {
    return { ok: false, reason: 'Road needs your location to pin potholes and warn you.' };
  }
  // "Always" lets Road keep working with the phone locked. Without it, it only works on screen.
  const background = await Location.requestBackgroundPermissionsAsync();

  // Lets warnings play with the phone locked or silent, lowering music instead of stopping it.
  try {
    await setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'duckOthers',
    });
  } catch {
    // Warnings still play with the app open.
  }

  settings = loadSettings();
  resetTrip();
  seenHits.clear();
  loadPotholes();
  lastRefresh = null;

  subscriptions = [
    RoadSensor.addListener('onHit', () => collectHits()),
    RoadSensor.addListener('onLocation', (location) => handleLocation(location)),
    // Pick up anything recorded while JavaScript was paused.
    AppState.addEventListener('change', (next) => {
      if (next === 'active') collectHits();
    }),
  ];

  await RoadSensor.start({
    minG: settings.minG,
    baselineRatio: DETECTION.baselineRatio,
    minSpeedMps: DETECTION.minSpeedMps,
    cooldownSec: DETECTION.cooldownSec,
    recordRaw: settings.recordRaw,
  });

  setState({ driving: true, tripHits: 0, tripWarnings: 0, lastHit: null, nextHazard: null });
  return { ok: true, background: background.granted };
}

export async function stopDrive() {
  if (!getState().driving) return;
  await RoadSensor.stop();
  collectHits();
  subscriptions.forEach((subscription) => subscription.remove());
  subscriptions = [];
  setState({ driving: false, nextHazard: null });
  uploadPendingHits().catch(() => {});
}

/** The driver felt a real pothole. Saved separately so it can be compared with what the app flagged. */
export function markFeltOne(): boolean {
  const mark = RoadSensor.markGroundTruth();
  if (!mark) return false;
  insertHit({
    lat: mark.lat,
    lng: mark.lng,
    heading: mark.heading,
    speed: mark.speed,
    peakG: 0,
    hitAt: mark.timestamp,
    kind: 'truth',
  });
  setState({ dataVersion: getState().dataVersion + 1 });
  return true;
}

function collectHits() {
  const fresh = RoadSensor.drainHits().filter((hit) => !seenHits.has(hit.timestamp));
  if (fresh.length === 0) return;
  fresh.forEach(saveHit);
  rebuildLocalPotholes();
  loadPotholes();
  const state = getState();
  setState({ tripHits: state.tripHits + fresh.length, dataVersion: state.dataVersion + 1 });
  uploadPendingHits().catch(() => {});
}

function saveHit(hit: RoadHit) {
  seenHits.add(hit.timestamp);
  const saved = insertHit({
    lat: hit.lat,
    lng: hit.lng,
    heading: hit.heading,
    speed: hit.speed,
    peakG: hit.peakG,
    hitAt: hit.timestamp,
    kind: 'hit',
  });
  setState({ lastHit: saved });
}

function handleLocation(location: RoadLocation) {
  const next = findNextHazard(location, settings);
  const spoke = warnIfNeeded(location, next, settings);
  const state = getState();
  setState({
    location,
    nextHazard: next,
    tripWarnings: state.tripWarnings + (spoke ? 1 : 0),
  });

  const moved = lastRefresh
    ? distanceMeters(lastRefresh.lat, lastRefresh.lng, location.lat, location.lng)
    : Infinity;
  if (moved >= MAP.refreshAfterMeters) {
    lastRefresh = { lat: location.lat, lng: location.lng };
    refreshNearby(location.lat, location.lng)
      .then((count) => {
        if (count > 0) loadPotholes();
      })
      .catch(() => {});
  }
}
