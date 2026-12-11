import { NativeModule, requireNativeModule } from 'expo';

import { RoadHit, RoadLocation, RoadSensorModuleEvents, RoadSensorOptions } from './RoadSensor.types';

declare class RoadSensorModule extends NativeModule<RoadSensorModuleEvents> {
  isAvailable(): boolean;
  isRunning(): boolean;
  start(options: RoadSensorOptions): Promise<void>;
  stop(): Promise<void>;
  /** Hits recorded while JavaScript was not listening. */
  drainHits(): RoadHit[];
  /** The driver felt a real pothole. Returns where the car was, or null without a GPS fix. */
  markGroundTruth(): RoadLocation | null;
  /** Path of the CSV for the current or most recent drive, or null. */
  recordingPath(): string | null;
}

export default requireNativeModule<RoadSensorModule>('RoadSensor');
