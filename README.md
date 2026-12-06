# Accessibility Audit: WCAG 2.2 with Claude

A Chrome extension, a headless collector and a Claude skill that work together to audit a
web page against **WCAG 2.2 (A and AA, with AAA notes)**.

1. The **collector** reads a page's DOM and computed styles into a JSON "blueprint": images, headings, landmarks, links, buttons, form fields, ARIA, tables, media, colour contrast, typography, focus behaviour, target sizes, text-spacing and reflow results.
2. The **Claude skill** (`accessibility-audit`) reads that JSON, verifies the signals, and writes a prioritised report with selectors, evidence and fixes.

You can feed the skill in two ways:

| Route | Best for | Steps |
|---|---|---|
| **URL, one prompt** | Public pages and staging sites | Give Claude the URL. It runs the collector itself and returns the report. |
| **Extension JSON** | Pages behind a login, a specific UI state, or any browser session | Click the extension icon, attach the downloaded JSON to Claude. |

> The report is an automated-signal review plus Claude's judgement. It is **not** a conformance
> statement. Keyboard, screen-reader and zoom testing are still needed; the report lists what
> the data cannot cover.

## Repository layout

```
AccessibilityAIScanner/
├── extension/                      Chrome extension (Manifest V3), load unpacked
│   ├── manifest.json
│   ├── background.js               toolbar click → injects collector + downloader
│   ├── collector.js                single source of truth for data collection
│   └── content.js                  downloads page-blueprint-<title>.json
├── skill/
│   └── accessibility-audit/        the Claude skill: install this folder
│       ├── SKILL.md                workflow + report format
│       ├── references/
│       │   ├── wcag22-checklist.md signal → WCAG 2.2 SC map, severity, fixes, coverage
│       │   └── blueprint-schema.md JSON field reference and known limits
│       └── scripts/
│           ├── collect.mjs         URL → blueprint JSON (headless Chrome via Playwright)
│           ├── collector.js        synced copy of extension/collector.js
│           └── package.json
├── examples/test-page.html         deliberately inaccessible page for smoke tests
├── tools/sync.mjs                  keeps the skill's collector.js in step with the extension's
└── package.json
```

`extension/collector.js` is the only place the collection logic lives. After editing it, run
`npm run sync` so the skill's copy matches (`npm run check` verifies this, for CI or a pre-commit hook).

## Quick start

Requirements: Google Chrome, Node.js 18+.

```bash
git clone <your-repo-url> AccessibilityAIScanner
cd AccessibilityAIScanner
npm run setup        # syncs collector.js and installs playwright-core for the skill's CLI
npm run demo         # smoke test: collects examples/test-page.html
```

### 1. Install the skill

**Claude Code (CLI or desktop Code tab)** (supports the one-prompt URL route):

```bash
mkdir -p ~/.claude/skills
cp -R skill/accessibility-audit ~/.claude/skills/
npm --prefix ~/.claude/skills/accessibility-audit/scripts install   # once
```

Use a project-level `.claude/skills/` instead of `~/.claude/skills/` to share it with a repo.
Start a new session and the skill appears as `accessibility-audit`.

**claude.ai / Claude desktop (chat)**: zip the folder and upload it under Settings → Capabilities → Skills:

```bash
cd skill && zip -r accessibility-audit.zip accessibility-audit -x "*/node_modules/*"
```

Chat sessions often cannot reach the network or run Chrome, so use the extension route there.

### 2. Install the extension (for the JSON route)

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select the `extension/` folder.
3. To audit local `file://` pages, open the extension's details and enable **Allow access to file URLs**.

## Using it

### Route A: give Claude a URL (fewest steps)

In Claude Code:

> Run an accessibility audit on https://example.com/checkout

Claude runs one command, reads the JSON it produces, and returns the report. The command is also usable
on its own:

```bash
node skill/accessibility-audit/scripts/collect.mjs https://example.com/checkout
# → a11y-blueprints/page-blueprint-example_com_checkout.json
```

