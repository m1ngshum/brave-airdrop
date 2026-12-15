import Foundation

enum InvalidRequest: Error { case invalid }

struct SelectionWithSource {
    let contents: String
}

struct Request {
    let id: String
    let item: Any?

    init(_ data: Data) throws {
        guard let json = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              let version = json["version"] as? NSNumber,
              CFGetTypeID(version) != CFBooleanGetTypeID(), version.doubleValue == 1,
              let id = json["requestId"] as? String, id.utf8.count == 36, UUID(uuidString: id) != nil,
              let action = json["action"] as? String else { throw InvalidRequest.invalid }
        self.id = id
        if action == "ping", Set(json.keys) == ["version", "requestId", "action"] {
            item = nil
            return
        }
        guard action == "share", Set(json.keys) == ["version", "requestId", "action", "kind", "payload"],
              let kind = json["kind"] as? String, let payload = json["payload"] as? [String: String]
              else { throw InvalidRequest.invalid }
        switch kind {
        case "url":
            guard payload.count == 1, let value = payload["url"] else { throw InvalidRequest.invalid }
            item = try Self.validatedURL(value)
        case "png":
            guard payload.count == 1, let base64 = payload["base64"] else { throw InvalidRequest.invalid }
            item = try PNG(base64: base64)
        case "text":
            guard payload.count == 1, let value = payload["text"], !value.isEmpty,
                  value.utf8.count <= 16384 else { throw InvalidRequest.invalid }
            item = value
        case "selectionWithSource":
            guard payload.count == 2, let text = payload["text"], !text.isEmpty,
                  let source = payload["url"],
                  text.utf8.count + 2 + source.utf8.count <= 16384
                  else { throw InvalidRequest.invalid }
            _ = try Self.validatedURL(source)
            item = SelectionWithSource(contents: text + "\n\n" + source)
        default: throw InvalidRequest.invalid
        }
    }

    private static func validatedURL(_ value: String) throws -> URL {
        guard value.utf8.count <= 8192, !value.unicodeScalars.contains(where: {
            CharacterSet.whitespacesAndNewlines.contains($0) || CharacterSet.controlCharacters.contains($0)
        }), let url = URL(string: value, encodingInvalidCharacters: false),
        let scheme = url.scheme?.lowercased(), ["http", "https"].contains(scheme),
        let host = url.host(), !host.isEmpty, url.user == nil, url.password == nil
        else { throw InvalidRequest.invalid }
        return url
    }
}

import CoreFoundation

func readExactly(_ count: Int, from handle: FileHandle) throws -> Data {
    var result = Data()
    while result.count < count {
        guard let chunk = try handle.read(upToCount: count - result.count), !chunk.isEmpty
        else { throw InvalidRequest.invalid }
        result.append(chunk)
    }
    return result
}

func readFrame(from handle: FileHandle) throws -> Data {
    let header = try readExactly(4, from: handle)
    let count = header.enumerated().reduce(0) { $0 | (Int($1.element) << (8 * $1.offset)) }
    guard (1...131072).contains(count) else { throw InvalidRequest.invalid }
    let body = try readExactly(count, from: handle)
    // JSONSerialization also accepts UTF-16/32. Raw NUL bytes are invalid in UTF-8 JSON.
    guard !body.contains(0), String(data: body, encoding: .utf8) != nil else { throw InvalidRequest.invalid }
    return body
}

@discardableResult
func respond(_ status: String, id: String?, code: String? = nil) -> Bool {
    var reply: [String: Any] = ["version": 1, "requestId": id as Any? ?? NSNull(), "status": status]
    if status == "ready" { reply["capabilities"] = ["selectionWithSource", "png"] }
    if let code { reply["error"] = ["code": code] }
    do {
        let data = try JSONSerialization.data(withJSONObject: reply)
        var length = UInt32(data.count).littleEndian
        try FileHandle.standardOutput.write(contentsOf: withUnsafeBytes(of: &length) { Data($0) } + data)
        return true
    } catch {
        return false
    }
}

func stageSelection(_ text: String, in parent: URL = FileManager.default.temporaryDirectory) throws -> URL {
    try stageFile(Data(text.utf8), named: "AirDrop Selection.txt", in: parent)
}

func stageImage(_ image: PNG, in parent: URL = FileManager.default.temporaryDirectory) throws -> URL {
    try stageFile(image.data, named: "AirDrop Image.png", in: parent)
}

private func stageFile(_ data: Data, named name: String, in parent: URL) throws -> URL {
    let directory = parent.appendingPathComponent("brave-airdrop-" + UUID().uuidString, isDirectory: true)
    let files = FileManager.default
    try files.createDirectory(at: directory, withIntermediateDirectories: false,
                              attributes: [.posixPermissions: 0o700])
    let file = directory.appendingPathComponent(name)
    do {
        try data.write(to: file, options: .withoutOverwriting)
        try files.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)
        return file
    } catch {
        try? files.removeItem(at: directory)
        throw error
    }
}
