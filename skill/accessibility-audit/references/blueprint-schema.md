# Blueprint JSON schema (v2)

Top-level keys. Items may carry `flags: string[]` (signals; see the checklist). Hidden or
`aria-hidden` controls are included for context but are not audited further.

| Key | Contents |
|---|---|
| `schemaVersion`, `collectorVersion` | Format version. v1 files (old extension) lack most sections: tell the user to re-export. |
| `pageMetadata` | `title`, `url`, `timestamp`, `viewport {width,height,devicePixelRatio}`, `userAgent`, `probes` (which dynamic probes ran), `httpStatus` (CLI only). |
| `document` | `lang`, `title`, `viewportMeta`, `dir`, `metaRefresh`, `duplicateIds`, `horizontalScroll`, `inlineLangs`, `skipLink`, `flags`. |
| `headings` | `summary {h1Count, skippedLevels[]}`, `items[] {selector, level, text, visible}`. |
| `landmarks` | `items[] {selector, role, name, visible}`, `skipLink`. |
| `images[]` | `selector, tag, role, altState` (`missing` / `empty` / `present` / `n/a`), `alt`, `ariaLabel`, `title`, `ariaHidden`, `src`, `insideInteractive`, `surroundingText`, `rect`, `svgTitle`. `altState: empty` is a valid decorative marking; `missing` is not. |
| `links[]`, `buttons[]`, `interactiveOther[]` | `selector, tag, role, type, name, nameSource, visibleText, visible, hiddenFromAT, disabled, tabindex, rect, href, target, inlineInSentence`. `interactiveOther` holds only flagged items that are neither links nor buttons (custom controls, role widgets). |
| `formControls[]` | `selector, tag, type, name, nameSource` (`label`, `aria-label`, `aria-labelledby`, `placeholder`, `title`, `none`), `visibleLabel`, `placeholder`, `required`, `ariaInvalid`, `describedBy`, `autocomplete`, `suggestedAutocomplete`, `inFieldset`, `pasteBlocked`. |
| `authentication` | `hasPasswordField`, `captchaHints[]`, `flags`. |
| `tables[]` | `caption`, `rows`, `thCount`, `thWithScope`, `role`, `nested`. |
| `media[]`, `iframes[]` | `controls, autoplay, muted, loop, trackKinds` / `title`, `src`. |
| `motion` | `runningAnimations`, `infiniteAnimations`, `marqueeOrBlink`, `prefersReducedMotionRuleFound`, `draggable[]`, `autofocus[]`, `accesskeys[]`. |
| `aria` | `invalidRoles[]`, `brokenReferences[]`, `ariaHiddenFocusable[]`, `redundantOrConflicting[]` (informational). |
| `contrast[]` | Grouped by foreground, background, size: `foreground`, `background`, `ratio`, `fontSizePx`, `fontWeight`, `largeText`, `requiredAA`, `passesAA`, `passesAAA`, `backgroundIsImageOrGradient`, `opacityApplied`, `count`, `examples[]`. Failing groups sort first. |
| `uiContrast[]` | Form control / button boundaries and placeholders that look low contrast (non-text contrast, 1.4.11): `borderRatio`, `fillRatio`, `placeholderRatio`. |
| `typography[]` | Grouped by tag and size: `fontSizePx`, `lineHeightRatio`, `textAlign`, `inlineFontSizePx`, `count`, `examples[]`. |
| `focusProbe[]` | Result of programmatically focusing up to 80 controls: `outline`, `boxShadow`, `visualChangeOnFocus`, `obscuredBy`. Programmatic focus can differ from keyboard focus when a page uses `:focus-visible` heuristics, so treat a lone hit as "verify with keyboard". |
| `fixedOrStickyElements[]` | Fixed/sticky overlays and rects, for reasoning about 2.4.11 (Focus Not Obscured). |
| `helpMechanisms[]` | Help / contact / chat links with the page area they sit in (3.2.6, compare across pages). |
| `dynamicChecks` | `textSpacing {ran, clipped[]}` (1.4.12), `reflow320 {horizontalScroll, offenders[]}` (1.4.10, CLI only). |
| `stats` | `totalElements`, `interactiveElements`, `liveRegions`, `landmarkCounts`, `truncated` (lists that were capped). |
| `flagSummary` | `{ signal: count }` across the whole blueprint. |

## Known limits of the data

- Colours are resolved from computed styles by stacking ancestor backgrounds. Text over images, gradients, video, `backdrop-filter` or pseudo-element backgrounds is marked unverified.
- Accessible names use a simplified accname algorithm (aria-labelledby, aria-label, native label/alt/value, content, title, placeholder). Edge cases (nested widgets, CSS-generated content) can differ from a real accessibility tree.
- Shadow DOM and cross-origin iframes are not entered.
- States that need interaction (menus, modals, validation errors, hover/focus content) are only seen if open at collection time.
- The focus probe moves focus briefly and restores it; the text-spacing probe injects CSS briefly and removes it.
