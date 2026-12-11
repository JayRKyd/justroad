// Every number worth tuning lives here.

export const DETECTION = {
  /** A spike must be at least this strong (in g) to count. */
  minG: 0.4,
  /** ...and at least this many times the recent road wobble. */
  baselineRatio: 4,
  /** Ignore everything below this speed. 5.5 m/s is about 12 mph. */
  minSpeedMps: 5.5,
  /** Seconds to wait after a hit before another can be flagged. */
  cooldownSec: 1.5,
};

export const ALERTS = {
  /** Default warning distance in metres. 90 m is about 300 feet. */
  aheadMeters: 90,
  /** Do not warn about a pothole closer than this; it is too late to react. */
  tooCloseMeters: 15,
  /** A pothole counts as "ahead" when it is within this many degrees of the direction of travel. */
  aheadConeDeg: 35,
  /** Skip potholes recorded by cars heading the other way. */
  sameDirectionDeg: 60,
  /** No warnings below this speed. */
  minSpeedMps: 4,
};

export const MAP = {
  /** Hits within this distance are treated as one pothole. */
  mergeMeters: 10,
  /** How far around the car to keep potholes on the phone. */
  nearbyRadiusMeters: 5000,
  /** Fetch a fresh nearby list after moving this far. */
  refreshAfterMeters: 2000,
  /** A pothole is "severe" from this strength upward. */
  severeG: 0.9,
};

export const METERS_PER_FOOT = 0.3048;
