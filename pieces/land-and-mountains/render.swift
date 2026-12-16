// Encodes the reel's frames into an Instagram-ready MP4 with the original track, using only what macOS has built in (AVFoundation).
// The dev server runs it (vite.config.js) and feeds it frames from render.js on standard input: raw RGBA, 1080 x 1920, bottom row first.
// swift render.swift <out.mp4> <track.wav> <from> <to> <fps> <fade>: the track from `from` to `to` seconds, its last `fade` seconds faded out
import AVFoundation
import Accelerate

let arg = CommandLine.arguments
let out = URL(fileURLWithPath: arg[1]), track = URL(fileURLWithPath: arg[2])
let from = Double(arg[3])!, to = Double(arg[4])!, fps = Int32(arg[5])!, fade = Double(arg[6])!
let W = 1080, H = 1920
let BITRATE = 24_000_000, AUDIO_BITRATE = 320_000 // well above what Instagram keeps, so its own encode starts from a clean copy; AAC's highest
let silent = out.deletingPathExtension().appendingPathExtension("frames.mov")
for u in [silent, out] { try? FileManager.default.removeItem(at: u) }

func finish(_ writer: AVAssetWriter) {
  let done = DispatchSemaphore(value: 0)
  writer.finishWriting { done.signal() }
  done.wait()
  if writer.status != .completed { fatalError("writing \(writer.outputURL.lastPathComponent): \(String(describing: writer.error))") }
}

// 1. the frames, as H.264 tagged as HD video's colours
let frames = try AVAssetWriter(outputURL: silent, fileType: .mov)
let picture = AVAssetWriterInput(mediaType: .video, outputSettings: [
  AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: W, AVVideoHeightKey: H,
  AVVideoColorPropertiesKey: [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2, AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2, AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2],
  AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: BITRATE, AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
                                    AVVideoMaxKeyFrameIntervalKey: Int(fps) * 2, AVVideoExpectedSourceFrameRateKey: Int(fps)],
])
let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: picture, sourcePixelBufferAttributes: [
  kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferWidthKey as String: W, kCVPixelBufferHeightKey as String: H,
])
frames.add(picture)
frames.startWriting()
frames.startSession(atSourceTime: .zero)
let raw = UnsafeMutableRawPointer.allocate(byteCount: W * H * 4, alignment: 64)
var count: Int64 = 0
while fread(raw, 1, W * H * 4, stdin) == W * H * 4 {
  var buffer: CVPixelBuffer?
  CVPixelBufferPoolCreatePixelBuffer(nil, adaptor.pixelBufferPool!, &buffer)
  let pb = buffer!
  CVPixelBufferLockBaseAddress(pb, [])
  var src = vImage_Buffer(data: raw, height: vImagePixelCount(H), width: vImagePixelCount(W), rowBytes: W * 4)
  var dst = vImage_Buffer(data: CVPixelBufferGetBaseAddress(pb), height: vImagePixelCount(H), width: vImagePixelCount(W), rowBytes: CVPixelBufferGetBytesPerRow(pb))
  vImageVerticalReflect_ARGB8888(&src, &dst, vImage_Flags(kvImageNoFlags))
  vImagePermuteChannels_ARGB8888(&dst, &dst, [2, 1, 0, 3], vImage_Flags(kvImageNoFlags)) // RGBA to BGRA
  CVPixelBufferUnlockBaseAddress(pb, [])
  while !picture.isReadyForMoreMediaData { usleep(1000) }
  if !adaptor.append(pb, withPresentationTime: CMTime(value: count, timescale: fps)) { fatalError("frame \(count): \(String(describing: frames.error))") }
  count += 1
}
picture.markAsFinished()
finish(frames)
if count == 0 { fatalError("no frames came in") }

