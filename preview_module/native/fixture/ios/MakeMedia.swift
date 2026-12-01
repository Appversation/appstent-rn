// Generates short, solid-color H.264 fixture clips without external assets.
import AVFoundation
import CoreVideo
import Foundation

let directory = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
let colors: [(String, UInt32)] = [("left_r1", 0xffc02020), ("left_r2", 0xff20c030), ("right_r1", 0xff2030c0)]
for (name, color) in colors {
    let writer = try AVAssetWriter(outputURL: directory.appendingPathComponent(name + ".mp4"), fileType: .mp4)
    let side = 64
    let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
        AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: side, AVVideoHeightKey: side
    ])
    let adapter = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
        kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
        kCVPixelBufferWidthKey as String: side, kCVPixelBufferHeightKey as String: side
    ])
    writer.add(input)
    precondition(writer.startWriting())
    writer.startSession(atSourceTime: .zero)
    var pixelBuffer: CVPixelBuffer?
    precondition(CVPixelBufferPoolCreatePixelBuffer(nil, adapter.pixelBufferPool!, &pixelBuffer) == kCVReturnSuccess)
    let pixels = pixelBuffer!
    CVPixelBufferLockBaseAddress(pixels, [])
    let base = CVPixelBufferGetBaseAddress(pixels)!
    let stride = CVPixelBufferGetBytesPerRow(pixels)
    for y in 0..<side {
        base.advanced(by: y * stride).assumingMemoryBound(to: UInt32.self).update(repeating: color, count: side)
    }
    CVPixelBufferUnlockBaseAddress(pixels, [])
    for index in 0..<30 {
        while !input.isReadyForMoreMediaData { Thread.sleep(forTimeInterval: 0.005) }
        precondition(adapter.append(pixels, withPresentationTime: CMTime(value: Int64(index), timescale: 10)))
    }
    input.markAsFinished()
    let finished = DispatchSemaphore(value: 0)
    writer.finishWriting { finished.signal() }
    finished.wait()
    precondition(writer.status == .completed, String(describing: writer.error))
}
