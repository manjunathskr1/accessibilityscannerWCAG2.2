# WCAG 2.2 signal map and coverage

How to use: for each signal in `flagSummary`, find its row, run the "Verify" step against the
item's evidence, then report using the SC, level and default severity (raise or lower with
judgement). "Fix" is the standard remedy to put in the report.

Level A/AA are findings. **AAA rows are marked and go in the "AAA / best practice" list.**

## 1. Document, structure, navigation

| Signal | SC (level) | Sev | Verify | Fix |
|---|---|---|---|---|
| `doc-lang-missing`, `doc-lang-invalid` | 3.1.1 Language of Page (A) | Serious | Check `document.lang` | Set a valid `lang` on `<html>` (e.g. `en`, `en-GB`) |
| `inlineLangs` present but passages in other languages lack `lang` | 3.1.2 Language of Parts (AA) | Minor | Only if text visibly in another language | `lang` on that element |
| `doc-title-missing` | 2.4.2 Page Titled (A) | Serious | Empty or generic title | Unique, descriptive `<title>` |
| `no-h1`, `multiple-h1` | 1.3.1 (A) / 2.4.6 (AA) | Minor | Multiple h1 is acceptable in HTML5 if structure is sound | One clear h1 describing the page |
| `heading-level-skipped` | 1.3.1 Info and Relationships (A) | Moderate | Skips that reflect visual styling rather than structure | Use heading level by structure, style with CSS |
| `heading-empty` | 1.3.1, 2.4.6 (A/AA) | Serious | Heading has no text or alt | Remove or give text |
| Headings that are not descriptive | 2.4.6 Headings and Labels (AA) | Moderate | Read `headings.items` text | Rewrite to describe the section |
| `no-main-landmark`, `multiple-main-landmarks` | 1.3.1 (A), 2.4.1 (A) | Moderate | Pages should have one visible `main` | Wrap primary content in a single `<main>` |
| `multiple-nav-unlabelled` | 1.3.1 (A) | Moderate | Two or more `nav` without distinct names | `aria-label="Primary"` etc. |
| `no-skip-link`, `skip-link-target-missing` | 2.4.1 Bypass Blocks (A) | Moderate | Skip links not needed if the page has a `main` landmark and few blocks; still advise for repeated navigation | "Skip to main content" link as first focusable element, pointing at an existing id |
| `tabindex-positive` | 2.4.3 Focus Order (A) | Serious | `tabindex` > 0 | Remove; fix DOM order instead |
| `meta-refresh-timed` | 2.2.1 Timing Adjustable (A) / 3.2.5 (AAA) | Serious | Timed refresh/redirect | Remove auto refresh or let users extend/turn off |
| `accesskey-in-use` | 2.1.4 Character Key Shortcuts (A) | Minor | Single-key shortcuts can clash with AT | Avoid, or make remappable |
| `duplicate-ids` | 1.3.1 / 4.1.2 only if it breaks a label/ARIA reference | Minor | 4.1.1 is obsolete in 2.2; do not cite it | Make ids unique |
| `viewport-zoom-disabled`, `viewport-max-scale-below-2` | 1.4.4 Resize Text (AA) | Serious | Viewport meta blocks pinch zoom | Remove `user-scalable=no` / `maximum-scale` below 5 |

## 2. Text alternatives and media

