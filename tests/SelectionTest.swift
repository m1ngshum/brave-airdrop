import Foundation

@main
struct SelectionTest {
    static func main() throws {
        let text = "AirDrop 測試\nsecond line 🐱"
        try verifyFile(text)
        let source = "https://example.com/frame?term=%E7%95%8C"
        let selected = "  e\u{0301}\n" + text + "  "
        let request = try Request(JSONSerialization.data(withJSONObject: [
            "version": 1, "requestId": UUID().uuidString, "action": "share",
            "kind": "selectionWithSource", "payload": ["text": selected, "url": source]
        ]))
        guard let selection = request.item as? SelectionWithSource else {
            preconditionFailure("Expected a selection that always stages a file")
        }
        let expected = selected + "\n\n" + source
        precondition(Data(selection.contents.utf8) == Data(expected.utf8))
        try verifyFile(selection.contents)
    }

    static func verifyFile(_ text: String) throws {
        let file = try stageSelection(text)
        let directory = file.deletingLastPathComponent()
        defer { try? FileManager.default.removeItem(at: directory) }
        let bytes = try Data(contentsOf: file)
        precondition(bytes == Data(text.utf8))
        for (url, expected) in [(directory, 0o700), (file, 0o600)] {
            let attributes = try FileManager.default.attributesOfItem(atPath: url.path)
            precondition(attributes[.posixPermissions] as? Int == expected)
        }
    }
}
