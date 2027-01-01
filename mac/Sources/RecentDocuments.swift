import AppKit
import WebKit

/// Paperlane's own Open Recent list.
///
/// `NSDocumentController` is still told about each file, but its list is not
/// enough on its own. Local builds are ad-hoc signed, and macOS clears that
/// shared list when the signature changes. The welcome screen and drag-and-drop
/// also used to open a PDF without ever handing the shell a file URL. This
/// store keeps the paths the shell has actually opened, keyed by bundle id.
enum RecentDocuments {
    private static let key = "recentDocumentPaths"
    private static let limit = 10

    static func urls() -> [URL] {
        var seen = Set<String>()
        var result: [URL] = []

        func append(_ url: URL) {
            let standardized = url.standardizedFileURL
            guard standardized.isFileURL else { return }
            guard seen.insert(standardized.path).inserted else { return }
            guard FileManager.default.fileExists(atPath: standardized.path) else { return }
            result.append(standardized)
        }

        for path in UserDefaults.standard.stringArray(forKey: key) ?? [] {
            append(URL(fileURLWithPath: path))
        }
        // Files noted by an older build may still be in the system list.
        for url in NSDocumentController.shared.recentDocumentURLs {
            append(url)
        }
        return Array(result.prefix(limit))
    }

    static func note(_ url: URL) {
        let standardized = url.standardizedFileURL
        guard standardized.isFileURL else { return }
        var paths = (UserDefaults.standard.stringArray(forKey: key) ?? []).filter {
            URL(fileURLWithPath: $0).standardizedFileURL.path != standardized.path
        }
        paths.insert(standardized.path, at: 0)
        if paths.count > limit { paths = Array(paths.prefix(limit)) }
        UserDefaults.standard.set(paths, forKey: key)
        NSDocumentController.shared.noteNewRecentDocumentURL(standardized)
    }

    static func clear() {
        UserDefaults.standard.removeObject(forKey: key)
        NSDocumentController.shared.clearRecentDocuments(nil)
    }
}

/// Takes PDF drops before the page does, so the shell sees the file URL and
/// can put it in Open Recent. The page only receives a nameless File object.
final class PaperlaneWebView: WKWebView {
    var onOpenPDFs: (([URL]) -> Void)?

    override init(frame: CGRect, configuration: WKWebViewConfiguration) {
        super.init(frame: frame, configuration: configuration)
        registerForDraggedTypes([.fileURL])
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    private func pdfURLs(from sender: NSDraggingInfo) -> [URL]? {
        let options: [NSPasteboard.ReadingOptionKey: Any] = [
            .urlReadingFileURLsOnly: true,
        ]
        guard let urls = sender.draggingPasteboard.readObjects(
            forClasses: [NSURL.self], options: options) as? [URL]
        else { return nil }
        let pdfs = urls.filter { $0.pathExtension.lowercased() == "pdf" }
        return pdfs.isEmpty ? nil : pdfs
    }

    override func draggingEntered(_ sender: NSDraggingInfo) -> NSDragOperation {
        if pdfURLs(from: sender) != nil { return .copy }
        return super.draggingEntered(sender)
    }

    override func draggingUpdated(_ sender: NSDraggingInfo) -> NSDragOperation {
        if pdfURLs(from: sender) != nil { return .copy }
        return super.draggingUpdated(sender)
    }

    override func prepareForDragOperation(_ sender: NSDraggingInfo) -> Bool {
        if pdfURLs(from: sender) != nil { return true }
        return super.prepareForDragOperation(sender)
    }

    override func performDragOperation(_ sender: NSDraggingInfo) -> Bool {
        if let urls = pdfURLs(from: sender) {
            onOpenPDFs?(urls)
            return true
        }
        return super.performDragOperation(sender)
    }
}
