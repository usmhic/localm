"""Take the README pictures with Playwright. Called by run.sh."""

import argparse
import html
import re
from pathlib import Path

from playwright.sync_api import sync_playwright

ANSI = re.compile(r"\x1b\[(\d+)m")
COLORS = {"32": "#4ade80", "31": "#f87171", "33": "#facc15", "1": None}


def terminal_html(text: str, title: str) -> str:
    """Render captured terminal output (with simple ANSI colours) as a terminal window."""
    out, open_span = [], False
    pos = 0
    for match in ANSI.finditer(text):
        out.append(html.escape(text[pos:match.start()]))
        code = match.group(1)
        if open_span:
            out.append("</span>")
            open_span = False
        if code in COLORS and COLORS[code]:
            out.append(f'<span style="color:{COLORS[code]}">')
            open_span = True
        pos = match.end()
    out.append(html.escape(text[pos:]))
    if open_span:
        out.append("</span>")
    body = "".join(out).rstrip()
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>
body {{ margin: 0; padding: 32px; background: #e5e7eb; font-family: ui-monospace, 'DejaVu Sans Mono', monospace; }}
.win {{ width: 900px; border-radius: 10px; overflow: hidden; box-shadow: 0 12px 32px rgba(0,0,0,.25); }}
.bar {{ background: #374151; padding: 10px 14px; display: flex; gap: 8px; align-items: center; }}
.dot {{ width: 12px; height: 12px; border-radius: 50%; }}
.title {{ color: #d1d5db; font-size: 13px; margin-left: 12px; }}
pre {{ margin: 0; background: #111827; color: #e5e7eb; padding: 18px 20px; font-size: 14px; line-height: 1.55; white-space: pre-wrap; }}
.prompt {{ color: #93c5fd; }}
</style></head><body><div class="win" id="win">
<div class="bar"><span class="dot" style="background:#f87171"></span><span class="dot" style="background:#facc15"></span>
<span class="dot" style="background:#4ade80"></span><span class="title">{html.escape(title)}</span></div>
<pre><span class="prompt">$</span> scripts/e2e.sh
{body}</pre></div></body></html>"""


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    parser.add_argument("--terminal", required=True)
    parser.add_argument("--swagger", required=True)
    parser.add_argument("--grafana", required=True)
    args = parser.parse_args()
    out = Path(args.out)

    with sync_playwright() as p:
        browser = p.chromium.launch()

        page = browser.new_page(viewport={"width": 1000, "height": 600}, device_scale_factor=2)
        page.set_content(terminal_html(Path(args.terminal).read_text(), "LocalM end-to-end check"))
        page.locator("#win").screenshot(path=str(out / "e2e-terminal.png"))
        page.close()

        page = browser.new_page(viewport={"width": 1280, "height": 860}, device_scale_factor=1.5)
        page.goto(args.swagger, wait_until="networkidle")
        page.wait_for_selector(".opblock", timeout=20000)
        page.screenshot(path=str(out / "swagger-ui.png"))
        page.close()

        page = browser.new_page(viewport={"width": 1600, "height": 1130}, device_scale_factor=1.25)
        page.goto(args.grafana, wait_until="networkidle")
        page.wait_for_selector("[data-viz-panel-key], .react-grid-item", timeout=30000)
        page.wait_for_timeout(8000)  # let every panel query and draw
        page.screenshot(path=str(out / "grafana-dashboard.png"))
        page.close()

        browser.close()


if __name__ == "__main__":
    main()
