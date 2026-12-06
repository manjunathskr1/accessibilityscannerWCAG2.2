/*
 * Accessibility Blueprint collector  (source of truth)
 *
 * Defines window.__a11yCollect(options) which inspects the live DOM and returns a
 * JSON-serialisable "blueprint" of everything an auditor needs to check a page
 * against WCAG 2.2. It is shared by:
 *   - the Chrome extension (extension/content.js downloads the result)
 *   - the CLI (skill/accessibility-audit/scripts/collect.mjs injects it via Playwright)
 *
 * After editing this file run `npm run sync` to refresh the copy bundled in the skill.
 *
 * The collector never reports pass/fail verdicts on its own. Items carry `flags`
 * (machine-detected signals) that the skill maps to WCAG 2.2 success criteria and
 * then verifies with judgement.
 */
(function () {
  "use strict";
  if (window.__a11yCollect) return;

  const COLLECTOR_VERSION = "2.0.0";

  const DEFAULTS = {
    runFocusProbe: true, // briefly focuses elements to test focus indicators (2.4.7 / 2.4.11)
    runTextSpacing: true, // temporarily injects WCAG text-spacing CSS to detect clipping (1.4.12)
    maxItems: 400, // cap per list (images, links, ...)
    maxFocusProbe: 80,
    maxContrastGroups: 300,
  };

  // ---------- small helpers ----------
  const esc = (s) =>
    window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/[^a-zA-Z0-9_-]/g, "\\$&");
  const clean = (s, n) => (s || "").replace(/\s+/g, " ").trim().slice(0, n || 120);
  const attr = (el, n) => el.getAttribute(n);
  const lc = (s) => (s || "").toLowerCase();
  const cs = (el, pseudo) => window.getComputedStyle(el, pseudo || null);

  function uniqueId(id) {
    try {
      return document.querySelectorAll("#" + esc(id)).length === 1;
    } catch (e) {
      return false;
    }
  }

  function selectorFor(el) {
    if (el.id && uniqueId(el.id)) return "#" + esc(el.id);
    const parts = [];
    let node = el;
    while (node && node.nodeType === 1 && node !== document.documentElement && parts.length < 5) {
      if (node.id && uniqueId(node.id)) {
        parts.unshift("#" + esc(node.id));
        break;
      }
      let part = node.tagName.toLowerCase();
      const cls =
        typeof node.className === "string"
          ? node.className.trim().split(/\s+/).filter(Boolean).slice(0, 2)
          : [];
      if (cls.length) part += "." + cls.map(esc).join(".");
      const parent = node.parentElement;
      if (parent) {
        const same = Array.from(parent.children).filter((c) => c.tagName === node.tagName);
        if (same.length > 1) part += ":nth-of-type(" + (same.indexOf(node) + 1) + ")";
      }
      parts.unshift(part);
      node = parent;
    }
    return parts.join(" > ");
  }

  function rectOf(el) {
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  }

  function isVisible(el) {
    const s = cs(el);
    if (s.display === "none" || s.visibility === "hidden" || s.visibility === "collapse") return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  const hiddenFromAT = (el) => !!el.closest('[aria-hidden="true"], [inert]') || !isVisible(el);

  // ---------- colour maths ----------
  const canvasCtx = (function () {
    try {
      const c = document.createElement("canvas");
      c.width = c.height = 1;
      return c.getContext("2d", { willReadFrequently: true });
    } catch (e) {
      return null;
    }
  })();
  const colorCache = new Map();
  function toRGBA(str) {
    if (!str) return null;
    if (colorCache.has(str)) return colorCache.get(str);
    let out = null;
    const m = str.match(/^rgba?\(([^)]+)\)$/);
    if (m) {
      const p = m[1].split(/[\s,\/]+/).filter(Boolean).map(parseFloat);
      out = { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
    } else if (canvasCtx) {
      canvasCtx.clearRect(0, 0, 1, 1);
      canvasCtx.fillStyle = "#000";
      canvasCtx.fillStyle = str;
      canvasCtx.fillRect(0, 0, 1, 1);
      const d = canvasCtx.getImageData(0, 0, 1, 1).data;
      out = { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
    }
    colorCache.set(str, out);
    return out;
  }
  const over = (top, bottom) => {
    const a = top.a + bottom.a * (1 - top.a);
    if (a === 0) return { r: 0, g: 0, b: 0, a: 0 };
    const c = (k) => (top[k] * top.a + bottom[k] * bottom.a * (1 - top.a)) / a;
    return { r: c("r"), g: c("g"), b: c("b"), a };
  };
  const lin = (v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const luminance = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  const ratio = (c1, c2) => {
    const a = luminance(c1),
      b = luminance(c2);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  };
  const hex = (c) =>
    "#" + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

  // Resolve the effective background behind an element by stacking ancestor backgrounds.
  function effectiveBackground(el) {
    const layers = [];
    let indeterminate = null;
    let node = el;
    while (node && node.nodeType === 1) {
      const s = cs(node);
      const bg = toRGBA(s.backgroundColor);
      if (s.backgroundImage && s.backgroundImage !== "none" && !indeterminate) {
        indeterminate = /gradient/.test(s.backgroundImage) ? "gradient" : "image";
      }
      if (bg && bg.a > 0) {
        layers.push(bg);
        if (bg.a >= 1) break;
      }
      node = node.parentElement;
    }
    let base = { r: 255, g: 255, b: 255, a: 1 };
    if (layers.length && layers[layers.length - 1].a >= 1) base = layers.pop();
    for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base);
    return { color: base, indeterminate };
  }

  function effectiveOpacity(el) {
    let o = 1;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) o *= parseFloat(cs(n).opacity || "1");
    return o;
  }

  // ---------- accessible name (simplified accname) ----------
  function textFromIds(ids) {
    return ids
      .split(/\s+/)
      .map((id) => document.getElementById(id))
      .filter(Boolean)
      .map((n) => textWithAlts(n, 0))
      .join(" ");
  }

  function textWithAlts(node, depth) {
    if (depth > 8) return "";
    let out = "";
    node.childNodes.forEach((ch) => {
      if (ch.nodeType === 3) out += ch.nodeValue + " ";
      else if (ch.nodeType === 1) {
        if (attr(ch, "aria-hidden") === "true") return;
        const tag = ch.tagName.toLowerCase();
        if (tag === "script" || tag === "style" || tag === "noscript") return;
        if (tag === "img") out += (attr(ch, "alt") || "") + " ";
        else if (tag === "svg") {
          const t = ch.querySelector("title");
          out += (attr(ch, "aria-label") || (t && t.textContent) || "") + " ";
        } else if (attr(ch, "aria-label") && !/^(a|button)$/.test(tag)) out += attr(ch, "aria-label") + " ";
        else out += textWithAlts(ch, depth + 1);
      }
    });
    return out;
  }

  function visibleLabelFor(el) {
    if (el.id) {
      const l = document.querySelector('label[for="' + esc(el.id) + '"]');
      if (l) return clean(l.textContent);
    }
    const p = el.closest("label");
    if (p) return clean(p.textContent);
    return "";
  }

  function accessibleName(el) {
    const tag = el.tagName.toLowerCase();
    const type = lc(attr(el, "type"));
    const lb = attr(el, "aria-labelledby");
    if (lb) {
      const t = clean(textFromIds(lb));
      if (t) return { name: t, source: "aria-labelledby" };
    }
    const al = attr(el, "aria-label");
    if (al && al.trim()) return { name: clean(al), source: "aria-label" };

    if (el.labels && el.labels.length) {
      const t = clean(Array.from(el.labels).map((l) => l.textContent).join(" "));
      if (t) return { name: t, source: "label" };
    }
    if (tag === "img" || tag === "area" || (tag === "input" && type === "image")) {
      const alt = attr(el, "alt");
      if (alt && alt.trim()) return { name: clean(alt), source: "alt" };
    }
    if (tag === "input" && ["button", "submit", "reset"].includes(type)) {
      const v = attr(el, "value") || (type === "submit" ? "Submit" : type === "reset" ? "Reset" : "");
      if (v) return { name: clean(v), source: "value" };
    }
    if (tag === "svg") {
      const t = el.querySelector("title");
      if (t && t.textContent.trim()) return { name: clean(t.textContent), source: "svg-title" };
    }
    if (!/^(input|select|textarea)$/.test(tag)) {
      const t = clean(textWithAlts(el, 0));
      if (t) return { name: t, source: "content" };
    }
    const title = attr(el, "title");
    if (title && title.trim()) return { name: clean(title), source: "title" };
    const ph = attr(el, "placeholder");
    if (ph && ph.trim()) return { name: clean(ph), source: "placeholder" };
    return { name: "", source: "none" };
  }

  const norm = (s) => lc(s).replace(/[^\p{L}\p{N}]+/gu, " ").trim();

  // ---------- constants ----------
  const NATIVE_INTERACTIVE =
    "a[href], button, input:not([type=hidden]), select, textarea, summary, [contenteditable=''], [contenteditable='true'], audio[controls], video[controls]";
  const ROLE_INTERACTIVE =
    "[role=button],[role=link],[role=checkbox],[role=radio],[role=switch],[role=tab],[role=menuitem],[role=menuitemcheckbox],[role=menuitemradio],[role=option],[role=combobox],[role=slider],[role=spinbutton],[role=textbox],[role=searchbox],[role=treeitem]";
  const VALID_ROLES = new Set(
    ("alert alertdialog application article banner blockquote button caption cell checkbox code columnheader combobox complementary contentinfo definition deletion dialog directory document emphasis feed figure form generic grid gridcell group heading img insertion link list listbox listitem log main marquee math meter menu menubar menuitem menuitemcheckbox menuitemradio navigation none note option paragraph presentation progressbar radio radiogroup region row rowgroup rowheader scrollbar search searchbox separator slider spinbutton status strong subscript superscript switch tab table tablist tabpanel term textbox time timer toolbar tooltip tree treegrid treeitem doc-abstract doc-acknowledgments doc-afterword doc-appendix doc-backlink doc-biblioentry doc-bibliography doc-biblioref doc-chapter doc-colophon doc-conclusion doc-cover doc-credit doc-credits doc-dedication doc-endnote doc-endnotes doc-epigraph doc-epilogue doc-errata doc-example doc-footnote doc-foreword doc-glossary doc-glossref doc-index doc-introduction doc-noteref doc-notice doc-pagebreak doc-pagelist doc-part doc-preface doc-prologue doc-pullquote doc-qna doc-subtitle doc-tip doc-toc").split(" ")
  );
  const GENERIC_LINK_TEXT =
    /^(click here|here|read more|more|learn more|details|link|this|continue|go|read|view|see more|more info|find out more)$/i;
  const AUTOCOMPLETE_GUESS = [
    [/e-?mail/i, "email"],
    [/(phone|mobile|tel(ephone)?)\b/i, "tel"],
    [/(first|given)[\s_-]?name/i, "given-name"],
    [/(last|family|sur)[\s_-]?name/i, "family-name"],
    [/^(full[\s_-]?)?name$/i, "name"],
    [/(post(al)?[\s_-]?code|zip)/i, "postal-code"],
    [/(street|address[\s_-]?line|address1)/i, "street-address"],
    [/\b(city|town)\b/i, "address-level2"],
    [/(card[\s_-]?(number|num)|cc[\s_-]?num)/i, "cc-number"],
    [/(birth|dob|bday)/i, "bday"],
    [/user[\s_-]?name|login/i, "username"],
    [/organi[sz]ation|company/i, "organization"],
  ];

  function cap(arr, max) {
    return arr.length > max ? arr.slice(0, max) : arr;
  }

  // =========================================================================
  window.__a11yCollect = function (userOptions) {
    const opt = Object.assign({}, DEFAULTS, userOptions || {});
    const MAX = opt.maxItems;
    const truncated = {};
    const keep = (name, arr) => {
      if (arr.length > MAX) truncated[name] = arr.length;
      return cap(arr, MAX);
    };
    const flagCounts = {};
    const flag = (item, f) => {
      (item.flags = item.flags || []).push(f);
      flagCounts[f] = (flagCounts[f] || 0) + 1;
    };

    const all = Array.from(document.body ? document.body.querySelectorAll("*") : []);

    // ---------------------------------------------------------------- document
    const html = document.documentElement;
    const lang = attr(html, "lang");
    const viewportMeta = document.querySelector('meta[name="viewport"]');
    const viewportContent = viewportMeta ? attr(viewportMeta, "content") || "" : "";
    const refresh = document.querySelector('meta[http-equiv="refresh" i]');
    const idCounts = {};
    all.forEach((el) => el.id && (idCounts[el.id] = (idCounts[el.id] || 0) + 1));
    const duplicateIds = Object.keys(idCounts).filter((k) => idCounts[k] > 1).slice(0, 30);

    const documentInfo = { flags: [] };
    documentInfo.lang = lang || null;
    documentInfo.title = document.title || "";
    documentInfo.viewportMeta = viewportContent || null;
    documentInfo.dir = attr(html, "dir") || null;
    documentInfo.metaRefresh = refresh ? attr(refresh, "content") : null;
    documentInfo.duplicateIds = duplicateIds;
    documentInfo.horizontalScroll = {
      scrollWidth: html.scrollWidth,
      clientWidth: html.clientWidth,
      overflows: html.scrollWidth > html.clientWidth + 1,
    };
    if (!lang) flag(documentInfo, "doc-lang-missing");
    else if (!/^[a-zA-Z]{2,3}(-[a-zA-Z0-9]+)*$/.test(lang)) flag(documentInfo, "doc-lang-invalid");
    if (!document.title.trim()) flag(documentInfo, "doc-title-missing");
    if (/user-scalable\s*=\s*(no|0)/i.test(viewportContent)) flag(documentInfo, "viewport-zoom-disabled");
    const maxScale = viewportContent.match(/maximum-scale\s*=\s*([\d.]+)/i);
    if (maxScale && parseFloat(maxScale[1]) < 2) flag(documentInfo, "viewport-max-scale-below-2");
    if (refresh && /^\s*[1-9]/.test(attr(refresh, "content") || "")) flag(documentInfo, "meta-refresh-timed");
    if (duplicateIds.length) flag(documentInfo, "duplicate-ids");
    if (documentInfo.horizontalScroll.overflows) flag(documentInfo, "horizontal-scroll-at-current-viewport");

    // langs used on content
    documentInfo.inlineLangs = Array.from(new Set(Array.from(document.querySelectorAll("[lang]")).map((e) => attr(e, "lang")))).slice(0, 20);

    // ---------------------------------------------------------------- headings
    const headings = [];
    document.querySelectorAll("h1,h2,h3,h4,h5,h6,[role=heading]").forEach((h) => {
      const level = /^h[1-6]$/i.test(h.tagName) ? +h.tagName[1] : parseInt(attr(h, "aria-level"), 10) || 2;
      const item = { selector: selectorFor(h), level, text: clean(h.textContent, 100), visible: isVisible(h) };
      if (!item.text && !h.querySelector("img[alt]:not([alt=''])")) flag(item, "heading-empty");
      headings.push(item);
    });
    const headingSummary = { h1Count: headings.filter((h) => h.level === 1 && h.visible).length, skippedLevels: [] };
    let prev = 0;
    headings.filter((h) => h.visible).forEach((h) => {
      if (prev && h.level > prev + 1) {
        headingSummary.skippedLevels.push({ from: prev, to: h.level, selector: h.selector, text: h.text });
        flag(h, "heading-level-skipped");
      }
      prev = h.level;
    });
    if (headingSummary.h1Count === 0) flag(documentInfo, "no-h1");
    if (headingSummary.h1Count > 1) flag(documentInfo, "multiple-h1");

    // --------------------------------------------------------------- landmarks
    const landmarkSel =
      "header, nav, main, aside, footer, form, section, search, [role=banner],[role=navigation],[role=main],[role=complementary],[role=contentinfo],[role=region],[role=search],[role=form]";
    const landmarks = [];
    document.querySelectorAll(landmarkSel).forEach((l) => {
      const tag = l.tagName.toLowerCase();
      const role = attr(l, "role") || tag;
      const name = clean(attr(l, "aria-label") || textFromIds(attr(l, "aria-labelledby") || ""));
      if ((tag === "section" || tag === "form") && !attr(l, "role") && !name) return; // not a landmark
      landmarks.push({ selector: selectorFor(l), role, name, visible: isVisible(l) });
    });
    const roleCount = (r) => landmarks.filter((l) => l.role === r || l.role === { banner: "header", contentinfo: "footer", navigation: "nav", complementary: "aside" }[r]).length;
    const mainCount = landmarks.filter((l) => l.role === "main").length;
    if (mainCount === 0) flag(documentInfo, "no-main-landmark");
    if (mainCount > 1) flag(documentInfo, "multiple-main-landmarks");
    const navs = landmarks.filter((l) => l.role === "nav" || l.role === "navigation");
    if (navs.length > 1 && navs.some((n) => !n.name)) flag(documentInfo, "multiple-nav-unlabelled");

    // ------------------------------------------------------- interactive items
    const interactiveEls = new Set(document.querySelectorAll(NATIVE_INTERACTIVE + "," + ROLE_INTERACTIVE + ",[tabindex],a:not([href])[onclick]"));
    // custom controls: cursor:pointer, not natively interactive, no role
    const pseudo = [];
    all.forEach((el) => {
      if (interactiveEls.has(el) || pseudo.length > 60) return;
      if (el.closest(NATIVE_INTERACTIVE + "," + ROLE_INTERACTIVE)) return;
      if (attr(el, "onclick") !== null || (cs(el).cursor === "pointer" && el.children.length < 6 && clean(el.textContent))) {
        if (isVisible(el)) pseudo.push(el);
      }
    });

    const fixedOrSticky = [];
    const links = [];
    const buttons = [];
    const interactive = [];
    const linkNameMap = {};

    function describeInteractive(el, isPseudo) {
      const tag = el.tagName.toLowerCase();
      const role = attr(el, "role") || null;
      const type = lc(attr(el, "type")) || null;
      const { name, source } = accessibleName(el);
      const s = cs(el);
      const visible = isVisible(el);
      const r = rectOf(el);
      const visibleText = clean(el.textContent, 100);
      const native = el.matches(NATIVE_INTERACTIVE);
      const tabindexAttr = attr(el, "tabindex");
      const item = {
        selector: selectorFor(el),
        tag,
        role,
        type,
        name,
        nameSource: source,
        visibleText,
        visible,
        hiddenFromAT: hiddenFromAT(el),
        disabled: el.disabled === true || attr(el, "aria-disabled") === "true",
        tabindex: tabindexAttr === null ? null : parseInt(tabindexAttr, 10),
        rect: r,
        display: s.display,
      };
      if (tag === "a") {
        item.href = clean(attr(el, "href") || "", 160) || null;
        item.target = attr(el, "target");
      }
      if (!visible || item.hiddenFromAT) return item; // hidden controls are not audited further

      const isFormField = /^(input|select|textarea)$/.test(tag) && !["button", "submit", "reset", "image"].includes(type);
      // form fields get their naming checks in formControls (avoids double reporting)
      if (!isFormField && !name) flag(item, "name-missing");
      if (!isFormField && source === "title") flag(item, "name-from-title-only");

      if (isPseudo) flag(item, "custom-control-no-role");
      if (!isPseudo && tag === "a" && !el.hasAttribute("href") && !role) flag(item, "anchor-without-href");
      if (role && /^(button|link)$/.test(role) && !native && tabindexAttr === null) flag(item, "role-control-not-focusable");
      if (isPseudo && tabindexAttr === null) flag(item, "custom-control-not-keyboard-focusable");
      if (item.tabindex > 0) flag(item, "tabindex-positive");
      if (tag === "a" && /^(button)$/.test(role || "")) flag(item, "link-with-button-role");
      if (tag === "a" && !role && /^(javascript:|#$)/.test(attr(el, "href") || "")) flag(item, "link-used-as-button");

      // 2.5.3 Label in Name
      const vt = norm(visibleText);
      if (!isFormField && (source === "aria-label" || source === "aria-labelledby") && vt && !norm(name).includes(vt)) {
        flag(item, "label-not-in-accessible-name");
      }

      // 2.5.8 Target Size (Minimum)
      const inlineInText = tag === "a" && s.display === "inline" && el.parentElement && clean(el.parentElement.textContent).length > visibleText.length + 5;
      item.inlineInSentence = inlineInText;
      if (!item.disabled && (r.w < 24 || r.h < 24) && !inlineInText) {
        // Exception: 24px circle centred on target must not intersect another target
        flag(item, "target-size-below-24px");
      }
      if (tag === "input" && ["checkbox", "radio"].includes(type) && (r.w < 24 || r.h < 24)) {
        // native checkbox/radio: size of the label may count
        if (!el.labels || !el.labels.length) flag(item, "target-size-below-24px");
      }

      // 3.2.5 / 3.2.2 hints
      if (tag === "a" && attr(el, "target") === "_blank" && !/(new (tab|window)|opens|external)/i.test(name + " " + (attr(el, "title") || "")) && !el.querySelector("[aria-label*='new' i], .sr-only, .visually-hidden")) {
        flag(item, "new-window-not-announced");
      }
      if (tag === "a" && GENERIC_LINK_TEXT.test(clean(name))) flag(item, "link-text-generic");
      if (tag === "a" && name) {
        const key = lc(name);
        (linkNameMap[key] = linkNameMap[key] || new Set()).add(item.href || "");
      }

      // focus visibility at rest
      const pos = s.position;
      if ((pos === "fixed" || pos === "sticky") && r.w > 0) {
        fixedOrSticky.push({ selector: item.selector, position: pos, rect: r });
      }
      return item;
    }

    interactiveEls.forEach((el) => {
      const item = describeInteractive(el, false);
      interactive.push(item);
      if (el.tagName === "A") links.push(item);
      else if (/^(button|summary)$/i.test(el.tagName) || /^(button|switch|tab|menuitem)$/.test(item.role || "") || /^(button|submit|reset|image)$/.test(item.type || "")) buttons.push(item);
    });
    pseudo.forEach((el) => interactive.push(describeInteractive(el, true)));

    // duplicate link names -> different destinations
    links.forEach((l) => {
      if (l.name && linkNameMap[lc(l.name)] && linkNameMap[lc(l.name)].size > 1 && l.visible) flag(l, "same-link-text-different-destinations");
    });

    // skip link
    const firstFocusables = interactive.filter((i) => i.visible && i.tag === "a" && i.href && i.href.startsWith("#") && i.href.length > 1).slice(0, 5);
    const skipLink = firstFocusables.find((l) => /skip|jump to|main content/i.test(l.name));
    documentInfo.skipLink = skipLink ? { selector: skipLink.selector, href: skipLink.href, targetExists: !!document.getElementById((skipLink.href || "").slice(1)) } : null;
    if (!skipLink && (landmarks.length || navs.length)) flag(documentInfo, "no-skip-link");
    if (skipLink && !documentInfo.skipLink.targetExists) flag(documentInfo, "skip-link-target-missing");

    // fixed/sticky overlays (for 2.4.11 reasoning) – also non-interactive ones
    all.forEach((el) => {
      if (fixedOrSticky.length > 30) return;
      const s = cs(el);
      if ((s.position === "fixed" || s.position === "sticky") && isVisible(el) && !fixedOrSticky.some((f) => f.selector === selectorFor(el))) {
        const r = rectOf(el);
        if (r.h > 24 || r.w > 24) fixedOrSticky.push({ selector: selectorFor(el), position: s.position, rect: r });
      }
    });

    // ------------------------------------------------------------------ images
    const images = [];
    document.querySelectorAll("img, [role=img], svg, input[type=image], area, canvas, object, embed").forEach((el) => {
      const tag = el.tagName.toLowerCase();
      if (tag === "svg" && el.closest("svg") !== el) return; // nested svg
      const role = attr(el, "role");
      const hasAlt = el.hasAttribute("alt");
      const alt = attr(el, "alt");
      const ariaLabel = attr(el, "aria-label") || (attr(el, "aria-labelledby") ? textFromIds(attr(el, "aria-labelledby")) : null);
      const visible = isVisible(el);
      const link = el.closest("a[href], button");
      const item = {
        selector: selectorFor(el),
        tag,
        role,
        altState: tag === "img" || tag === "area" || tag === "input" ? (hasAlt ? (alt.trim() === "" ? "empty" : "present") : "missing") : "n/a",
        alt: alt === null ? null : clean(alt, 150),
        ariaLabel: ariaLabel ? clean(ariaLabel, 150) : null,
        title: clean(attr(el, "title") || "", 100) || null,
        ariaHidden: attr(el, "aria-hidden") === "true" || !!el.closest('[aria-hidden="true"]'),
        visible,
        src: clean(attr(el, "src") || attr(el, "data-src") || "", 200) || null,
        insideInteractive: link ? { tag: link.tagName.toLowerCase(), selector: selectorFor(link), hasOtherText: clean(link.textContent).length > 0 } : null,
        surroundingText: el.parentElement ? clean(el.parentElement.textContent, 200) : "",
        rect: rectOf(el),
      };
      if (tag === "img") {
        item.naturalSize = { w: el.naturalWidth, h: el.naturalHeight };
        if (el.complete && el.naturalWidth === 0 && attr(el, "src")) flag(item, "image-failed-to-load");
      }
      if (tag === "svg") {
        const t = el.querySelector("title");
        item.svgTitle = t ? clean(t.textContent) : null;
        item.focusableSvg = attr(el, "focusable") === "true";
      }
      if (visible && !item.ariaHidden && role !== "presentation" && role !== "none") {
        if ((tag === "img" || tag === "area") && item.altState === "missing" && !ariaLabel) flag(item, "alt-missing");
        if (tag === "input" && !(alt && alt.trim()) && !ariaLabel) flag(item, "image-button-no-alt");
        if (tag === "img" && alt && /\.(png|jpe?g|gif|svg|webp|avif)$|^(img|image|photo|picture|dsc|screenshot)[\s_-]?\d*$/i.test(alt.trim())) flag(item, "alt-looks-like-filename");
        if (alt && alt.length > 150) flag(item, "alt-very-long");
        if (alt && /^(image|photo|picture|graphic|icon) of\b|\b(image|photo|picture|graphic) of\b/i.test(alt)) flag(item, "alt-redundant-phrase");
        if (item.altState === "empty" && item.insideInteractive && !item.insideInteractive.hasOtherText && !attr(link, "aria-label")) flag(item, "decorative-image-is-only-content-of-link");
        if (role === "img" && !ariaLabel && !(tag === "img")) flag(item, "role-img-no-name");
        if (tag === "svg" && !role && !ariaLabel && !item.svgTitle && item.insideInteractive && !item.insideInteractive.hasOtherText) flag(item, "svg-only-content-of-interactive-no-name");
        if (tag === "canvas" && !ariaLabel && !clean(el.textContent)) flag(item, "canvas-no-text-alternative");
        if (item.altState === "empty" && el.closest("figure") && clean((el.closest("figure").querySelector("figcaption") || {}).textContent)) item.note = "empty alt inside figure with caption";
      }
      images.push(item);
    });

    // -------------------------------------------------------------- form fields
    const formControls = [];
    const choiceGroups = {};
    document.querySelectorAll("input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]):not([type=image]), select, textarea, [role=textbox],[role=combobox],[role=searchbox],[role=listbox],[role=slider],[role=spinbutton]").forEach((el) => {
      const tag = el.tagName.toLowerCase();
      const type = lc(attr(el, "type")) || (tag === "input" ? "text" : tag);
      const { name, source } = accessibleName(el);
      const visible = isVisible(el);
      const visibleLabel = visibleLabelFor(el);
      const describedBy = attr(el, "aria-describedby");
      const ac = attr(el, "autocomplete");
      const item = {
        selector: selectorFor(el),
        tag,
        type,
        name,
        nameSource: source,
        visibleLabel: visibleLabel || null,
        placeholder: attr(el, "placeholder"),
        required: el.required === true || attr(el, "aria-required") === "true",
        ariaInvalid: attr(el, "aria-invalid"),
        describedBy: describedBy ? clean(textFromIds(describedBy), 150) : null,
        autocomplete: ac,
        disabled: el.disabled === true,
        visible,
        hiddenFromAT: hiddenFromAT(el),
        inFieldset: !!el.closest("fieldset, [role=group], [role=radiogroup]"),
        rect: rectOf(el),
      };
      if (visible && !item.hiddenFromAT) {
        if (!name) flag(item, "form-control-no-name");
        else if (source === "placeholder") flag(item, "form-control-placeholder-only");
        else if (source === "title") flag(item, "form-control-title-only");
        if (name && !visibleLabel && source !== "placeholder" && tag !== "select" && !["checkbox", "radio"].includes(type)) flag(item, "form-control-no-visible-label");
        if (visibleLabel && (source === "aria-label" || source === "aria-labelledby") && !norm(name).includes(norm(visibleLabel))) flag(item, "label-not-in-accessible-name");
        if (item.required && !/\*|required|mandatory/i.test(visibleLabel || name) && attr(el, "required") === null) flag(item, "required-only-via-aria");
        if (item.ariaInvalid === "true" && !describedBy && !el.closest("[aria-describedby]")) flag(item, "invalid-without-error-association");
        if (!ac && !item.disabled && !["checkbox", "radio", "file", "range", "submit"].includes(type)) {
          const hay = [attr(el, "name"), el.id, name, visibleLabel, type].join(" ");
          const g = AUTOCOMPLETE_GUESS.find(([re]) => re.test(hay));
          if (g || type === "email" || type === "tel") {
            item.suggestedAutocomplete = (g && g[1]) || (type === "email" ? "email" : "tel");
            flag(item, "autocomplete-missing-on-personal-data");
          }
        }
        if (type === "password") {
          item.pasteBlocked = /return false|preventDefault/.test(attr(el, "onpaste") || "");
          if (item.pasteBlocked) flag(item, "password-paste-blocked");
          if (!ac || ac === "off") flag(item, "password-autocomplete-missing-or-off");
        }
        if (/^(off)$/i.test(ac || "") && /(user|email|name)/i.test(item.name + (attr(el, "name") || ""))) flag(item, "autocomplete-off-on-identity-field");
        if (type === "radio" || type === "checkbox") {
          const n = attr(el, "name");
          if (n && !item.inFieldset) (choiceGroups[type + ":" + n] = choiceGroups[type + ":" + n] || []).push(item);
        }
      }
      formControls.push(item);
    });
    Object.keys(choiceGroups).forEach((k) => {
      if (choiceGroups[k].length > 1) choiceGroups[k].forEach((it) => flag(it, "choice-group-without-fieldset"));
    });

    // authentication hints (3.3.8)
    const captchaHints = [];
    document.querySelectorAll("iframe[src*='captcha' i], iframe[src*='recaptcha' i], iframe[src*='hcaptcha' i], [class*='captcha' i], [id*='captcha' i], img[alt*='captcha' i], .g-recaptcha, .h-captcha").forEach((el) => {
      if (captchaHints.length < 5) captchaHints.push(selectorFor(el));
    });
    const authentication = {
      hasPasswordField: formControls.some((f) => f.type === "password"),
      captchaHints,
      flags: [],
    };
    if (captchaHints.length) flag(authentication, "captcha-present");

    // ---------------------------------------------------------------- tables
    const tables = [];
    document.querySelectorAll("table").forEach((t) => {
      if (!isVisible(t)) return;
      const ths = t.querySelectorAll("th");
      const item = {
        selector: selectorFor(t),
        role: attr(t, "role"),
        caption: clean((t.querySelector("caption") || {}).textContent || "") || null,
        ariaLabel: attr(t, "aria-label"),
        rows: t.rows ? t.rows.length : 0,
        thCount: ths.length,
        thWithScope: Array.from(ths).filter((th) => th.hasAttribute("scope") || th.hasAttribute("id")).length,
        nested: !!t.querySelector("table"),
      };
      const presentational = /^(presentation|none)$/.test(item.role || "");
      if (!presentational) {
        if (!ths.length && item.rows > 1) flag(item, "table-no-header-cells");
        if (ths.length && !item.caption && !item.ariaLabel && !t.getAttribute("aria-labelledby")) flag(item, "table-no-caption-or-name");
        if (item.nested) flag(item, "nested-tables");
      }
      tables.push(item);
    });

    // ----------------------------------------------------------- media / frames
    const media = [];
    document.querySelectorAll("video, audio").forEach((m) => {
      const tracks = Array.from(m.querySelectorAll("track")).map((t) => attr(t, "kind") || "subtitles");
      const item = {
        selector: selectorFor(m),
        tag: m.tagName.toLowerCase(),
        controls: m.hasAttribute("controls"),
        autoplay: m.hasAttribute("autoplay"),
        muted: m.muted,
        loop: m.hasAttribute("loop"),
        trackKinds: tracks,
        visible: isVisible(m),
        src: clean(attr(m, "src") || (m.querySelector("source") || { getAttribute: () => "" }).getAttribute("src") || "", 160),
      };
      if (item.autoplay && !item.muted) flag(item, "media-autoplay-with-sound");
      if (item.autoplay && item.loop) flag(item, "media-autoplay-loop-no-pause-check");
      if (!item.controls && item.visible) flag(item, "media-no-controls");
      if (!tracks.some((k) => /captions|subtitles/.test(k)) && item.tag === "video") flag(item, "video-no-captions-track");
      if (!tracks.includes("descriptions") && item.tag === "video") item.note = "no descriptions track – verify audio description / transcript manually";
      media.push(item);
    });
    const iframes = [];
    document.querySelectorAll("iframe, frame").forEach((f) => {
      if (!isVisible(f)) return;
      const item = {
        selector: selectorFor(f),
        title: attr(f, "title"),
        ariaLabel: attr(f, "aria-label"),
        src: clean(attr(f, "src") || "", 160),
        rect: rectOf(f),
      };
      if (!clean(item.title || item.ariaLabel || "")) flag(item, "iframe-no-title");
      iframes.push(item);
    });

    // -------------------------------------------------------------- motion etc.
    const motion = { flags: [] };
    try {
      const anims = document.getAnimations ? document.getAnimations() : [];
      motion.runningAnimations = anims.filter((a) => a.playState === "running").length;
      motion.infiniteAnimations = anims.filter((a) => a.effect && a.effect.getComputedTiming().iterations === Infinity).length;
    } catch (e) {}
    motion.marqueeOrBlink = document.querySelectorAll("marquee, blink").length;
    let reducedMotionRule = false;
    try {
      Array.from(document.styleSheets).forEach((sh) => {
        try {
          Array.from(sh.cssRules).forEach((r) => {
            if (r.media && /prefers-reduced-motion/.test(r.media.mediaText)) reducedMotionRule = true;
          });
        } catch (e) {}
      });
    } catch (e) {}
    motion.prefersReducedMotionRuleFound = reducedMotionRule;
    if (motion.marqueeOrBlink) flag(motion, "marquee-or-blink-element");
    if (motion.infiniteAnimations && !reducedMotionRule) flag(motion, "infinite-animation-without-reduced-motion-rule");
    motion.draggable = Array.from(document.querySelectorAll("[draggable=true]")).slice(0, 20).map(selectorFor);
    if (motion.draggable.length) flag(motion, "draggable-elements-check-alternative");
    motion.autofocus = Array.from(document.querySelectorAll("[autofocus]")).slice(0, 5).map(selectorFor);
    motion.accesskeys = Array.from(document.querySelectorAll("[accesskey]")).slice(0, 10).map((e) => selectorFor(e) + " [" + attr(e, "accesskey") + "]");
    if (motion.accesskeys.length) flag(motion, "accesskey-in-use");

    // ------------------------------------------------------------------- ARIA
    const aria = { flags: [], invalidRoles: [], brokenReferences: [], ariaHiddenFocusable: [], redundantOrConflicting: [] };
    document.querySelectorAll("[role]").forEach((el) => {
      attr(el, "role").trim().split(/\s+/).forEach((r) => {
        if (r && !VALID_ROLES.has(r) && aria.invalidRoles.length < 30) aria.invalidRoles.push({ selector: selectorFor(el), role: r });
      });
    });
    document.querySelectorAll("[aria-labelledby],[aria-describedby],[aria-controls],[aria-owns],[aria-activedescendant],[aria-errormessage]").forEach((el) => {
      ["aria-labelledby", "aria-describedby", "aria-controls", "aria-owns", "aria-activedescendant", "aria-errormessage"].forEach((a) => {
        const v = attr(el, a);
        if (!v) return;
        v.split(/\s+/).forEach((id) => {
          if (!document.getElementById(id) && aria.brokenReferences.length < 30) aria.brokenReferences.push({ selector: selectorFor(el), attribute: a, missingId: id });
        });
      });
    });
    document.querySelectorAll('[aria-hidden="true"]').forEach((el) => {
      if (aria.ariaHiddenFocusable.length > 20) return;
      const f = el.matches(NATIVE_INTERACTIVE + ",[tabindex]:not([tabindex='-1'])") ? el : el.querySelector("a[href], button:not([disabled]), input:not([type=hidden]):not([disabled]), select, textarea, [tabindex]:not([tabindex='-1'])");
      if (f && isVisible(f)) aria.ariaHiddenFocusable.push({ selector: selectorFor(el), focusable: selectorFor(f) });
    });
    if (attr(document.body, "aria-hidden") === "true") aria.flags.push("aria-hidden-on-body");
    document.querySelectorAll("button[role=button], a[href][role=link], nav[role=navigation], main[role=main], header[role=banner], footer[role=contentinfo], ul[role=list], img[role=img][alt]").forEach((el) => {
      if (aria.redundantOrConflicting.length < 15) aria.redundantOrConflicting.push({ selector: selectorFor(el), note: "redundant role (harmless, informational)" });
    });
    document.querySelectorAll("[aria-expanded], [aria-pressed], [aria-checked], [aria-selected]").forEach((el) => {
      if (!/^(button|a|input|summary)$/i.test(el.tagName) && !attr(el, "role") && aria.redundantOrConflicting.length < 30) {
        aria.redundantOrConflicting.push({ selector: selectorFor(el), note: "state attribute on element with no role" });
      }
    });
    if (aria.invalidRoles.length) flag(aria, "invalid-aria-role");
    if (aria.brokenReferences.length) flag(aria, "aria-reference-to-missing-id");
    if (aria.ariaHiddenFocusable.length) flag(aria, "aria-hidden-contains-focusable");
    const liveRegions = document.querySelectorAll("[aria-live]:not([aria-live=off]), [role=status], [role=alert], [role=log]").length;

    // ----------------------------------------------- colour contrast + typography
    const contrastGroups = {};
    const typographyGroups = {};
    function addContrast(el, kind, fgStr, text) {
      const s = cs(el);
      const fontSize = parseFloat(s.fontSize);
      const weight = parseInt(s.fontWeight, 10) || (s.fontWeight === "bold" ? 700 : 400);
      const large = fontSize >= 24 || (fontSize >= 18.66 && weight >= 700);
      const bgInfo = effectiveBackground(el);
      let fg = toRGBA(fgStr);
      if (!fg || !bgInfo.color) return;
      const op = effectiveOpacity(el);
      fg = Object.assign({}, fg, { a: fg.a * op });
      const bg = bgInfo.color;
      const blended = over(fg, bg);
      const r = ratio(blended, bg);
      const required = large ? 3 : 4.5;
      const key = [hex(blended), hex(bg), Math.round(fontSize), large, kind, bgInfo.indeterminate || ""].join("|");
      let g = contrastGroups[key];
      if (!g) {
        g = contrastGroups[key] = {
          kind,
          foreground: hex(blended),
          background: hex(bg),
          ratio: Math.round(r * 100) / 100,
          fontSizePx: Math.round(fontSize * 10) / 10,
          fontWeight: weight,
          largeText: large,
          requiredAA: required,
          passesAA: r >= required,
          passesAAA: r >= (large ? 4.5 : 7),
          backgroundIsImageOrGradient: bgInfo.indeterminate,
          opacityApplied: op < 1 ? Math.round(op * 100) / 100 : undefined,
          count: 0,
          examples: [],
        };
        if (!g.passesAA) flag(g, bgInfo.indeterminate ? "contrast-fails-aa-verify-background" : "contrast-below-aa");
        else if (bgInfo.indeterminate) flag(g, "background-image-contrast-unverifiable");
      }
      g.count++;
      if (g.examples.length < 4) g.examples.push({ selector: selectorFor(el), text: clean(text, 60) });
    }

    const typoSeen = new Set();
    all.forEach((el) => {
      const tag = el.tagName.toLowerCase();
      if (/^(script|style|noscript|svg|path|option)$/.test(tag)) return;
      const hasOwnText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.nodeValue.trim());
      if (hasOwnText && isVisible(el) && attr(el, "aria-hidden") !== "true") {
        const s = cs(el);
        const disabled = el.disabled === true || attr(el, "aria-disabled") === "true" || !!el.closest("[disabled]");
        if (!disabled) addContrast(el, "text", s.color, el.textContent);

        // typography grouping
        const fs = s.fontSize,
          lh = s.lineHeight;
        const inline = attr(el, "style") || "";
        const key = [tag, fs, lh, s.textAlign === "justify"].join("|");
        let g = typographyGroups[key];
        if (!g) {
          const fsPx = parseFloat(fs);
          const lhPx = lh === "normal" ? fsPx * 1.2 : parseFloat(lh);
          g = typographyGroups[key] = {
            tag,
            fontSizePx: fsPx,
            lineHeight: lh,
            lineHeightRatio: Math.round((lhPx / fsPx) * 100) / 100,
            fontFamily: clean(s.fontFamily, 60),
            textAlign: s.textAlign,
            inlineFontSizePx: 0,
            count: 0,
            examples: [],
          };
          if (fsPx < 12) flag(g, "font-size-below-12px");
          if (s.textAlign === "justify") flag(g, "text-justified");
          if (/^(p|li|dd|blockquote)$/.test(tag) && g.lineHeightRatio < 1.5) flag(g, "body-line-height-below-1.5");
        }
        g.count++;
        if (/font-size\s*:[^;]*px/i.test(inline)) g.inlineFontSizePx++;
        if (g.examples.length < 3) g.examples.push({ selector: selectorFor(el), text: clean(el.textContent, 60) });
      }
    });

    // placeholder + UI component contrast (1.4.11)
    const uiContrast = [];
    document.querySelectorAll("input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea, button, [role=button]").forEach((el) => {
      if (uiContrast.length >= 60 || !isVisible(el) || el.disabled) return;
      const s = cs(el);
      const parentBg = effectiveBackground(el.parentElement || el).color;
      const ownBg = toRGBA(s.backgroundColor);
      const bw = parseFloat(s.borderTopWidth) || 0;
      const border = bw > 0 && s.borderTopStyle !== "none" ? toRGBA(s.borderTopColor) : null;
      const item = { selector: selectorFor(el), kind: el.tagName.toLowerCase() };
      item.borderRatio = border && border.a > 0 ? Math.round(ratio(over(border, parentBg), parentBg) * 100) / 100 : null;
      item.fillRatio = ownBg && ownBg.a > 0 ? Math.round(ratio(over(ownBg, parentBg), parentBg) * 100) / 100 : null;
      item.hasOutline = s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0;
      const best = Math.max(item.borderRatio || 0, item.fillRatio || 0);
      const isTextField = /^(input|select|textarea)$/.test(item.kind);
      if (isTextField && best < 3) flag(item, "control-boundary-contrast-below-3");
      if (!isTextField && el.tagName === "BUTTON" && best < 3 && !clean(el.textContent)) flag(item, "icon-button-boundary-low-contrast");
      if (el.getAttribute("placeholder") && /^(input|textarea)$/i.test(el.tagName)) {
        const ph = cs(el, "::placeholder");
        const pfg = toRGBA(ph.color);
        const ibg = effectiveBackground(el).color;
        if (pfg) {
          const r = ratio(over(Object.assign({}, pfg, { a: pfg.a * (parseFloat(ph.opacity) || 1) }), ibg), ibg);
          item.placeholderRatio = Math.round(r * 100) / 100;
          if (r < 4.5) flag(item, "placeholder-contrast-below-4.5");
        }
      }
      if (item.flags) uiContrast.push(item);
    });

    const contrastList = Object.values(contrastGroups).sort((a, b) => (a.passesAA === b.passesAA ? b.count - a.count : a.passesAA ? 1 : -1));
    const contrast = cap(contrastList, opt.maxContrastGroups);
    if (contrastList.length > opt.maxContrastGroups) truncated.contrast = contrastList.length;
    const typography = Object.values(typographyGroups).sort((a, b) => b.count - a.count);

    // ------------------------------------------------------------ focus probe
    const focusProbe = [];
    if (opt.runFocusProbe) {
      const previouslyFocused = document.activeElement;
      const candidates = interactive.filter((i) => i.visible && !i.hiddenFromAT && !i.disabled && i.tabindex !== -1 && i.tag !== "audio" && i.tag !== "video").slice(0, opt.maxFocusProbe);
      candidates.forEach((i) => {
        let el;
        try {
          el = document.querySelector(i.selector);
        } catch (e) {}
        if (!el || typeof el.focus !== "function") return;
        const snap = () => {
          const s = cs(el);
          return [s.outlineStyle, s.outlineWidth, s.outlineColor, s.boxShadow, s.backgroundColor, s.borderTopColor, s.borderBottomColor, s.textDecorationLine, s.color].join("|");
        };
        const before = snap();
        const outlineBefore = cs(el);
        const hadOutline = outlineBefore.outlineStyle !== "none" && parseFloat(outlineBefore.outlineWidth) > 0;
        el.focus({ preventScroll: true });
        const focused = document.activeElement === el;
        const after = snap();
        const s = cs(el);
        const outlineNow = s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0;
        const item = {
          selector: i.selector,
          focused,
          outline: outlineNow ? s.outlineWidth + " " + s.outlineStyle + " " + s.outlineColor : "none",
          boxShadow: s.boxShadow === "none" ? null : clean(s.boxShadow, 80),
          visualChangeOnFocus: before !== after,
        };
        if (focused && !item.visualChangeOnFocus && !outlineNow) flag(item, "no-visible-focus-indicator");
        else if (focused && !outlineNow && !item.boxShadow && before !== after) item.note = "focus indicated only by colour/background change – verify 3:1 contrast and size";
        if (focused && outlineNow && parseFloat(s.outlineWidth) < 2 && !hadOutline) item.note = "thin outline (<2px) – 2.4.13 (AAA) would need 2px";
        // obscured by fixed/sticky content? (2.4.11)
        const r = el.getBoundingClientRect();
        if (focused && r.width && r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth) {
          const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          if (top && top !== el && !el.contains(top) && !top.contains(el)) {
            item.obscuredBy = selectorFor(top);
            flag(item, "focused-element-covered-by-other-content");
          }
        }
        focusProbe.push(item);
        el.blur && el.blur();
      });
      if (previouslyFocused && previouslyFocused !== document.body && previouslyFocused.focus) previouslyFocused.focus({ preventScroll: true });
    }

    // --------------------------------------------------------- text spacing 1.4.12
    const dynamicChecks = { textSpacing: { ran: false, clipped: [] }, flags: [] };
    if (opt.runTextSpacing) {
      const style = document.createElement("style");
      style.setAttribute("data-a11y-probe", "1");
      style.textContent =
        "*{line-height:1.5 !important;letter-spacing:0.12em !important;word-spacing:0.16em !important;} p{margin-bottom:2em !important;}";
      const clipCandidates = all.filter((el) => /^(p|li|a|button|span|div|h[1-6]|label|td|th)$/i.test(el.tagName) && isVisible(el) && clean(el.textContent) && el.children.length < 5);
      const before = new Map();
      clipCandidates.forEach((el) => before.set(el, [el.scrollHeight - el.clientHeight, el.scrollWidth - el.clientWidth]));
      document.head.appendChild(style);
      clipCandidates.forEach((el) => {
        const s = cs(el);
        const clips = /hidden|clip|auto|scroll/.test(s.overflowY + s.overflowX);
        const b = before.get(el);
        const dh = el.scrollHeight - el.clientHeight,
          dw = el.scrollWidth - el.clientWidth;
        if (clips && (dh > 1 && dh > b[0] + 1 || dw > 1 && dw > b[1] + 1) && dynamicChecks.textSpacing.clipped.length < 20) {
          dynamicChecks.textSpacing.clipped.push({ selector: selectorFor(el), text: clean(el.textContent, 50), overflow: s.overflowX + "/" + s.overflowY, extraHeightPx: Math.max(0, dh - b[0]), extraWidthPx: Math.max(0, dw - b[1]) });
        }
      });
      style.remove();
      dynamicChecks.textSpacing.ran = true;
      if (dynamicChecks.textSpacing.clipped.length) flag(dynamicChecks, "text-spacing-causes-clipping");
    }

    // ------------------------------------------------------ consistent help 3.2.6
    const helpMechanisms = [];
    interactive.forEach((i) => {
      if (helpMechanisms.length < 15 && i.visible && /\b(help|contact|support|faq|chat|customer service)\b/i.test(i.name)) {
        const el = document.querySelector(i.selector);
        const area = el ? (el.closest("header, [role=banner]") ? "header" : el.closest("footer, [role=contentinfo]") ? "footer" : el.closest("nav, [role=navigation]") ? "nav" : el.closest("main, [role=main]") ? "main" : "other") : "other";
        helpMechanisms.push({ name: i.name, selector: i.selector, area, href: i.href || null });
      }
    });

    // ------------------------------------------------------------- assemble
    const hiddenOrDisabled = (i) => !i.visible;
    const out = {
      schemaVersion: 2,
      collectorVersion: COLLECTOR_VERSION,
      pageMetadata: {
        title: document.title,
        url: window.location.href,
        timestamp: new Date().toISOString(),
        viewport: { width: window.innerWidth, height: window.innerHeight, devicePixelRatio: window.devicePixelRatio },
        userAgent: navigator.userAgent,
        probes: { focusProbe: !!opt.runFocusProbe, textSpacing: !!opt.runTextSpacing },
      },
      document: documentInfo,
      headings: { summary: headingSummary, items: keep("headings", headings) },
      landmarks: { items: keep("landmarks", landmarks), skipLink: documentInfo.skipLink },
      images: keep("images", images),
      links: keep("links", links.filter((l) => !hiddenOrDisabled(l) || (l.flags && l.flags.length))),
      buttons: keep("buttons", buttons.filter((b) => !hiddenOrDisabled(b) || (b.flags && b.flags.length))),
      interactiveOther: keep("interactiveOther", interactive.filter((i) => !links.includes(i) && !buttons.includes(i) && i.visible && (i.flags || []).length)),
      formControls: keep("formControls", formControls),
      authentication,
      tables: keep("tables", tables),
      media: keep("media", media),
      iframes: keep("iframes", iframes),
      motion,
      aria,
      contrast,
      uiContrast,
      typography,
      focusProbe,
      fixedOrStickyElements: fixedOrSticky.slice(0, 30),
      helpMechanisms,
      dynamicChecks,
      stats: {
        totalElements: all.length,
        interactiveElements: interactive.length,
        liveRegions,
        landmarkCounts: { banner: roleCount("banner"), nav: navs.length, main: mainCount, complementary: roleCount("complementary"), contentinfo: roleCount("contentinfo") },
        truncated,
      },
      flagSummary: flagCounts,
    };
    return out;
  };

  // Reflow probe (1.4.10) – meant to be called after resizing the viewport to 320 CSS px wide.
  window.__a11yReflowCheck = function () {
    const de = document.documentElement;
    const offenders = [];
    const vw = de.clientWidth;
    document.querySelectorAll("body *").forEach((el) => {
      if (offenders.length >= 15) return;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.right > vw + 1 && isVisible(el) && !el.closest("pre, table, [style*='overflow']")) {
        offenders.push({ selector: selectorFor(el), right: Math.round(r.right), width: Math.round(r.width), text: clean(el.textContent, 40) });
      }
    });
    return {
      viewportWidth: window.innerWidth,
      scrollWidth: de.scrollWidth,
      clientWidth: vw,
      horizontalScroll: de.scrollWidth > vw + 1,
      offenders,
    };
  };
})();