| Signal | SC (level) | Sev | Verify | Fix |
|---|---|---|---|---|
| `alt-missing` | 1.1.1 Non-text Content (A) | Critical if informative, Moderate if decorative | `altState: missing`. Decide informative vs decorative from `surroundingText`/`src` | Informative: meaningful `alt`. Decorative: `alt=""` |
| `image-button-no-alt` | 1.1.1, 4.1.2 (A) | Critical | `input type=image` | `alt` describing the action |
| `alt-looks-like-filename`, `alt-redundant-phrase`, `alt-very-long` | 1.1.1 (A) | Moderate | Read the alt text | Describe purpose/content concisely; drop "image of"; long descriptions go in text nearby |
| `decorative-image-is-only-content-of-link` | 2.4.4 Link Purpose (A), 4.1.2 | Critical | Link has no other text and no aria-label | Put the destination in `alt` or `aria-label` |
| `role-img-no-name`, `svg-only-content-of-interactive-no-name`, `canvas-no-text-alternative` | 1.1.1, 4.1.2 (A) | Critical/Serious | Informative graphic or control content | `aria-label`/`<title>`; `aria-hidden` if decorative; text fallback in canvas |
| `image-failed-to-load` | 1.1.1 (A) | Moderate | Broken `src` | Fix source |
| `video-no-captions-track` | 1.2.2 Captions (Prerecorded) (A) | Critical | May be burned-in or embedded in the player; check player/iframe | Add `<track kind="captions">` |
| Video lacking audio description | 1.2.3 (A) / 1.2.5 (AA) | Serious | Manual: needs content review | Description track or alternative |
| `media-autoplay-with-sound` | 1.4.2 Audio Control (A) | Serious | Audio plays > 3s without pause | Remove autoplay or mute by default with controls |
| `media-autoplay-loop-no-pause-check`, `media-no-controls` | 2.2.2 Pause, Stop, Hide (A) | Serious | Moving content over 5s with no pause | Provide controls |
| `iframe-no-title` | 4.1.2 Name, Role, Value (A) / 2.4.1 | Moderate | Visible iframe without title | Add `title` |

## 3. Colour and visual presentation

| Signal | SC (level) | Sev | Verify | Fix |
|---|---|---|---|---|
| `contrast-below-aa` | 1.4.3 Contrast (Minimum) (AA) | Serious (body text), Moderate (large/incidental) | Use `ratio` vs `requiredAA`. Exempt: logos, disabled controls, decorative text | Darken text or lighten background to reach 4.5:1 (3:1 large) |
| `contrast-fails-aa-verify-background`, `background-image-contrast-unverifiable` | 1.4.3 (AA) | Needs manual check | Gradient/image behind text | Verify worst-case region; add a scrim or solid backing |
| `control-boundary-contrast-below-3`, `icon-button-boundary-low-contrast` | 1.4.11 Non-text Contrast (AA) | Moderate | Only if the boundary is the sole visual cue for the control, or the icon is unlabelled graphic | Border/fill ≥ 3:1 against adjacent colour |
| `placeholder-contrast-below-4.5` | 1.4.3 (AA) | Moderate | Placeholder carries meaning | Darken placeholder |
| Colour as the only cue (errors, links in text) | 1.4.1 Use of Color (A) | Serious | Manual; check link styling vs surrounding text, error states | Add underline/icon/text |
| `reflow-horizontal-scroll-at-320px`, `horizontal-scroll-at-current-viewport` | 1.4.10 Reflow (AA) | Serious | Content needs two-dimensional scrolling at 320px (data tables, maps, code excepted) | Responsive layout; avoid fixed widths |
| `text-spacing-causes-clipping` | 1.4.12 Text Spacing (AA) | Serious | Text is clipped or overlaps when spacing is raised | Avoid fixed heights and `overflow:hidden` on text containers |
| `font-size-below-12px` | 1.4.4 (AA) best practice | Minor | Fixed small text | Use rem/em, keep text ≥ 12px |
| `inlineFontSizePx > 0` in typography | 1.4.4 (AA) best practice | Minor | Fixed px sizes resist user scaling | Relative units |
| `body-line-height-below-1.5` | 1.4.12 (AA) best practice | Minor | Authors need not set 1.5, but the layout must tolerate it | Unitless line-height ≥ 1.5 for body copy |
| `text-justified` | 1.4.8 (**AAA**) | Minor | | `text-align:start` |
| Text in images | 1.4.5 Images of Text (AA) | Moderate | Manual: look at `images` with text-like filenames/alt | Use real text |
| Content on hover/focus (tooltips, menus) | 1.4.13 (AA) | — | Manual | Dismissible, hoverable, persistent |
| Orientation locked | 1.3.4 Orientation (AA) | — | Manual | Support both |

## 4. Interactive controls, keyboard and focus

