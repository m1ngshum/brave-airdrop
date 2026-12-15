import AppKit

// Exercise real staging and delegate exits with a synthetic service. Never perform a share.
@main
struct ImageTest {
    static func main() throws {
        let frame = try readFrame(from: .standardInput)
        guard let request = try? Request(frame), let image = request.item as? PNG else {
            respond("error", id: nil, code: "INVALID_REQUEST")
            return
        }
        let parent = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
        let file = try stageImage(image, in: parent)
        let bytes = try Data(contentsOf: file)
        precondition(bytes == image.data && file.lastPathComponent == "AirDrop Image.png")
        for (url, expected) in [(file.deletingLastPathComponent(), 0o700), (file, 0o600)] {
            let attributes = try FileManager.default.attributesOfItem(atPath: url.path)
            precondition(attributes[.posixPermissions] as? Int == expected)
        }

        let service = NSSharingService(title: "Fixture", image: NSImage(), alternateImage: nil) {
            preconditionFailure("Unexpected share")
        }
        let delegate = Share(id: request.id, service: service, stagedFile: file)
        switch CommandLine.arguments[2] {
        case "shared":
            delegate.sharingService(service, didShareItems: [file])
        case "cancelled", "error":
            let code = CommandLine.arguments[2] == "cancelled" ? NSUserCancelledError : NSFileWriteUnknownError
            delegate.sharingService(service, didFailToShareItems: [file],
                                    error: NSError(domain: NSCocoaErrorDomain, code: code))
        case "disconnect":
            delegate.watchDisconnect(.standardInput)
            dispatchMain()
        default: preconditionFailure("Unexpected outcome")
        }
    }
}
