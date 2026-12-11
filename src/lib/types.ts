export type Hit = {
  id: string;
  lat: number;
  lng: number;
  heading: number;
  speed: number;
  peakG: number;
  hitAt: number;
  uploaded: boolean;
  /** "hit" = flagged by the app. "truth" = the driver tapped "I felt one". */
  kind: 'hit' | 'truth';
};

export type Pothole = {
  id: string;
  lat: number;
  lng: number;
  heading: number;
  /** 1 = moderate, 2 = severe. */
  severity: 1 | 2;
  hitCount: number;
  lastHit: number;
  /** "local" = built from this phone's hits. "server" = from the shared map. */
  source: 'local' | 'server';
};

export type Settings = {
  voice: boolean;
  severeOnly: boolean;
  aheadFeet: 150 | 300 | 500;
  minG: number;
  recordRaw: boolean;
};
