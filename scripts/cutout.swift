import Foundation
import Vision
import CoreImage
import AppKit

guard CommandLine.arguments.count >= 3 else {
    fputs("Usage: swift cutout.swift <input> <output.png> [mode: foreground|person]\n", stderr)
    exit(1)
}

let inputURL = URL(fileURLWithPath: CommandLine.arguments[1])
let outputURL = URL(fileURLWithPath: CommandLine.arguments[2])
let mode = CommandLine.arguments.count >= 4 ? CommandLine.arguments[3] : "foreground"

guard let ciInput = CIImage(contentsOf: inputURL) else {
    fputs("Failed to load image: \(inputURL.path)\n", stderr)
    exit(1)
}

let handler = VNImageRequestHandler(ciImage: ciInput, options: [:])
let ctx = CIContext(options: [.useSoftwareRenderer: false])
var maskCI: CIImage?

if mode == "foreground" {
    let req = VNGenerateForegroundInstanceMaskRequest()
    try handler.perform([req])
    guard let obs = req.results?.first else {
        fputs("No foreground instance found\n", stderr)
        exit(1)
    }
    let pb = try obs.generateScaledMaskForImage(forInstances: obs.allInstances, from: handler)
    maskCI = CIImage(cvPixelBuffer: pb)
} else {
    let req = VNGeneratePersonSegmentationRequest()
    req.qualityLevel = .accurate
    req.outputPixelFormat = kCVPixelFormatType_OneComponent8
    try handler.perform([req])
    guard let pb = req.results?.first?.pixelBuffer else {
        fputs("No person mask found\n", stderr)
        exit(1)
    }
    let rawMask = CIImage(cvPixelBuffer: pb)
    let sx = ciInput.extent.width / rawMask.extent.width
    let sy = ciInput.extent.height / rawMask.extent.height
    maskCI = rawMask.transformed(by: CGAffineTransform(scaleX: sx, y: sy))
}

guard let mask = maskCI else { exit(1) }

// Clean matte: slight edge de-fringe without losing hair strands
let transparent = CIImage(color: .clear).cropped(to: ciInput.extent)
guard let blend = CIFilter(name: "CIBlendWithMask") else { exit(1) }
blend.setValue(ciInput, forKey: kCIInputImageKey)
blend.setValue(transparent, forKey: kCIInputBackgroundImageKey)
blend.setValue(mask, forKey: kCIInputMaskImageKey)

guard let outCI = blend.outputImage?.cropped(to: ciInput.extent),
      let cgImg = ctx.createCGImage(outCI, from: ciInput.extent) else {
    fputs("Failed to render cutout\n", stderr)
    exit(1)
}

let rep = NSBitmapImageRep(cgImage: cgImg)
guard let pngData = rep.representation(using: .png, properties: [:]) else {
    fputs("Failed to encode PNG\n", stderr)
    exit(1)
}
try pngData.write(to: outputURL)
print("✓ Wrote \(outputURL.path) (\(cgImg.width)x\(cgImg.height), \(pngData.count / 1024) KB)")
