// Finds faces in a photo with Apple's Vision framework, on this Mac only. Prints JSON boxes as
// fractions of the width and height, top-left origin, largest face first.
// Usage: xcrun swift app/media/faces.swift photo.png
import Foundation
import Vision

let url = URL(fileURLWithPath: CommandLine.arguments[1])
let request = VNDetectFaceRectanglesRequest()
do { try VNImageRequestHandler(url: url).perform([request]) } catch { FileHandle.standardError.write("\(error)\n".data(using: .utf8)!); exit(1) }
func round4(_ v: CGFloat) -> Double { return Double((v * 10000).rounded() / 10000) }
var boxes: [[Double]] = []
for face in request.results ?? [] {
  let b: CGRect = face.boundingBox
  boxes.append([round4(b.minX), round4(1 - b.maxY), round4(b.width), round4(b.height)])
}
boxes.sort { (p: [Double], q: [Double]) -> Bool in p[2] * p[3] > q[2] * q[3] }
print(String(data: try! JSONSerialization.data(withJSONObject: boxes), encoding: .utf8)!)
