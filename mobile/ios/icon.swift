// Export the existing HH artwork as the opaque icon required by this iOS asset catalog.
import Foundation
import CoreGraphics
import ImageIO

let sourceURL = URL(fileURLWithPath: CommandLine.arguments[1]) as CFURL
let targetURL = URL(fileURLWithPath: CommandLine.arguments[2]) as CFURL
let rgb = CGColorSpace(name: CGColorSpace.sRGB)!
let size = 1024
let bounds = CGRect(x: 0, y: 0, width: CGFloat(size), height: CGFloat(size))
guard let source = CGImageSourceCreateWithURL(sourceURL, nil),
      let logo = CGImageSourceCreateImageAtIndex(source, 0, nil),
      logo.width == logo.height,
      let canvas = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8,
                             bytesPerRow: 0, space: rgb, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue),
      let output = CGImageDestinationCreateWithURL(targetURL, "public.png" as CFString, 1, nil)
else { fatalError("Cannot prepare HH icon") }
canvas.setFillColor(red: 15.0 / 255, green: 39.0 / 255, blue: 15.0 / 255, alpha: 1)
canvas.fill(bounds)
canvas.interpolationQuality = .high
canvas.draw(logo, in: bounds)
CGImageDestinationAddImage(output, canvas.makeImage()!, nil)
guard CGImageDestinationFinalize(output) else { fatalError("Cannot export HH icon") }