// 2. the frames as they are, with the track's stretch beside them in AAC
let length = CMTime(value: count, timescale: fps), seconds = length.seconds, start = CMTime(seconds: from, preferredTimescale: 44100)
let encoded = AVURLAsset(url: silent), original = AVURLAsset(url: track) // held here: a track only weakly keeps its file open
let video = encoded.tracks(withMediaType: .video)[0]
let pictures = try AVAssetReader(asset: encoded), sounds = try AVAssetReader(asset: original)
let pictureOut = AVAssetReaderTrackOutput(track: video, outputSettings: nil) // passed through as encoded
let soundOut = AVAssetReaderTrackOutput(track: original.tracks(withMediaType: .audio)[0], outputSettings: [
  AVFormatIDKey: kAudioFormatLinearPCM, AVLinearPCMBitDepthKey: 32, AVLinearPCMIsFloatKey: true, AVLinearPCMIsNonInterleaved: false, AVLinearPCMIsBigEndianKey: false,
  AVSampleRateKey: 44100, AVNumberOfChannelsKey: 2,
])
sounds.timeRange = CMTimeRange(start: start, duration: length)
pictures.add(pictureOut)
sounds.add(soundOut)
// how loud the track is `t` seconds into the video: a fiftieth of a second's way in where it's cut in, so it doesn't click, and the fade out
func gain(_ t: Double) -> Float { Float(max(0, min(1, from > 0 ? t / 0.02 : 1, fade > 0 ? (seconds - t) / fade : 1))) }
// a stretch of the track, faded and moved to its time in the video
func shaped(_ sample: CMSampleBuffer) -> CMSampleBuffer {
  let at = CMTimeSubtract(CMSampleBufferGetPresentationTimeStamp(sample), start), n = CMSampleBufferGetNumSamples(sample)
  var size = 0, data: UnsafeMutablePointer<CChar>?
  CMBlockBufferGetDataPointer(CMSampleBufferGetDataBuffer(sample)!, atOffset: 0, lengthAtOffsetOut: &size, totalLengthOut: nil, dataPointerOut: &data)
  precondition(size >= n * 8, "the track's samples aren't in one piece")
  let values = UnsafeMutableRawPointer(data!).assumingMemoryBound(to: Float.self)
  for i in 0..<n { let g = gain(at.seconds + Double(i) / 44100); values[2 * i] *= g; values[2 * i + 1] *= g }
  var timing = CMSampleTimingInfo(duration: CMTime(value: 1, timescale: 44100), presentationTimeStamp: at, decodeTimeStamp: .invalid), moved: CMSampleBuffer?
  CMSampleBufferCreateCopyWithNewTiming(allocator: nil, sampleBuffer: sample, sampleTimingEntryCount: 1, sampleTimingArray: &timing, sampleBufferOut: &moved)
  return moved!
}
let writer = try AVAssetWriter(outputURL: out, fileType: .mp4)
writer.shouldOptimizeForNetworkUse = true // the index goes first, so it starts playing before it has all loaded
let pictureIn = AVAssetWriterInput(mediaType: .video, outputSettings: nil, sourceFormatHint: (video.formatDescriptions[0] as! CMFormatDescription))
let soundIn = AVAssetWriterInput(mediaType: .audio, outputSettings: [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 44100, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: AUDIO_BITRATE])
writer.add(pictureIn)
writer.add(soundIn)
pictures.startReading()
sounds.startReading()
writer.startWriting()
writer.startSession(atSourceTime: .zero)
let both = DispatchGroup()
for (input, output, reader, shape) in [(pictureIn, pictureOut, pictures, { $0 }), (soundIn, soundOut, sounds, shaped)] as [(AVAssetWriterInput, AVAssetReaderOutput, AVAssetReader, (CMSampleBuffer) -> CMSampleBuffer)] {
  both.enter()
  input.requestMediaDataWhenReady(on: DispatchQueue(label: input.mediaType.rawValue)) {
    while input.isReadyForMoreMediaData {
      guard let sample = output.copyNextSampleBuffer() else {
        if reader.status == .failed { fatalError("reading: \(String(describing: reader.error))") }
        input.markAsFinished(); both.leave(); return
      }
      if !input.append(shape(sample)) { fatalError("writing: \(String(describing: writer.error))") }
    }
  }
}
both.wait()
writer.endSession(atSourceTime: length)
finish(writer)
try? FileManager.default.removeItem(at: silent)
let folder = out.deletingLastPathComponent() // and the copy macOS leaves behind when it moves the index to the front
for name in (try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? [] where name.hasPrefix(out.lastPathComponent + ".sb-") {
  try? FileManager.default.removeItem(at: folder.appendingPathComponent(name))
}
print("rendered \(count) frames (\(String(format: "%.2f", Double(count) / Double(fps))) s) to \(out.path)")
