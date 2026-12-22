import Foundation
import Vision

let image = URL(fileURLWithPath: CommandLine.arguments[1])
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.recognitionLanguages = ["en-US"]
try VNImageRequestHandler(url: image, options: [:]).perform([request])
let text = (request.results ?? []).compactMap {
    $0.topCandidates(1).first?.string
}.joined(separator: " ").lowercased()
let matches = CommandLine.arguments.dropFirst(2).allSatisfy { text.contains($0) }
exit(matches ? 0 : 1)
