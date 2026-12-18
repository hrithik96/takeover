import AVFoundation
import Foundation
import Vision

typealias Pose = [String: [Double]]
struct Frame: Encodable {
    let t: Double
    let body: Pose
    let hands: [Pose]
}
struct Movie: Encodable {
    let width: Int
    let height: Int
    let frames: [Frame]
}
struct Failure: LocalizedError {
    let message: String
    init(_ message: String) { self.message = message }
    var errorDescription: String? { message }
}

// Translate the display transform into the orientation Vision uses for inference.
func orientation(_ transform: CGAffineTransform) throws -> CGImagePropertyOrientation {
    let m = [transform.a, transform.b, transform.c, transform.d].map { $0.rounded() }
    switch m {
    case [1,0,0,1]: return .up
    case [-1,0,0,1]: return .upMirrored
    case [-1,0,0,-1]: return .down
    case [1,0,0,-1]: return .downMirrored
    case [0,1,1,0]: return .leftMirrored
    case [0,1,-1,0]: return .right
    case [0,-1,-1,0]: return .rightMirrored
    case [0,-1,1,0]: return .left
    default: throw Failure("Unsupported video display transform")
    }
}

let bodyNames: [VNHumanBodyPoseObservation.JointName: String] = [
    .nose: "nose",
    .neck: "neck",
    .root: "root",
    .leftEye: "leftEye",
    .leftEar: "leftEar",
    .leftShoulder: "leftShoulder",
    .leftElbow: "leftElbow",
    .leftWrist: "leftWrist",
    .leftHip: "leftHip",
    .leftKnee: "leftKnee",
    .leftAnkle: "leftAnkle",
    .rightEye: "rightEye",
    .rightEar: "rightEar",
    .rightShoulder: "rightShoulder",
    .rightElbow: "rightElbow",
    .rightWrist: "rightWrist",
    .rightHip: "rightHip",
    .rightKnee: "rightKnee",
    .rightAnkle: "rightAnkle",
]

let handNames: [VNHumanHandPoseObservation.JointName: String] = [
    .wrist: "wrist",
    .thumbCMC: "thumbCMC",
    .thumbMP: "thumbMP",
    .thumbIP: "thumbIP",
    .thumbTip: "thumbTip",
    .indexMCP: "indexMCP",
    .indexPIP: "indexPIP",
    .indexDIP: "indexDIP",
    .indexTip: "indexTip",
    .middleMCP: "middleMCP",
    .middlePIP: "middlePIP",
    .middleDIP: "middleDIP",
    .middleTip: "middleTip",
    .ringMCP: "ringMCP",
    .ringPIP: "ringPIP",
    .ringDIP: "ringDIP",
    .ringTip: "ringTip",
    .littleMCP: "littleMCP",
    .littlePIP: "littlePIP",
    .littleDIP: "littleDIP",
    .littleTip: "littleTip",
]

func pose<Key>(_ points: [Key: VNRecognizedPoint], names: [Key: String]) -> Pose {
    var result: Pose = [:]
    for (key, point) in points where point.confidence > 0 {
        let x = Double(point.location.x), y = 1 - Double(point.location.y)
        guard (0...1).contains(x), (0...1).contains(y) else { continue }
        guard let name = names[key] else { continue }
        result[name] = [x, y, Double(point.confidence)]
    }
    return result
}

func extract(_ url: URL) async throws -> Movie {
    let asset = AVURLAsset(url: url)
    guard let track = try await asset.loadTracks(withMediaType: .video).first else {
        throw Failure("No video track")
    }
    let transform = try await track.load(.preferredTransform)
    let direction = try orientation(transform)
    let reader = try AVAssetReader(asset: asset)
    let output = AVAssetReaderTrackOutput(track: track, outputSettings: [
        kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA
    ])
    output.alwaysCopiesSampleData = false
    guard reader.canAdd(output) else { throw Failure("Cannot decode video track") }
    reader.add(output)
    guard reader.startReading() else { throw reader.error ?? Failure("Cannot start decoding") }
    let body = VNDetectHumanBodyPoseRequest()
    let hands = VNDetectHumanHandPoseRequest()
    hands.maximumHandCount = 2
    var frames: [Frame] = []
    var width = 0, height = 0
    while let sample = output.copyNextSampleBuffer() {
        try autoreleasepool {
            guard let buffer = CMSampleBufferGetImageBuffer(sample) else { throw Failure("Missing frame image") }
            let t = CMSampleBufferGetPresentationTimeStamp(sample).seconds
            guard t.isFinite else { throw Failure("Invalid frame timestamp") }
            if frames.isEmpty {
                let w = CVPixelBufferGetWidth(buffer), h = CVPixelBufferGetHeight(buffer)
                (width, height) = abs(transform.b) > 0.5 ? (h,w) : (w,h)
            }
            let handler = VNImageRequestHandler(cvPixelBuffer: buffer, orientation: direction)
            try handler.perform([body, hands])
            let bodies = try (body.results ?? []).map { pose(try $0.recognizedPoints(.all), names: bodyNames) }
            let selected = bodies.max { a, b in
                a.values.reduce(0) { $0 + $1[2] } < b.values.reduce(0) { $0 + $1[2] }
            }
            let detected = try (hands.results ?? []).map { pose(try $0.recognizedPoints(.all), names: handNames) }
            frames.append(Frame(t: t, body: selected ?? [:], hands: detected.filter { !$0.isEmpty }))
        }
    }
    guard reader.status == .completed else { throw reader.error ?? Failure("Incomplete video decode") }
    guard !frames.isEmpty else { throw Failure("Video has no frames") }
    return Movie(width: width, height: height, frames: frames)
}

do {
    guard CommandLine.arguments.count == 2 else { throw Failure("Usage: pose video.mp4") }
    let movie = try await extract(URL(fileURLWithPath: CommandLine.arguments[1]))
    let encoder = JSONEncoder()
    encoder.outputFormatting = .sortedKeys
    FileHandle.standardOutput.write(try encoder.encode(movie))
} catch {
    FileHandle.standardError.write(Data("pose: \(error.localizedDescription)\n".utf8))
    exit(1)
}
