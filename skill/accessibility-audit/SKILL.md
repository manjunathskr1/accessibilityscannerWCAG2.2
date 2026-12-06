---
name: accessibility-audit
license: MIT
description: Audit a web page against WCAG 2.2 (Level A and AA, with AAA notes) and produce a prioritised report with selectors, evidence and fixes. Takes either a URL (collects the data itself with one command) or a page-blueprint JSON exported by the Accessibility Blueprint Exporter extension. Use whenever the user asks for an accessibility / a11y / WCAG audit or review of a page, URL or blueprint JSON, asks "is this page accessible", or attaches a file named page-blueprint-*.json.
---

# Accessibility audit (WCAG 2.2)

Turn a page's DOM into a WCAG 2.2 audit report. The data comes from a collector that
records images, headings, landmarks, links, buttons, form fields, ARIA usage, tables,
media, colour contrast, typography, focus behaviour, target sizes, text-spacing and
reflow behaviour, plus machine-detected **signals** (`flags`) on each item.

Your job is to turn those signals into verified, de-duplicated, prioritised findings.
Do not file tickets or hand off to any ticketing tool; the output is the report.

## Step 1 – Get the blueprint (keep actions to a minimum)

Pick the first route that applies. Do not ask questions you can answer yourself.

1. **User gave a `page-blueprint-*.json` path or attached the file** → read it. Go to Step 2.
2. **User gave a URL (or several)** → run exactly one command, from any directory:

   ```bash
   node "<SKILL_DIR>/scripts/collect.mjs" "<url>"
   ```

   `<SKILL_DIR>` is the folder containing this SKILL.md. The command prints a summary and a
   final `BLUEPRINT_FILE=<path>` line; read that file. Multiple URLs can be passed to one
   call. It uses installed Chrome headlessly and also measures reflow at 320px.

   - Exit code 3 (`playwright-core` missing): run `npm install --silent --prefix "<SKILL_DIR>/scripts"` once, then repeat the command.
   - Exit code 4 (no browser): tell the user to install Chrome or run `npx playwright-core install chromium`; offer the extension route.
   - Page needs a login, or navigation fails/blocks bots: ask the user to export the JSON with the extension (or pass `--storage-state <file>`).
   - Useful options: `--width 390 --height 844` (mobile viewport), `--wait 3000` (slow SPA), `--screenshot`.
3. **No way to run commands or open the page** (for example claude.ai chat without code execution) → ask once for the JSON exported by the extension, with the two-line instruction: click the extension icon on the page, attach the downloaded file.

Do not re-collect unless the user asks or the first run clearly failed.

## Step 2 – Read the data efficiently

- Read `flagSummary` first: it is a count of every signal that fired.
- Then read `document`, `headings`, `images`, `links`, `buttons`, `interactiveOther`, `formControls`, `contrast`, `uiContrast`, `focusProbe`, `aria`, `motion`, `media`, `iframes`, `tables`, `dynamicChecks`, `fixedOrStickyElements`, `helpMechanisms`.
- Field meanings are in [references/blueprint-schema.md](references/blueprint-schema.md).
- Check `stats.truncated`: if a list was capped, say so in the report.

## Step 3 – Turn signals into findings

Use [references/wcag22-checklist.md](references/wcag22-checklist.md): it maps every signal to the success criterion, level, default severity, what to verify before reporting, and the standard fix. Rules:

- **Verify before you report.** A signal is a lead, not a verdict. Confirm with the item's own evidence (name, selector, values) and apply the judgement notes in the checklist. Drop false positives; say so in the "Reviewed and cleared" list only if the user would wonder.
- **Group** repeated problems into one finding with a count and 2–4 example selectors (for example 12 icon buttons with no name = one finding).
- **Contrast**: report failing groups from `contrast` using the numbers given (ratio, required, colours, size). Groups with `backgroundIsImageOrGradient` are *unverified*: report as "needs manual check" with the measured worst case, not as a confirmed fail.
- **Apply human judgement the collector cannot**: whether alt text is meaningful, whether a link's purpose is clear from context, whether heading text describes its section, whether a label is clear, whether a decorative image is truly decorative, whether a link-in-text qualifies for the 2.5.8 inline exception, and whether the 2.5.8 spacing exception (24px circle) rescues a small target.
- **WCAG 2.2 specifics**: cover the new criteria (2.4.11, 2.5.7, 2.5.8, 3.2.6, 3.3.7, 3.3.8). **4.1.1 Parsing is obsolete in 2.2: never report it** (duplicate IDs only matter when they break label/ARIA references: report under 1.3.1 / 4.1.2 in that case).
- **Levels**: report A and AA as findings. Put AAA items (1.4.6, 2.4.12, 2.4.13, 2.5.5, 3.3.9, text justification, etc.) in a separate "AAA / best practice" list, never mixed into the issue counts.
- Never invent evidence. If the data cannot show something, put it under "Needs manual verification".

## Step 4 – Write the report

Use this structure. Be direct and specific; no filler.

```markdown
# Accessibility audit: <page title> (<url>)
Standard: WCAG 2.2 A + AA · Collected <timestamp> at <viewport> · Method: automated DOM/computed-style
signals reviewed by Claude. This is not a full conformance assessment.

## Summary
<2–3 sentences: overall picture and the top three things to fix first.>
| Severity | Count |  (Critical / Serious / Moderate / Minor)

## Findings
| # | Severity | WCAG SC (level) | Where | Problem | Fix |
|---|----------|-----------------|-------|---------|-----|
<one row per grouped finding, ordered by severity then impact>

## Details (Critical and Serious)
### <#> <short title>: SC x.y.z <name> (<level>)
- **Evidence:** selector(s), measured values, counts
- **Impact:** who is blocked and how (screen reader, keyboard, low vision, motor, cognitive)
- **Fix:** concrete change, with a short code snippet where it helps

## Needs manual verification
<things the data suggests but cannot prove, or that automation cannot assess>

## AAA / best-practice notes
<optional, brief>

## Not covered by this data
<criteria that need manual testing; see the checklist's coverage table>
```

Severity: **Critical** blocks a task for some users (no name on a control, unlabeled form field, keyboard-inaccessible control, unreachable content, no captions on essential media). **Serious** badly degrades it (fails AA contrast on body text, missing focus indicator, broken ARIA references, clipped text, zoom disabled). **Moderate** causes friction (generic link text, skipped heading levels, missing autocomplete, small targets with workarounds). **Minor** is polish.

Always include the "Not covered" section, using the coverage table in the checklist, so nobody reads a clean report as "fully accessible". Offer to save the report to a file or re-run on more pages (for 3.2.6 Consistent Help, compare `helpMechanisms` across at least two pages of the same site).
