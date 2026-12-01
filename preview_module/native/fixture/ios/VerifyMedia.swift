import CoreGraphics
import Foundation
import ImageIO
import Vision

enum MediaColor: CaseIterable {
    case red, orange, green, cyan, blue, purple

    static func identify(_ r: Int, _ g: Int, _ b: Int) -> Self? {
        if r > 120 && g < 90 && b < 90 { return .red }
        if r > 175 && (85...180).contains(g) && b < 85 { return .orange }
        if g > 125 && g - r > 50 && g - b > 50 { return .green }
        if min(g, b) > 120 && r < 120 && abs(g - b) < 50 { return .cyan }
        if b > 135 && r < 120 && b - g > 75 { return .blue }
        if min(r, b) > 125 && g < 110 && abs(r - b) < 75 { return .purple }
        return nil
    }
}

func verify(_ path: URL, expected: Set<MediaColor>, text: String, physical: Bool = false, camera: Bool = false) throws {
    guard let source = CGImageSourceCreateWithURL(path as CFURL, nil),
          let image = CGImageSourceCreateImageAtIndex(source, 0, nil),
          let context = CGContext(data: nil, width: image.width, height: image.height, bitsPerComponent: 8,
                                   bytesPerRow: image.width * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                                   bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue)
    else { fatalError("Unable to decode " + path.path) }
    context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
    let pixels = context.data!.assumingMemoryBound(to: UInt8.self)
    let count = image.width * image.height
    var colors: [MediaColor: Int] = [:]
    var sampleCount = 0.0
    var luminance = 0.0
    var luminanceSquared = 0.0
    var backgroundCount = 0.0
    var backgroundLuminance = 0.0
    for i in stride(from: 0, to: count * 4, by: 4) {
        let x = (i / 4) % image.width
        let y = (i / 4) / image.width
        if physical && Double(y) > Double(image.height) * 0.33 && Double(y) < Double(image.height) * 0.62 {
            let value = (Double(pixels[i]) + Double(pixels[i + 1]) + Double(pixels[i + 2])) / 3
            if Double(x) > Double(image.width) * 0.79 && Double(x) < Double(image.width) * 0.94 {
                sampleCount += 1
                luminance += value
                luminanceSquared += value * value
            } else if Double(x) > Double(image.width) * 0.50 && Double(x) < Double(image.width) * 0.58 {
                backgroundCount += 1
                backgroundLuminance += value
            }
        }
        if (!physical || x < image.width / 2) && pixels[i + 3] > 240,
           let color = MediaColor.identify(Int(pixels[i]), Int(pixels[i + 1]), Int(pixels[i + 2])) {
            colors[color, default: 0] += 1
        }
    }
    for color in MediaColor.allCases {
        let fraction = Double(colors[color, default: 0]) / Double(count)
        precondition(expected.contains(color) ? fraction > 0.02 : fraction < 0.001,
                     "\(path.lastPathComponent) unexpected \(color) pixel fraction \(fraction)")
    }
    if physical {
        let mean = luminance / sampleCount
        let deviation = sqrt(max(0, luminanceSquared / sampleCount - mean * mean))
        let contrast = abs(mean - backgroundLuminance / backgroundCount)
        let hasCameraPixels = deviation > 2.0 || contrast > 12.0
        precondition(camera == hasCameraPixels,
                     "\(path.lastPathComponent) camera-region contrast \(contrast), deviation \(deviation)")
    }
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.customWords = ["r1", "r2"]
    try VNImageRequestHandler(cgImage: image).perform([request])
    let lines = request.results?.flatMap { $0.topCandidates(3).map { $0.string.lowercased() } } ?? []
    // Vision may read the Courier fixture's "1" glyph as a lowercase "l".
    let recognized = lines.contains(text) ||
        (!physical && text == "left r1 root" && lines.contains("left rl root"))
    precondition(recognized && !lines.contains { $0.contains("obsolete") },
                 "\(path.lastPathComponent) unexpected text: \(lines)")
    print("PASS: \(path.lastPathComponent) has matching text and only its revision’s media colors")
}

let directory = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
let platform = CommandLine.arguments[2]
let cases: [(String, Set<MediaColor>, String)] = [
    ("left-r1-before-update", [.red, .orange], "left r1 root"),
    ("right-r1-during-update", [.blue, .purple], "right r1 android include"),
    ("left-r2", [.green, .cyan], "left r2 ios include"),
    ("right-r1", [.blue, .purple], "right r1 android include"),
]
let physical = CommandLine.arguments.contains("--physical")
for (file, colors, text) in cases {
    let url = directory.appendingPathComponent("\(platform)-\(file).png")
    if physical {
        let left = file.hasPrefix("left")
        let (color, label): (MediaColor, String) = switch file {
        case "left-r1-before-update": (.red, "left r1")
        case "left-r2": (.green, "left r2")
        default: (.blue, "right r1")
        }
        try verify(url, expected: [color], text: label, physical: true, camera: left)
    } else {
        try verify(url, expected: colors, text: text)
    }
}
