# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A WCAG 2.2 audit toolkit with three parts: a Chrome extension (MV3) and a headless Playwright CLI that both collect a page's DOM/computed-style data into a JSON "blueprint", and a Claude skill (`accessibility-audit`) that reads the blueprint and writes the report. There is no build step, linter or test suite.

## Commands

```bash
npm run setup    # sync collector.js + install playwright-core in skill/accessibility-audit/scripts
npm run sync     # copy extension/collector.js -> skill/accessibility-audit/scripts/collector.js
npm run check    # fail if the two collector.js copies differ
npm run demo     # collect examples/test-page.html (smoke test; the only "test")
npm run collect -- <url> [--width 390 --height 844 --wait 3000 --screenshot --out <dir> --channel chrome|msedge|chromium --no-focus-probe --no-text-spacing --storage-state <file>]
```

Output goes to `a11y-blueprints/` (gitignored). Requires Node 18+ and Google Chrome (the CLI drives it via `playwright-core`).

## Architecture

- **`extension/collector.js` is the single source of truth** for all collection logic (~1000 lines, runs in page context). `skill/accessibility-audit/scripts/collector.js` is a bundled copy so the skill works when installed standalone. Edit only the extension copy, then run `npm run sync`; `npm run check` guards drift.
- **Two entry paths share that collector:**
  - Extension: `background.js` (toolbar click) injects `collector.js` then `content.js`, which downloads `page-blueprint-<title>.json`.
  - CLI: `skill/accessibility-audit/scripts/collect.mjs` launches headless Chrome, injects the same collector, and adds Playwright-only probes (focus probe, text-spacing, reflow at 320px, screenshot).
- **Skill** (`skill/accessibility-audit/`): `SKILL.md` defines workflow and report format; `references/wcag22-checklist.md` maps signals to WCAG SCs/severity/fixes; `references/blueprint-schema.md` documents the JSON fields. When adding or changing a blueprint field, update the schema reference and checklist too.
- The skill deliberately does not file tickets, and the report is an automated-signal review, not a conformance statement.
- `examples/test-page.html` has one deliberate failure per signal (documented in its comments); extend it when adding a signal.

## Gotchas

- After editing the collector, reload the extension at `chrome://extensions`.
- Known collector limits (shadow DOM, cross-origin iframes, contrast over images flagged as unverified, programmatic-focus probe) are listed in README.md; keep them accurate when behavior changes.
- 4.1.1 Parsing is intentionally not reported (obsolete in WCAG 2.2).