Options: `--width 390 --height 844` (mobile), `--wait 3000` (slow SPAs), `--screenshot`,
`--out <dir>`, `--channel chrome|msedge|chromium`, `--no-focus-probe`, `--no-text-spacing`,
`--storage-state <file>` (Playwright login state). Several URLs can be passed in one call.

Pages that need a login or block automated browsers: use Route B, or log in once with Playwright and
pass the saved `--storage-state`.

### Route B: export with the extension, then hand the JSON to Claude

1. Open the page, **get it into the state you want audited** (menu open, error shown, dialog visible).
2. Click the **Accessibility Blueprint Exporter** icon. The badge shows `OK` and `page-blueprint-<title>.json` downloads.
3. In Claude, attach the file and say:

   > Use the accessibility-audit skill on this blueprint.

You can attach several files (one per page) in one go; ask Claude to also check Consistent Help (3.2.6) across them.

### What you get

A Markdown report: summary and severity counts, a findings table (severity, WCAG success criterion and level,
location, problem, fix), details with evidence for Critical and Serious items, items needing manual
verification, AAA notes, and the list of criteria the data cannot assess. Ask Claude to save it as a file.
The skill deliberately does not create tickets.

## What is checked

| Area | WCAG 2.2 criteria (examples) |
|---|---|
| Text alternatives | 1.1.1 alt text, decorative vs informative, icon-only links, SVG/canvas |
| Structure | 1.3.1 headings, landmarks, tables, grouped inputs; 2.4.1 skip links; 2.4.2 titles; 3.1.1 language |
| Colour & text | 1.4.3 contrast (with alpha, opacity, ancestor backgrounds), 1.4.4 zoom, 1.4.10 reflow at 320px, 1.4.11 control boundaries, 1.4.12 text spacing |
| Controls | 2.1.1 keyboard, 2.4.4 link purpose, 2.5.3 label in name, 4.1.2 names/roles/ARIA validity |
| Focus (new in 2.2 marked ★) | 2.4.7 focus visible, ★2.4.11 focus not obscured, 2.4.13 focus appearance (AAA) |
| Pointer (★) | ★2.5.7 dragging alternatives, ★2.5.8 target size (24px) |
| Forms & auth | 1.3.5 autocomplete, 3.3.1, 3.3.2 labels, ★3.3.8 accessible authentication (paste blocking, CAPTCHA), ★3.2.6 consistent help |
| Media & motion | 1.2.2 captions track, 1.4.2 autoplay audio, 2.2.2 pause/stop, reduced motion |

4.1.1 Parsing is obsolete in WCAG 2.2 and is not reported.

## Known limits

- Contrast over images, gradients or video is flagged as *unverified*, not failed.
- Shadow DOM and cross-origin iframes are not entered. Open menus, modals and error states are only seen if they are open when you export.
- The focus probe uses programmatic focus, which can differ from real keyboard focus on sites that rely on `:focus-visible`; treat a single hit as "verify with the keyboard".
- 2.5.8's spacing exception is judged by Claude from rectangles, not computed exactly.
- Criteria such as keyboard traps, reading order, captions' accuracy, audio description, flashing and orientation need manual testing.
- The headless collector records the page as a fresh visitor with no cookies unless you pass `--storage-state`.

## Development

```bash
npm run sync     # copy extension/collector.js into the skill
npm run check    # fail if the copies differ
npm run demo     # collect the fixture page and print a signal summary
```

`examples/test-page.html` contains one deliberate failure per signal (comments in the file list
which). Run `npm run demo`, then ask Claude to audit the generated JSON to see the full skill output.
After editing the collector, reload the extension at `chrome://extensions`.

## Changes from v1

v1 exported images, typography and form labels only. v2 adds structure, names and roles, ARIA,
contrast, focus, target size, text spacing, reflow, media, tables, authentication hints and
per-item signals, and groups repetitive data so the JSON stays small enough (typically 30–150 KB) to read in one go.
Old v1 JSON files are still readable but will be missing most checks; re-export them.

## License

Open source under the [MIT License](LICENSE). Anyone can use, copy, modify and distribute this
project, including the Claude skill, extension and collector, for free, personal or commercial.
It is provided as is, without warranty.
