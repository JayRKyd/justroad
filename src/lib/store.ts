import { useSyncExternalStore } from 'react';

import { RoadLocation } from '../../modules/road-sensor';
import { Hit, Pothole } from './types';

export type NextHazard = { pothole: Pothole; meters: number } | null;

export type DriveState = {
  driving: boolean;
  location: RoadLocation | null;
  tripHits: number;
  tripWarnings: number;
  lastHit: Hit | null;
  nextHazard: NextHazard;
  /** Goes up whenever hits or potholes change, so lists and the map reload. */
  dataVersion: number;
};

let state: DriveState = {
  driving: false,
  location: null,
  tripHits: 0,
  tripWarnings: 0,
  lastHit: null,
  nextHazard: null,
  dataVersion: 0,
};

const listeners = new Set<() => void>();

export function getState(): DriveState {
  return state;
}

export function setState(patch: Partial<DriveState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useDriveState(): DriveState {
  return useSyncExternalStore(subscribe, getState, getState);
}
