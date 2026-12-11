import { MAP } from './config';
import { deviceId, markUploaded, pendingHits, replaceServerPotholes } from './db';
import { supabase } from './supabase';
import { Pothole } from './types';

/** Sends hits that have not been uploaded yet. Returns how many went up. */
export async function uploadPendingHits(): Promise<number> {
  if (!supabase) return 0;
  const hits = pendingHits();
  if (hits.length === 0) return 0;

  const device = deviceId();
  const { error } = await supabase.from('road_hits').insert(
    hits.map((hit) => ({
      id: hit.id,
      device_id: device,
      lat: hit.lat,
      lng: hit.lng,
      heading: hit.heading,
      speed: hit.speed,
      peak_g: hit.peakG,
      hit_at: new Date(hit.hitAt).toISOString(),
    }))
  );
  if (error) throw new Error(error.message);
  markUploaded(hits.map((hit) => hit.id));
  return hits.length;
}

type NearbyRow = {
  id: string;
  lat: number;
  lng: number;
  heading: number;
  severity: number;
  hit_count: number;
  last_hit: string;
};

/** Replaces the phone's copy of the shared map around a point. */
export async function refreshNearby(lat: number, lng: number): Promise<number> {
  if (!supabase) return 0;
  const { data, error } = await supabase.rpc('road_nearby_potholes', {
    p_lat: lat,
    p_lng: lng,
    p_radius_m: MAP.nearbyRadiusMeters,
  });
  if (error) throw new Error(error.message);

  const potholes: Pothole[] = ((data ?? []) as NearbyRow[]).map((row) => ({
    id: row.id,
    lat: row.lat,
    lng: row.lng,
    heading: row.heading,
    severity: row.severity >= 2 ? 2 : 1,
    hitCount: row.hit_count,
    lastHit: new Date(row.last_hit).getTime(),
    source: 'server',
  }));
  replaceServerPotholes(potholes);
  return potholes.length;
}
