#!/usr/bin/env python3
"""Copy the shared app files from static/ into phone/ (run after editing static/)."""
import os
import re
import shutil

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC, DST = os.path.join(ROOT, "static"), os.path.join(ROOT, "phone")
for f in ["planner.js", "finance.js", "ui.js", "app-core.js", "app-views.js", "styles.css", "icon-180.png", "icon-192.png", "icon-512.png"]:
    shutil.copyfile(os.path.join(SRC, f), os.path.join(DST, f))

html = open(os.path.join(SRC, "index.html"), encoding="utf-8").read()
html = html.replace('<script src="planner.js"></script>',
                    '<script>window.PP_STANDALONE = true;</script>\n  <script src="planner.js"></script>')
html = html.replace('<script>App.start();</script>',
                    '<script src="phone-ai.js"></script>\n  <script>App.start();</script>\n'
                    '  <script>if (\'serviceWorker\' in navigator && /^https?:/.test(location.protocol) && !(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform())) navigator.serviceWorker.register(\'sw.js\');</script>')
assert "PP_STANDALONE" in html
open(os.path.join(DST, "index.html"), "w", encoding="utf-8").write(html)

# bump the service-worker cache version so phones pick up the new files
sw = os.path.join(DST, "sw.js")
s = open(sw, encoding="utf-8").read()
s = re.sub(r"const VERSION = 'pp-v(\d+)';", lambda m: f"const VERSION = 'pp-v{int(m.group(1)) + 1}';", s)
open(sw, "w", encoding="utf-8").write(s)
print("phone/ updated")
