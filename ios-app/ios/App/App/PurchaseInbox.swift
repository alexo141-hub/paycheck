import Foundation
import UIKit
import Capacitor
import AppIntents

// MARK: - Queue

/// Purchases waiting for the web app to pick them up. Kept in UserDefaults so they
/// survive until the next time the app is opened (the Shortcuts action can run while
/// the app is closed).
enum PurchaseQueue {
    private static let key = "pendingPurchases"
    private static let lock = NSLock()
    static let changed = Notification.Name("PurchaseQueueChanged")

    static func all() -> [[String: Any]] {
        UserDefaults.standard.array(forKey: key) as? [[String: Any]] ?? []
    }

    static func add(amount: String, merchant: String?, card: String?) {
        lock.lock()
        var items = all()
        items.append([
            "id": UUID().uuidString,
            "amount": amount,
            "merchant": merchant ?? "",
            "card": card ?? "",
            "ts": Date().timeIntervalSince1970 * 1000,
        ])
        if items.count > 500 { items.removeFirst(items.count - 500) }
        UserDefaults.standard.set(items, forKey: key)
        lock.unlock()
        DispatchQueue.main.async { NotificationCenter.default.post(name: changed, object: nil) }
    }

    static func remove(ids: Set<String>) {
        lock.lock()
        let items = all().filter { !ids.contains(($0["id"] as? String) ?? "") }
        UserDefaults.standard.set(items, forKey: key)
        lock.unlock()
    }

    /// paycheckplanner://log?amount=4.75&merchant=Starbucks
    @discardableResult
    static func handle(url: URL) -> Bool {
        guard url.scheme?.lowercased() == "paycheckplanner", url.host?.lowercased() == "log",
              let q = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems,
              let amount = q.first(where: { $0.name == "amount" })?.value, !amount.isEmpty else { return false }
        add(amount: amount,
            merchant: q.first(where: { $0.name == "merchant" })?.value,
            card: q.first(where: { $0.name == "card" })?.value)
        return true
    }
}

// MARK: - Bridge to the web app

@objc(PurchaseInboxPlugin)
public class PurchaseInboxPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PurchaseInboxPlugin"
    public let jsName = "PurchaseInbox"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pending", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ack", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "shareFile", returnType: CAPPluginReturnPromise),
    ]
    private var observer: NSObjectProtocol?

    override public func load() {
        observer = NotificationCenter.default.addObserver(forName: PurchaseQueue.changed, object: nil, queue: .main) { [weak self] _ in
            self?.notifyListeners("purchase", data: [:])
        }
    }

    deinit {
        if let observer = observer { NotificationCenter.default.removeObserver(observer) }
    }

    /// Returns queued purchases. They stay queued until `ack` confirms the web app saved them.
    @objc func pending(_ call: CAPPluginCall) {
        let items: JSArray = PurchaseQueue.all().map { d -> JSValue in
            var o = JSObject()
            o["id"] = (d["id"] as? String) ?? ""
            o["amount"] = (d["amount"] as? String) ?? ""
            o["merchant"] = (d["merchant"] as? String) ?? ""
            o["card"] = (d["card"] as? String) ?? ""
            o["ts"] = (d["ts"] as? Double) ?? 0
            return o
        }
        call.resolve(["items": items])
    }

    @objc func ack(_ call: CAPPluginCall) {
        let ids = (call.getArray("ids") ?? []).compactMap { $0 as? String }
        PurchaseQueue.remove(ids: Set(ids))
        call.resolve()
    }

    /// Opens the share sheet for a text file (backups, calendar export).
    @objc func shareFile(_ call: CAPPluginCall) {
        let name = (call.getString("name") ?? "export.txt").replacingOccurrences(of: "/", with: "-")
        let text = call.getString("text") ?? ""
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(name)
        do {
            try text.write(to: url, atomically: true, encoding: .utf8)
        } catch {
            call.reject("Could not write file")
            return
        }
        DispatchQueue.main.async { [weak self] in
            guard let vc = self?.bridge?.viewController else { call.reject("No view"); return }
            let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            sheet.popoverPresentationController?.sourceView = vc.view
            sheet.popoverPresentationController?.sourceRect = CGRect(x: vc.view.bounds.midX, y: vc.view.bounds.maxY - 40, width: 1, height: 1)
            sheet.completionWithItemsHandler = { _, _, _, _ in call.resolve() }
            vc.present(sheet, animated: true)
        }
    }
}

/// The app's web view, with the PurchaseInbox bridge registered.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(PurchaseInboxPlugin())
    }
}

// MARK: - Shortcuts action

/// "Log Purchase" — shows up in the Shortcuts app. Pair it with a Wallet
/// "Transaction" automation to log every Apple Pay tap without opening the app.
struct LogPurchaseIntent: AppIntent {
    static let title: LocalizedStringResource = "Log Purchase"
    static let description = IntentDescription("Logs a purchase in Paycheck Planner. Use it in a Wallet “Transaction” automation.")
    static let openAppWhenRun: Bool = false

    @Parameter(title: "Amount")
    var amount: String

    @Parameter(title: "Merchant")
    var merchant: String?

    @Parameter(title: "Card")
    var card: String?

    static var parameterSummary: some ParameterSummary {
        Summary("Log \(\.$amount) at \(\.$merchant)") {
            \.$card
        }
    }

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let amt = amount.trimmingCharacters(in: .whitespacesAndNewlines)
        guard amt.rangeOfCharacter(from: .decimalDigits) != nil else {
            return .result(dialog: "No amount to log.")
        }
        let m = merchant?.trimmingCharacters(in: .whitespacesAndNewlines)
        PurchaseQueue.add(amount: amt, merchant: m, card: card)
        if let m = m, !m.isEmpty {
            return .result(dialog: "Logged \(amt) at \(m).")
        }
        return .result(dialog: "Logged \(amt).")
    }
}

struct PaycheckPlannerShortcuts: AppShortcutsProvider {
    @AppShortcutsBuilder
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: LogPurchaseIntent(),
            phrases: ["Log a purchase in \(.applicationName)"],
            shortTitle: "Log Purchase",
            systemImageName: "creditcard"
        )
    }
}
