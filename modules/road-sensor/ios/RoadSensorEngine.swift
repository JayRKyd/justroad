import CoreLocation
import ExpoModulesCore
import CoreMotion
import Foundation

// Owns the GPS session and the motion sensor for one drive.
//
// The GPS session is what keeps the app alive while the phone is locked or
// another app is open. While it runs, iOS keeps delivering motion readings,
// so jolt detection happens here in native code and never depends on
// JavaScript being awake.
final class RoadSensorEngine: NSObject, CLLocationManagerDelegate {
  var onHit: (([String: Any]) -> Void)?
  var onLocation: (([String: Any]) -> Void)?

  // Created in start(), on the main thread. A location manager only delivers
  // updates on the thread that created it, and that thread needs a run loop.
  private var locationManager: CLLocationManager?
  private let motionManager = CMMotionManager()
  private let motionQueue: OperationQueue = {
    let queue = OperationQueue()
    queue.name = "road.sensor.motion"
    queue.maxConcurrentOperationCount = 1
    return queue
  }()
  private let lock = NSLock()

  private var options = RoadSensorOptions()
  private var running = false
  private var lastLocation: CLLocation?
  private var pendingHits: [[String: Any]] = []

  // Detection state. Only touched on motionQueue.
  private var baseline: Double = 0.05
  private var lastHitAt: TimeInterval = 0
  private var windowOpenUntil: TimeInterval = 0
  private var windowPeak: Double = 0
  private var windowBaseline: Double = 0
  private var windowLocation: CLLocation?
  private var windowStartedAt = Date()

  // Raw recording.
  private var recordingHandle: FileHandle?
  private(set) var recordingPath: String?

  private let sampleHz: Double = 50
  // How quickly the "recent wobble" figure follows the road. 0.02 at 50 Hz is about one second.
  private let baselineAlpha: Double = 0.02
  // Length of the window used to find the strongest reading of one hit.
  private let peakWindowSec: TimeInterval = 0.25
  // Above this turn rate (radians per second) the phone is being handled, not driven.
  private let maxRotation: Double = 3.0

  var isAvailable: Bool {
    return motionManager.isDeviceMotionAvailable
  }

  var isRunning: Bool {
    lock.lock()
    defer { lock.unlock() }
    return running
  }

  // MARK: - Start and stop

  func start(options: RoadSensorOptions) {
    lock.lock()
    if running {
      lock.unlock()
      return
    }
    running = true
    self.options = options
    lock.unlock()

    // Let the previous drive finish closing its recording before a new one opens.
    motionQueue.waitUntilAllOperationsAreFinished()

    lock.lock()
    lastLocation = nil
    lock.unlock()

    baseline = 0.05
    lastHitAt = 0
    windowOpenUntil = 0

    if options.recordRaw {
      openRecording()
    }

    let locationManager = self.locationManager ?? CLLocationManager()
    self.locationManager = locationManager
    locationManager.delegate = self
    locationManager.desiredAccuracy = kCLLocationAccuracyBestForNavigation
    locationManager.distanceFilter = kCLDistanceFilterNone
    locationManager.activityType = .automotiveNavigation
    locationManager.pausesLocationUpdatesAutomatically = false
    // Setting this without the "location" background mode in Info.plist crashes, so check first.
    let modes = Bundle.main.object(forInfoDictionaryKey: "UIBackgroundModes") as? [String] ?? []
    if modes.contains("location") {
      locationManager.allowsBackgroundLocationUpdates = true
      locationManager.showsBackgroundLocationIndicator = true
    }
    locationManager.startUpdatingLocation()

    guard motionManager.isDeviceMotionAvailable else { return }
    motionManager.deviceMotionUpdateInterval = 1.0 / sampleHz
    motionManager.startDeviceMotionUpdates(to: motionQueue) { [weak self] motion, _ in
      guard let self = self, let motion = motion else { return }
      self.process(motion)
    }
  }

  func stop() {
    lock.lock()
    let wasRunning = running
    running = false
    lock.unlock()
    guard wasRunning else { return }

    motionManager.stopDeviceMotionUpdates()
    locationManager?.stopUpdatingLocation()
    motionQueue.addOperation { [weak self] in
      self?.closeRecording()
    }
  }