| Signal | SC (level) | Sev | Verify | Fix |
|---|---|---|---|---|
| `name-missing` (links, buttons, widgets) | 4.1.2 Name, Role, Value (A); 2.4.4 for links | Critical | Confirm the control is visible and not decorative | Visible text, `aria-label` or labelled icon |
| `name-from-title-only` | 4.1.2 (A) | Moderate | `title` is an unreliable name | Real label |
| `custom-control-no-role`, `custom-control-not-keyboard-focusable` | 4.1.2, 2.1.1 Keyboard (A) | Critical | Clickable `div`/`span` | Use `<button>`/`<a href>`; else role, `tabindex=0`, Enter/Space handling |
| `role-control-not-focusable` | 2.1.1, 4.1.2 (A) | Critical | `role=button/link` without tabindex | Add `tabindex="0"` and key handlers, or use native element |
| `anchor-without-href`, `link-used-as-button`, `link-with-button-role` | 4.1.2, 2.1.1 (A) | Serious | `<a>` without real destination | Use `<button>` for actions, `<a href>` for navigation |
| `label-not-in-accessible-name` | 2.5.3 Label in Name (A) | Serious | Visible text not contained in accessible name (voice-control users) | Start `aria-label` with the visible text |
| `link-text-generic` | 2.4.4 Link Purpose (In Context) (A) | Moderate | Check surrounding text; passes if programmatic context makes purpose clear | Descriptive text or `aria-label`/`aria-describedby` |
| `same-link-text-different-destinations` | 2.4.4 (A) | Moderate | Same name, different `href` | Distinguish the names |
| `new-window-not-announced` | 3.2.5 (**AAA**) / best practice | Minor | `target=_blank` with no warning | Add "(opens in new tab)" |
| `no-visible-focus-indicator` | 2.4.7 Focus Visible (AA) | Serious | Probe found no outline/shadow/colour change. Programmatic focus may under-report: ask for a keyboard check | Never remove outline without replacement; `:focus-visible { outline: 2px solid; outline-offset: 2px }` |
| `focused-element-covered-by-other-content` | 2.4.11 Focus Not Obscured (Minimum) (AA, **new in 2.2**) | Serious | Element completely hidden by sticky/fixed content (see `obscuredBy`, `fixedOrStickyElements`) | `scroll-padding-top/bottom`, smaller or non-sticky bars |
| Thin or low-contrast focus indicator | 2.4.13 Focus Appearance (**AAA**, new in 2.2) | Minor | Notes in `focusProbe` | 2px outline, 3:1 contrast |
| `target-size-below-24px` | 2.5.8 Target Size (Minimum) (AA, **new in 2.2**) | Moderate | Pass if: inline link in a sentence; spacing exception (24px circle centred on the target does not overlap another target or its circle); equivalent larger control exists; user-agent default control. Native checkbox/radio with a clickable label usually passes | Min 24×24 CSS px or add spacing; padding enlarges hit area |
| Target below 44×44 | 2.5.5 Target Size (Enhanced) (**AAA**) | Minor | | 44px |
| `draggable-elements-check-alternative` | 2.5.7 Dragging Movements (AA, **new in 2.2**) | Serious if drag is the only way | Check for a click/keyboard alternative (manual) | Buttons or inputs as alternative |
| Keyboard traps, tab order, hidden-until-focus content | 2.1.1, 2.1.2, 2.4.3 | — | Manual only | |
| Pointer gestures, pointer cancellation, motion actuation | 2.5.1, 2.5.2, 2.5.4 (A) | — | Manual only | |

## 5. Forms and authentication

| Signal | SC (level) | Sev | Verify | Fix |
|---|---|---|---|---|
| `form-control-no-name` | 1.3.1, 3.3.2 Labels or Instructions (A); 4.1.2 | Critical | Control is visible and user-facing | `<label for>` or `aria-label` |
| `form-control-placeholder-only` | 3.3.2 (A), 1.3.1 | Serious | Placeholder is the only name; disappears on input | Visible persistent label |
| `form-control-title-only`, `form-control-no-visible-label` | 3.3.2 (A) | Moderate | A visible label may be positioned via aria only | Add visible label |
| `label-not-in-accessible-name` (form) | 2.5.3 (A) | Serious | | Accessible name should contain visible label |
| `choice-group-without-fieldset` | 1.3.1 (A) | Moderate | Related radios/checkboxes lack a group name | `<fieldset><legend>` or `role=group` + label |
| `autocomplete-missing-on-personal-data` | 1.3.5 Identify Input Purpose (AA) | Moderate | Field collects the user's own data (see `suggestedAutocomplete`) | Add `autocomplete="email"` etc. |
| `autocomplete-off-on-identity-field` | 1.3.5 (AA) | Moderate | | Remove `off` |
| `required-only-via-aria` | 3.3.2 (A) | Minor | Required state not shown visually | Indicate required in the label |
| `invalid-without-error-association` | 3.3.1 Error Identification (A) | Serious | `aria-invalid` but no linked message | `aria-describedby` / `aria-errormessage` and text |
| `password-paste-blocked`, `password-autocomplete-missing-or-off` | 3.3.8 Accessible Authentication (Minimum) (AA, **new in 2.2**) | Serious | Blocks password managers/paste | Allow paste and `autocomplete="current-password"` / `new-password` |
| `captcha-present` | 3.3.8 (AA, new in 2.2) | Serious | Does it require recognising objects/transcribing text with no alternative? | Provide non-cognitive alternative |
| Re-entry of info already given in the same flow | 3.3.7 Redundant Entry (A, **new in 2.2**) | — | Manual, multi-step flows | Auto-populate or let user select |
| Error suggestion / prevention for legal-financial | 3.3.3, 3.3.4 (AA) | — | Manual | |
| Help in a consistent place across pages | 3.2.6 Consistent Help (A, **new in 2.2**) | Moderate | Compare `helpMechanisms[].area` across pages; need ≥2 pages | Keep same relative position |

