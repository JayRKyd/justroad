import ExpoModulesCore

// Options passed from JavaScript when a drive starts.
struct RoadSensorOptions: Record {
  // A spike must be at least this strong (in g) to count.
  @Field var minG: Double = 0.4
  // ...and at least this many times the recent road wobble.
  @Field var baselineRatio: Double = 4.0
  // Ignore everything below this speed (metres per second). 5.5 m/s is about 12 mph.
  @Field var minSpeedMps: Double = 5.5
  // Seconds to wait after a hit before another can be flagged.
  @Field var cooldownSec: Double = 1.5
  // Save every sensor reading to a CSV file so drives can be replayed.
  @Field var recordRaw: Bool = false
}

public class RoadSensorModule: Module {
  private let engine = RoadSensorEngine()

  public func definition() -> ModuleDefinition {
    Name("RoadSensor")

    Events("onHit", "onLocation")

    OnCreate {
      self.engine.onHit = { [weak self] hit in
        self?.sendEvent("onHit", hit)
      }
      self.engine.onLocation = { [weak self] location in
        self?.sendEvent("onLocation", location)
      }
    }

    OnDestroy {
      self.engine.stop()
    }

    Function("isAvailable") { () -> Bool in
      return self.engine.isAvailable
    }

    Function("isRunning") { () -> Bool in
      return self.engine.isRunning
    }

    AsyncFunction("start") { (options: RoadSensorOptions) in
      self.engine.start(options: options)
    }.runOnQueue(.main)

    AsyncFunction("stop") {
      self.engine.stop()
    }.runOnQueue(.main)

    // Hits recorded while JavaScript was not listening. Call after returning to the app.
    Function("drainHits") { () -> [[String: Any]] in
      return self.engine.drainHits()
    }

    // The driver felt a real pothole. Returns where the car was, or nil without a GPS fix.
    Function("markGroundTruth") { () -> [String: Any]? in
      return self.engine.markGroundTruth()
    }

    // Path of the CSV for the current or most recent drive, or nil.
    Function("recordingPath") { () -> String? in
      return self.engine.recordingPath
    }
  }
}