  // MARK: - Location

  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    guard let location = locations.last else { return }
    lock.lock()
    lastLocation = location
    lock.unlock()
    onLocation?(Self.payload(for: location, at: location.timestamp))
  }

  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
    // A temporary failure to get a fix. The manager keeps trying by itself.
  }

  private func currentLocation() -> CLLocation? {
    lock.lock()
    defer { lock.unlock() }
    return lastLocation
  }

  // MARK: - Jolt detection (runs on motionQueue, 50 times a second)

  private func process(_ motion: CMDeviceMotion) {
    let gravity = motion.gravity
    let user = motion.userAcceleration
    let gravityLength = sqrt(gravity.x * gravity.x + gravity.y * gravity.y + gravity.z * gravity.z)
    guard gravityLength > 0.5 else { return }

    // Up-and-down movement of the car, in g, whichever way the phone is lying.
    let vertical = -(user.x * gravity.x + user.y * gravity.y + user.z * gravity.z) / gravityLength
    let strength = abs(vertical)
    let rotation = motion.rotationRate
    let rotationLength = sqrt(rotation.x * rotation.x + rotation.y * rotation.y + rotation.z * rotation.z)

    let now = motion.timestamp
    let location = currentLocation()
    let speed = max(location?.speed ?? -1, 0)
    var flag = ""

    if windowOpenUntil > 0 {
      // A hit is in progress. Keep the strongest reading until the window closes.
      windowPeak = max(windowPeak, strength)
      if now >= windowOpenUntil {
        emitHit()
        windowOpenUntil = 0
        flag = "H"
      }
    } else {
      let fastEnough = speed >= options.minSpeedMps
      let strongEnough = strength >= options.minG && strength >= baseline * options.baselineRatio
      let beingHandled = rotationLength > maxRotation
      let cooledDown = now - lastHitAt >= options.cooldownSec
      if fastEnough && strongEnough && !beingHandled && cooledDown {
        windowOpenUntil = now + peakWindowSec
        windowPeak = strength
        windowBaseline = baseline
        windowLocation = location
        windowStartedAt = Date()
        lastHitAt = now
      }
    }

    // Follow the road's normal wobble, but do not let one big spike drag it up.
    let capped = min(strength, baseline * 3 + 0.05)
    baseline = baseline * (1 - baselineAlpha) + capped * baselineAlpha

    if recordingHandle != nil {
      writeSample(vertical: vertical, rotation: rotationLength, location: location, flag: flag)
    }
  }

  private func emitHit() {
    guard let fix = windowLocation else { return }
    // GPS updates about once a second. Move the fix forward along the direction
    // of travel to where the car was at the moment of the jolt.
    let age = windowStartedAt.timeIntervalSince(fix.timestamp)
    let place = Self.project(fix, seconds: min(max(age, 0), 2))

    var hit = Self.payload(for: fix, at: windowStartedAt)
    hit["lat"] = place.latitude
    hit["lng"] = place.longitude
    hit["peakG"] = windowPeak
    hit["baseline"] = windowBaseline

    lock.lock()
    pendingHits.append(hit)
    if pendingHits.count > 500 {
      pendingHits.removeFirst(pendingHits.count - 500)
    }
    lock.unlock()

    onHit?(hit)
  }

  func drainHits() -> [[String: Any]] {
    lock.lock()
    defer { lock.unlock() }
    let hits = pendingHits
    pendingHits.removeAll()
    return hits
  }

  func markGroundTruth() -> [String: Any]? {
    guard let location = currentLocation() else { return nil }
    let now = Date()
    let place = Self.project(location, seconds: min(max(now.timeIntervalSince(location.timestamp), 0), 2))
    var mark = Self.payload(for: location, at: now)
    mark["lat"] = place.latitude
    mark["lng"] = place.longitude
    motionQueue.addOperation { [weak self] in
      self?.writeSample(vertical: 0, rotation: 0, location: location, flag: "T")
    }
    return mark
  }

  // MARK: - Helpers

  private static func payload(for location: CLLocation, at time: Date) -> [String: Any] {
    return [
      "lat": location.coordinate.latitude,
      "lng": location.coordinate.longitude,
      "heading": location.course >= 0 ? location.course : -1,
      "speed": max(location.speed, 0),
      "accuracy": location.horizontalAccuracy,
      "timestamp": time.timeIntervalSince1970 * 1000
    ]
  }

  // Where the car is `seconds` after this fix, assuming steady speed and direction.
  private static func project(_ location: CLLocation, seconds: TimeInterval) -> CLLocationCoordinate2D {
    guard location.speed > 0, location.course >= 0, seconds > 0 else {
      return location.coordinate
    }
    let distance = location.speed * seconds
    let bearing = location.course * .pi / 180
    let earthRadius = 6_371_000.0
    let lat1 = location.coordinate.latitude * .pi / 180
    let lng1 = location.coordinate.longitude * .pi / 180
    let lat2 = asin(sin(lat1) * cos(distance / earthRadius) + cos(lat1) * sin(distance / earthRadius) * cos(bearing))
    let lng2 = lng1 + atan2(
      sin(bearing) * sin(distance / earthRadius) * cos(lat1),
      cos(distance / earthRadius) - sin(lat1) * sin(lat2)
    )
    return CLLocationCoordinate2D(latitude: lat2 * 180 / .pi, longitude: lng2 * 180 / .pi)
  }

  // MARK: - Raw recording

  private func openRecording() {
    let fileManager = FileManager.default
    guard let documents = fileManager.urls(for: .documentDirectory, in: .userDomainMask).first else { return }
    let folder = documents.appendingPathComponent("road-recordings", isDirectory: true)
    try? fileManager.createDirectory(at: folder, withIntermediateDirectories: true)
    let name = "drive-\(Int(Date().timeIntervalSince1970)).csv"
    let url = folder.appendingPathComponent(name)
    fileManager.createFile(atPath: url.path, contents: nil)
    recordingHandle = try? FileHandle(forWritingTo: url)
    recordingPath = url.path
    // flag: H = the app flagged a hit, T = the driver tapped "I felt one".
    writeLine("time_ms,vertical_g,rotation,speed_mps,lat,lng,baseline_g,flag\n")
  }

  private func closeRecording() {
    try? recordingHandle?.close()
    recordingHandle = nil
  }

  private func writeSample(vertical: Double, rotation: Double, location: CLLocation?, flag: String) {
    let time = Int64(Date().timeIntervalSince1970 * 1000)
    let speed = max(location?.speed ?? 0, 0)
    let lat = location?.coordinate.latitude ?? 0
    let lng = location?.coordinate.longitude ?? 0
    writeLine(String(
      format: "%lld,%.4f,%.3f,%.2f,%.6f,%.6f,%.4f,%@\n",
      time, vertical, rotation, speed, lat, lng, baseline, flag
    ))
  }

  private func writeLine(_ line: String) {
    guard let handle = recordingHandle, let data = line.data(using: .utf8) else { return }
    handle.write(data)
  }
}