## 6. Names, roles, ARIA, tables

| Signal | SC (level) | Sev | Verify | Fix |
|---|---|---|---|---|
| `invalid-aria-role` | 4.1.2 (A) | Serious | Typo or non-existent role | Use a valid role or native element |
| `aria-reference-to-missing-id` | 4.1.2, 1.3.1 (A) | Serious | `brokenReferences[]` | Fix id or remove attribute |
| `aria-hidden-contains-focusable` | 4.1.2, 2.4.3 (A) | Serious | Focusable element hidden from AT | Remove `aria-hidden` or make it non-focusable (`inert`, `tabindex=-1`) |
| `table-no-header-cells` | 1.3.1 (A) | Serious (data tables) | Layout tables are fine with `role=presentation` | Use `<th scope>` |
| `table-no-caption-or-name` | 1.3.1 (A) | Minor | | `<caption>` |
| `nested-tables` | 1.3.1 (A) | Moderate | | Flatten |
| `stats.liveRegions` = 0 with dynamic UI | 4.1.3 Status Messages (AA) | — | Manual: do success/error/progress messages announce? | `role=status` / `role=alert` |
| `marquee-or-blink-element`, `infinite-animation-without-reduced-motion-rule` | 2.2.2 (A), 2.3.3 (**AAA**) | Moderate | Motion > 5s with no pause; no `prefers-reduced-motion` handling | Pause control; honour reduced motion |

## 7. Coverage table: what this data can and cannot assess

| Coverage | Success criteria |
|---|---|
| **Signals + review** | 1.1.1, 1.3.1, 1.3.5, 1.4.3, 1.4.4 (partial), 1.4.10, 1.4.11 (partial), 1.4.12, 2.4.1 (partial), 2.4.2, 2.4.4 (partial), 2.4.6 (partial), 2.4.7, 2.4.11, 2.5.3, 2.5.7 (detect only), 2.5.8, 3.1.1, 3.3.1 (partial), 3.3.2, 3.3.8, 4.1.2 |
| **Partial: needs a human to finish** | 1.2.2 (player-embedded captions), 1.4.1, 1.4.2, 2.1.1, 2.2.2, 2.4.3, 3.2.2, 3.2.6 (needs ≥ 2 pages), 4.1.3 |
| **Manual only, not assessed by the data** | 1.2.1, 1.2.3, 1.2.4, 1.2.5, 1.3.2 (reading order), 1.3.3 (sensory characteristics), 1.3.4 (orientation), 1.4.5 (images of text), 1.4.13, 2.1.2 (keyboard traps), 2.1.4, 2.2.1 (time limits), 2.3.1 (flashing), 2.4.5, 2.5.1, 2.5.2, 2.5.4, 3.1.2, 3.2.1, 3.2.3, 3.2.4, 3.3.3, 3.3.4, 3.3.7 |
| **Obsolete** | 4.1.1 Parsing (removed in WCAG 2.2) |

Always finish a report by pointing at the manual set, and recommend a pass with a keyboard
(Tab, Shift+Tab, Enter, Space, Esc), a screen reader (VoiceOver, NVDA) and 400% zoom.
