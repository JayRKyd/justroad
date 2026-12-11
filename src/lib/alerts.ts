import * as Speech from 'expo-speech';

import { RoadLocation } from '../../modules/road-sensor';
import { ALERTS, MAP, METERS_PER_FOOT } from './config';
import { listPotholes } from './db';
import { angleBetween, bearingDeg, distanceMeters, spokenFeet } from './geo';
import { NextHazard } from './store';
import { Pothole, Settings } from './types';

// Kept in memory so the once-a-second check never touches the database.
let potholes: Pothole[] = [];
const announced = new Set<string>();

/** Reloads the in-memory list. Call after hits or the shared map change. */
export function loadPotholes() {
  const all = listPotholes();
  const server = all.filter((p) => p.source === 'server');
  // A local pothole sitting on top of a shared one is the same hole. Keep the shared one.
  const local = all.filter(
    (p) =>
      p.source === 'local' &&
      !server.some((s) => distanceMeters(s.lat, s.lng, p.lat, p.lng) <= MAP.mergeMeters)
  );
  potholes = [...server, ...local];
}

/** The list warnings are checked against, with duplicates already removed. */
export function knownPotholes(): Pothole[] {
  return potholes;
}

export function resetTrip() {
  announced.clear();
}

/** The nearest pothole in front of the car, out to `maxMeters`. */
export function findNextHazard(location: RoadLocation, settings: Settings, maxMeters = 1500): NextHazard {
  if (location.heading < 0) return null;
  let best: NextHazard = null;
  for (const pothole of potholes) {
    if (settings.severeOnly && pothole.severity < 2) continue;
    const meters = distanceMeters(location.lat, location.lng, pothole.lat, pothole.lng);
    if (meters > maxMeters || meters < ALERTS.tooCloseMeters) continue;
    const bearing = bearingDeg(location.lat, location.lng, pothole.lat, pothole.lng);
    if (angleBetween(bearing, location.heading) > ALERTS.aheadConeDeg) continue;
    if (pothole.heading >= 0 && angleBetween(pothole.heading, location.heading) > ALERTS.sameDirectionDeg) {
      continue;
    }
    if (!best || meters < best.meters) best = { pothole, meters };
  }
  return best;
}

/**
 * Speaks a warning when the next pothole comes inside the warning distance.
 * Each pothole is announced once per trip. Returns true when it spoke.
 */
export function warnIfNeeded(location: RoadLocation, next: NextHazard, settings: Settings): boolean {
  if (!next || !settings.voice) return false;
  if (location.speed < ALERTS.minSpeedMps) return false;
  if (next.meters > settings.aheadFeet * METERS_PER_FOOT) return false;
  if (announced.has(next.pothole.id)) return false;

  announced.add(next.pothole.id);
  const feet = spokenFeet(next.meters);
  const lead = next.pothole.severity === 2 ? 'Bad pothole ahead' : 'Pothole ahead';
  Speech.speak(`${lead}, ${feet} feet.`, { language: 'en-US', rate: 1.0 });
  return true;
}
