export type RoadSensorOptions = {
  /** A spike must be at least this strong (in g) to count. */
  minG: number;
  /** ...and at least this many times the recent road wobble. */
  baselineRatio: number;
  /** Ignore everything below this speed, in metres per second. */
  minSpeedMps: number;
  /** Seconds to wait after a hit before another can be flagged. */
  cooldownSec: number;
  /** Save every sensor reading to a CSV file so drives can be replayed. */
  recordRaw: boolean;
};

export type RoadLocation = {
  lat: number;
  lng: number;
  /** Direction of travel in degrees from north, or -1 when unknown. */
  heading: number;
  /** Metres per second. */
  speed: number;
  /** GPS accuracy in metres. */
  accuracy: number;
  /** Milliseconds since 1970. */
  timestamp: number;
};

export type RoadHit = RoadLocation & {
  /** Strongest vertical reading during the hit, in g. */
  peakG: number;
  /** The road's normal wobble just before the hit, in g. */
  baseline: number;
};

export type RoadSensorModuleEvents = {
  onHit: (hit: RoadHit) => void;
  onLocation: (location: RoadLocation) => void;
};
