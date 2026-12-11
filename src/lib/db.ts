import * as SQLite from 'expo-sqlite';

import { MAP } from './config';
import { distanceMeters } from './geo';
import { Hit, Pothole, Settings } from './types';

const db = SQLite.openDatabaseSync('road.db');

export function initDb() {
  db.execSync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS hits (
      id TEXT PRIMARY KEY NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      heading REAL NOT NULL,
      speed REAL NOT NULL,
      peak_g REAL NOT NULL,
      hit_at INTEGER NOT NULL,
      uploaded INTEGER NOT NULL DEFAULT 0,
      kind TEXT NOT NULL DEFAULT 'hit'
    );
    CREATE TABLE IF NOT EXISTS potholes (
      id TEXT PRIMARY KEY NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      heading REAL NOT NULL,
      severity INTEGER NOT NULL,
      hit_count INTEGER NOT NULL,
      last_hit INTEGER NOT NULL,
      source TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS kv (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `);
}

export function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// ---- Hits ----

type HitRow = {
  id: string;
  lat: number;
  lng: number;
  heading: number;
  speed: number;
  peak_g: number;
  hit_at: number;
  uploaded: number;
  kind: string;
};

const toHit = (row: HitRow): Hit => ({
  id: row.id,
  lat: row.lat,
  lng: row.lng,
  heading: row.heading,
  speed: row.speed,
  peakG: row.peak_g,
  hitAt: row.hit_at,
  uploaded: row.uploaded === 1,
  kind: row.kind === 'truth' ? 'truth' : 'hit',
});

export function insertHit(hit: Omit<Hit, 'id' | 'uploaded'>): Hit {
  const id = newId();
  db.runSync(
    'INSERT INTO hits (id, lat, lng, heading, speed, peak_g, hit_at, uploaded, kind) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)',
    [id, hit.lat, hit.lng, hit.heading, hit.speed, hit.peakG, hit.hitAt, hit.kind]
  );
  return { ...hit, id, uploaded: false };
}

export function listHits(limit = 200): Hit[] {
  return db.getAllSync<HitRow>('SELECT * FROM hits ORDER BY hit_at DESC LIMIT ?', [limit]).map(toHit);
}

export function pendingHits(): Hit[] {
  return db
    .getAllSync<HitRow>("SELECT * FROM hits WHERE uploaded = 0 AND kind = 'hit' ORDER BY hit_at ASC LIMIT 200")
    .map(toHit);
}

export function markUploaded(ids: string[]) {
  for (const id of ids) {
    db.runSync('UPDATE hits SET uploaded = 1 WHERE id = ?', [id]);
  }
}

// ---- Potholes ----

type PotholeRow = {
  id: string;
  lat: number;
  lng: number;
  heading: number;
  severity: number;
  hit_count: number;
  last_hit: number;
  source: string;
};

const toPothole = (row: PotholeRow): Pothole => ({
  id: row.id,
  lat: row.lat,
  lng: row.lng,
  heading: row.heading,
  severity: row.severity >= 2 ? 2 : 1,
  hitCount: row.hit_count,
  lastHit: row.last_hit,
  source: row.source === 'server' ? 'server' : 'local',
});

export function listPotholes(): Pothole[] {
  return db.getAllSync<PotholeRow>('SELECT * FROM potholes').map(toPothole);
}

function replacePotholes(source: Pothole['source'], potholes: Pothole[]) {
  db.withTransactionSync(() => {
    db.runSync('DELETE FROM potholes WHERE source = ?', [source]);
    for (const p of potholes) {
      db.runSync(
        'INSERT OR REPLACE INTO potholes (id, lat, lng, heading, severity, hit_count, last_hit, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [p.id, p.lat, p.lng, p.heading, p.severity, p.hitCount, p.lastHit, source]
      );
    }
  });
}

export function replaceServerPotholes(potholes: Pothole[]) {
  replacePotholes('server', potholes);
}

/**
 * Groups this phone's own hits into potholes, so warnings work with no backend at all.
 * Hits within MAP.mergeMeters of each other count as one pothole.
 */
export function rebuildLocalPotholes(): Pothole[] {
  const hits = db
    .getAllSync<HitRow>("SELECT * FROM hits WHERE kind = 'hit' ORDER BY hit_at ASC")
    .map(toHit);
  const groups: Pothole[] = [];
  for (const hit of hits) {
    const match = groups.find((g) => distanceMeters(g.lat, g.lng, hit.lat, hit.lng) <= MAP.mergeMeters);
    if (match) {
      // Keep a running average position so the pin settles between the hits.
      match.lat = (match.lat * match.hitCount + hit.lat) / (match.hitCount + 1);
      match.lng = (match.lng * match.hitCount + hit.lng) / (match.hitCount + 1);
      match.hitCount += 1;
      match.lastHit = Math.max(match.lastHit, hit.hitAt);
      if (hit.peakG >= MAP.severeG) match.severity = 2;
    } else {
      groups.push({
        id: `local-${hit.id}`,
        lat: hit.lat,
        lng: hit.lng,
        heading: hit.heading,
        severity: hit.peakG >= MAP.severeG ? 2 : 1,
        hitCount: 1,
        lastHit: hit.hitAt,
        source: 'local',
      });
    }
  }
  replacePotholes('local', groups);
  return groups;
}

// ---- Settings and small values ----

export function getValue(key: string): string | null {
  const row = db.getFirstSync<{ value: string }>('SELECT value FROM kv WHERE key = ?', [key]);
  return row ? row.value : null;
}

export function setValue(key: string, value: string) {
  db.runSync('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)', [key, value]);
}

export const DEFAULT_SETTINGS: Settings = {
  voice: true,
  severeOnly: false,
  aheadFeet: 300,
  minG: 0.4,
  // On while testing, so every drive can be replayed. Turn off before a public release.
  recordRaw: true,
};

export function loadSettings(): Settings {
  const raw = getValue('settings');
  if (!raw) return DEFAULT_SETTINGS;
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: Settings) {
  setValue('settings', JSON.stringify(settings));
}

/** A random ID for this install. Not linked to a person. */
export function deviceId(): string {
  let id = getValue('device_id');
  if (!id) {
    id = newId();
    setValue('device_id', id);
  }
  return id;
}

export function clearAllData() {
  db.execSync('DELETE FROM hits; DELETE FROM potholes;');
}
