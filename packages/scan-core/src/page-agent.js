// In-page agent. This file is evaluated inside the scanned page, so it is plain
// JavaScript, self-contained, and never imports anything. It is one expression:
// a function that returns the agent API. scan-core installs it with
// page.evaluate and calls it by name.
//
// It never writes to the DOM except for one <style> element (animations off).
// Canonical paths live in a WeakMap, not in attributes, so the engines see the
// page as it was served.
(() => {
  "use strict";

  const QUIET_STYLE_ID = "a11yblick-quiet";

  /** @type {WeakMap<Element, string>} */
  let paths = new WeakMap();
  let mutationCount = 0;
  /** @type {MutationObserver[]} */
  let observers = [];

  // ---------------------------------------------------------------- traversal

  /** Every document reachable from `doc`: itself plus same-origin frames. */
  function childDocument(frame) {
    try {
      return frame.contentDocument || null;
    } catch {
      return null;
    }
  }

  /**
   * Visit every element in the composed, nested tree: light DOM, open shadow
   * roots, and same-origin frame documents.
   * @param {Document|ShadowRoot} root
   * @param {(el: Element) => void} visit
   * @param {(root: Document|ShadowRoot) => void} [visitRoot]
   */
  function walk(root, visit, visitRoot) {
    if (visitRoot) visitRoot(root);
    const stack = [];
    for (let c = root.lastElementChild; c; c = c.previousElementSibling) stack.push(c);
    while (stack.length) {
      const el = stack.pop();
      visit(el);
      if (el.shadowRoot) walk(el.shadowRoot, visit, visitRoot);
      if (el.localName === "iframe" || el.localName === "frame") {
        const doc = childDocument(el);
        if (doc) walk(doc, visit, visitRoot);
      }
      for (let c = el.lastElementChild; c; c = c.previousElementSibling) stack.push(c);
    }
  }

  // ---------------------------------------------------------- canonical paths

  /**
   * Canonical path: tag names and positions among same-named siblings only.
   * Ids, classes and every other attribute are ignored on purpose.
   * @param {Element} el
   */
  function computePath(el) {
    const parts = [];
    /** @type {Node|null} */
    let node = el;
    while (node) {
      if (node.nodeType === 1) {
        const e = /** @type {Element} */ (node);
        let index = 1;
        for (let s = e.previousElementSibling; s; s = s.previousElementSibling) {
          if (s.localName === e.localName) index++;
        }
        parts.push(`${e.localName}[${index}]`);
        node = e.parentNode;
      } else if (node.nodeType === 11 && /** @type {ShadowRoot} */ (node).host) {
        parts.push("shadow-root()");
        node = /** @type {ShadowRoot} */ (node).host;
      } else if (node.nodeType === 9) {
        const view = /** @type {Document} */ (node).defaultView;
        let frame = null;
        try {
          frame = view ? view.frameElement : null;
        } catch {
          frame = null;
        }
        if (!frame) break;
        parts.push("document-node()");
        node = frame;
      } else {
        break;
      }
    }
    return "/" + parts.reverse().join("/");
  }

  function snapshot() {
    paths = new WeakMap();
    let count = 0;
    walk(document, (el) => {
      paths.set(el, computePath(el));
      count++;
    });
    return count;
  }

  // ---------------------------------------------------------------- mutations

  function isOwnNode(node) {
    return node && node.nodeType === 1 && /** @type {Element} */ (node).id === QUIET_STYLE_ID;
  }

  /** Words with their numbers left out: "Up 6h 36m 7s" and "Up 12h 0m 7s" are the same. */
  const wordsOf = (text) => (text || "").replace(/\d+(?:[.,:]\d+)*/g, "0");

  /**
   * Whether all that happened is that the numbers in a line of text counted
   * on (a clock, a time since). No check reads a number's value, so what the
   * engines found still holds. A style sheet's or a script's text is not a line of text.
   * @param {MutationRecord} r
   */
  function onlyCounted(r) {
    const holder = r.type === "characterData" ? r.target.parentNode : r.target;
    if (!holder || /^(style|script|title|textarea)$/i.test(holder.nodeName)) return false;
    if (r.type === "characterData") return r.target.nodeType === 3 && wordsOf(r.oldValue) === wordsOf(r.target.data);
    if (r.type !== "childList" || r.addedNodes.length !== 1 || r.removedNodes.length !== 1) return false;
    const [now, before] = [r.addedNodes[0], r.removedNodes[0]];
    return now.nodeType === 3 && before.nodeType === 3 && wordsOf(now.data) === wordsOf(before.data);
  }

  /** @param {MutationRecord[]} records */
  function countRecords(records) {
    let n = 0;
    for (const r of records) {
      if (isOwnNode(r.target) || onlyCounted(r)) continue;
      if (r.type === "childList") {
        const touched = [...r.addedNodes, ...r.removedNodes];
        if (touched.length && touched.every(isOwnNode)) continue;
      }
      n++;
    }
    return n;
  }

  function stopCounting() {
    for (const o of observers) {
      mutationCount += countRecords(o.takeRecords());
      o.disconnect();
    }
    observers = [];
  }

  function startCounting() {
    stopCounting();
    mutationCount = 0;
    walk(
      document,
      () => {},
      (root) => {
        const o = new MutationObserver((records) => {
          mutationCount += countRecords(records);
        });
        o.observe(root, { subtree: true, childList: true, attributes: true, characterData: true, characterDataOldValue: true });
        observers.push(o);
      },
    );
  }

  function mutations() {
    for (const o of observers) mutationCount += countRecords(o.takeRecords());
    return mutationCount;
  }

  // ------------------------------------------------------------ stabilization

  function quiet() {
    if (document.getElementById(QUIET_STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = QUIET_STYLE_ID;
    // Near-zero durations rather than `none`, so elements land in the end
    // state of their animation instead of staying at the start state.
    style.textContent =
      "*,*::before,*::after{animation-duration:0.001ms!important;animation-delay:0s!important;" +
      "animation-iteration-count:1!important;transition-duration:0.001ms!important;" +
      "transition-delay:0s!important;scroll-behavior:auto!important}";
    (document.head || document.documentElement).appendChild(style);
  }

  /**
   * Animations off, lazy content loaded, then wait until the DOM has been
   * quiet for `quietMs` (or `capMs` has passed).
   * @param {number} quietMs
   * @param {number} capMs
   */
  async function stabilize(quietMs, capMs) {
    quiet();
    passed = new WeakSet();
    walk(document, (el) => void passed.add(el));
    await scrollThrough();
    await imagesLoaded(Math.min(2000, capMs));
    await measuredAgain(Math.min(2000, capMs));
    return settle(quietMs, capMs);
  }

  /** The elements that were there when the page was last scrolled through. @type {WeakSet<Element>} */
  let passed = new WeakSet();

  /**
   * Whether anything below the first screen has arrived since the last
   * scroll through began. Such content was never near the viewport, so what
   * it loads on coming into view (its images) has not been asked for.
   */
  function arrivedBelow() {
    let found = false;
    walk(document, (el) => {
      if (found || passed.has(el)) return;
      const box = el.getBoundingClientRect();
      found = box.width > 0 && box.height > 0 && (box.bottom > window.innerHeight || el.ownerDocument !== document);
    });
    return found;
  }

  /**
   * Some scripts measure text to place things (a menu that slides to its
   * current item) and do it before or after the web fonts arrive, as it
   * happens, so the same page lands in one of several places. Once the fonts
   * are there the page is told what a change of window size tells it, and
   * measures again.
   */
  async function measuredAgain(capMs) {
    const fonts = document.fonts;
    if (!fonts || fonts.size === 0) return;
    await Promise.race([fonts.ready, new Promise((resolve) => setTimeout(resolve, capMs))]);
    window.dispatchEvent(new Event("resize"));
  }

  /** Wait (briefly) for images that have started loading to finish. */
  function imagesLoaded(capMs) {
    const pending = [];
    walk(document, (el) => {
      if (el.localName === "img" && !el.complete && el.currentSrc) pending.push(el);
    });
    if (pending.length === 0) return Promise.resolve();
    return new Promise((resolve) => {
      let left = pending.length;
      const done = () => {
        if (--left <= 0) resolve();
      };
      for (const img of pending) {
        img.addEventListener("load", done, { once: true });
        img.addEventListener("error", done, { once: true });
      }
      setTimeout(resolve, capMs);
    });
  }

  /** Wait until the images in the top of the page can be drawn at once, or for so long at most. */
  function imagesDrawn(height, capMs) {
    const waits = [];
    walk(document, (el) => {
      if (el.localName !== "img" || !el.currentSrc) return;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.top + window.scrollY < height && r.bottom + window.scrollY > 0) waits.push(el.decode().catch(() => {}));
    });
    return Promise.race([Promise.all(waits), new Promise((resolve) => setTimeout(resolve, capMs))]).then(() => waits.length);
  }

  /**
   * Scroll the page through once, top to bottom and back. Content that loads
   * when it nears the viewport (lazy images, intersection observers) loads
   * now, before the engines run, instead of when an engine scrolls an element
   * into view halfway through its checks.
   */
  async function scrollThrough() {
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const root = document.scrollingElement || document.documentElement;
    if (!root) return;
    const step = Math.max(200, window.innerHeight);
    for (let i = 0, y = 0; i < 40 && y < root.scrollHeight; i++, y += step) {
      window.scrollTo(0, y);
      await frame();
    }
    window.scrollTo(0, root.scrollHeight);
    await frame();
    window.scrollTo(0, 0);
    await frame();
  }

  function settle(quietMs, capMs) {
    return new Promise((resolve) => {
      const started = performance.now();
      let seen = 0;
      let timer = 0;
      /** @type {MutationObserver[]} */
      const local = [];
      const finish = (stable) => {
        clearTimeout(timer);
        clearTimeout(cap);
        for (const o of local) o.disconnect();
        resolve({ stable, waitedMs: Math.round(performance.now() - started), mutations: seen, arrived: arrivedBelow() });
      };
      const arm = () => {
        clearTimeout(timer);
        timer = setTimeout(() => finish(true), quietMs);
      };
      const cap = setTimeout(() => finish(false), capMs);
      walk(
        document,
        () => {},
        (root) => {
          const o = new MutationObserver((records) => {
            const n = countRecords(records);
            if (n === 0) return;
            seen += n;
            arm();
          });
          o.observe(root, { subtree: true, childList: true, attributes: true, characterData: true, characterDataOldValue: true });
          local.push(o);
        },
      );
      arm();
    });
  }

  // ---------------------------------------------------------------- redaction

  const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
  const PHONE = /(?<![\w.])(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}(?![\w])/g;
  // For pictures: the same number, however its groups are spaced in the
  // markup; tried from one position at a time, without and with a prefix.
  const PHONE_AT = [/(?:\(\d{3}\)|\d{3})[\s.-]*\d{3}[\s.-]*\d{4}/y, /\+?\d{1,3}[\s.-]*(?:\(\d{3}\)|\d{3})[\s.-]*\d{3}[\s.-]*\d{4}/y];
  const TEXT_LIMIT = 80;
  const ATTR_LIMIT = 200;
  const MAX_DEPTH = 3;
  const MAX_CHILDREN = 8;
  const MAX_ATTRS = 100; // these limits are held to again in answers.ts

  function mask(text) {
    return text.replace(EMAIL, "[email]").replace(PHONE, "[phone]");
  }

  function shorten(text, limit) {
    return text.length > limit ? text.slice(0, limit) + "…" : text;
  }

  /**
   * Redacted structural copy of an element. Nothing a visitor typed, and no
   * email address or phone number, leaves the page.
   * @param {Element} el
   * @param {number} depth
   */
  function capture(el, depth) {
    const attrs = [];
    for (const attr of el.attributes) {
      if (attr.name === "value") continue;
      if (attrs.length >= MAX_ATTRS) break;
      attrs.push([attr.name.slice(0, 200), shorten(mask(attr.value), ATTR_LIMIT)]);
    }
    const node = { t: el.localName.slice(0, 200), a: attrs, c: [] };
    // The outermost elements are copied without their contents: those are
    // the whole page, not a description of the element, and what a script
    // happens to have added to the head (a stylesheet for a part of the page
    // that loaded late, on one visit and not the next) would make the same
    // page look different from scan to scan.
    if (el === document.documentElement || el === document.head || el === document.body) return node;
    // Form-field contents are dropped whole: typed text, selected options.
    if (el.localName === "textarea" || el.isContentEditable === true || el.getAttribute("role") === "textbox") {
      return node;
    }
    const kids = [];
    for (const child of el.childNodes) {
      if (isOwnNode(child)) continue; // our own <style> is not part of the page
      if (child.nodeType === 1) kids.push(child);
      else if (child.nodeType === 3 && child.nodeValue && child.nodeValue.trim()) kids.push(child);
    }
    if (depth >= MAX_DEPTH) {
      if (kids.length) node.more = kids.length;
      return node;
    }
    let shown = 0;
    for (const child of kids) {
      if (shown >= MAX_CHILDREN) break;
      shown++;
      if (child.nodeType === 3) {
        const text = child.nodeValue.replace(/\s+/g, " ").trim();
        node.c.push(shorten(mask(text), TEXT_LIMIT));
      } else {
        node.c.push(capture(/** @type {Element} */ (child), depth + 1));
      }
    }
    if (kids.length > shown) node.more = kids.length - shown;
    return node;
  }

  // ----------------------------------------------------------------- landmark

  const ROLE_LANDMARKS = new Set([
    "banner",
    "navigation",
    "main",
    "contentinfo",
    "complementary",
    "search",
    "form",
    "region",
  ]);
  const SECTIONING = new Set(["article", "aside", "main", "nav", "section"]);

  function parentOf(node) {
    if (node.parentElement) return node.parentElement;
    const root = node.getRootNode ? node.getRootNode() : null;
    if (root && root.nodeType === 11 && root.host) return root.host;
    if (root && root.nodeType === 9) {
      try {
        return root.defaultView ? root.defaultView.frameElement : null;
      } catch {
        return null;
      }
    }
    return null;
  }

  function hasName(el) {
    return el.hasAttribute("aria-label") || el.hasAttribute("aria-labelledby") || el.hasAttribute("title");
  }

  function insideSectioning(el) {
    for (let p = el.parentElement; p; p = p.parentElement) {
      if (SECTIONING.has(p.localName)) return true;
    }
    return false;
  }

  function landmarkRole(el) {
    const role = (el.getAttribute("role") || "").trim().split(/\s+/)[0];
    if (role) return ROLE_LANDMARKS.has(role) ? role : null;
    switch (el.localName) {
      case "main":
        return "main";
      case "nav":
        return "navigation";
      case "aside":
        return "complementary";
      case "search":
        return "search";
      case "header":
        return insideSectioning(el) ? null : "banner";
      case "footer":
        return insideSectioning(el) ? null : "contentinfo";
      case "form":
        return hasName(el) ? "form" : null;
      case "section":
        return hasName(el) ? "region" : null;
      default:
        return null;
    }
  }

  function landmarkOf(el) {
    for (let node = el; node; node = parentOf(node)) {
      const role = landmarkRole(node);
      if (role) return role;
    }
    return "none";
  }

  // --------------------------------------------------------------- resolution

  /**
   * axe target: one entry per frame level; an entry that is an array walks
   * shadow roots.
   * @param {(string|string[])[]} target
   */
  function resolveAxe(target) {
    /** @type {Document|ShadowRoot|null} */
    let scope = document;
    let el = null;
    for (let i = 0; i < target.length; i++) {
      if (!scope) return null;
      const step = target[i];
      const chain = Array.isArray(step) ? step : [step];
      el = null;
      for (let j = 0; j < chain.length; j++) {
        if (!scope) return null;
        el = scope.querySelector(chain[j]);
        if (!el) return null;
        if (j < chain.length - 1) scope = el.shadowRoot;
      }
      if (i < target.length - 1) scope = el ? childDocument(el) : null;
    }
    return el;
  }

  /**
   * Alfa path, e.g. /html[1]/body[1]/p[1]/text()[2] or .../span[1]/@role.
   * Text nodes and attributes resolve to the element that owns them; the
   * document itself resolves to its root element.
   * @param {string} path
   */
  function resolveAlfa(path) {
    /** @type {Node|null} */
    let node = document;
    const steps = path.split("/").filter(Boolean);
    for (const step of steps) {
      if (!node) return null;
      if (step === "shadow-root()") {
        node = /** @type {Element} */ (node).shadowRoot || null;
        continue;
      }
      if (step === "document-node()") {
        node = childDocument(node);
        continue;
      }
      if (step.startsWith("@")) continue; // attribute: stay on the owner
      const m = /^(.+?)\[(\d+)\]$/.exec(step);
      if (!m) return null;
      const name = m[1];
      const wanted = Number(m[2]);
      let seen = 0;
      let found = null;
      if (name === "text()" || name === "comment()" || name === "node()") {
        const type = name === "text()" ? 3 : name === "comment()" ? 8 : 0;
        for (const child of node.childNodes) {
          if (type === 0 || child.nodeType === type) {
            seen++;
            if (seen === wanted) {
              found = child;
              break;
            }
          }
        }
        if (!found) return null;
        // Text and comments are identified by the element that contains them.
        return found.nodeType === 1 ? found : node.nodeType === 1 ? node : null;
      }
      for (let child = /** @type {ParentNode} */ (node).firstElementChild; child; child = child.nextElementSibling) {
        if (child.localName === name) {
          seen++;
          if (seen === wanted) {
            found = child;
            break;
          }
        }
      }
      node = found;
    }
    if (!node) return null;
    if (node.nodeType === 9) return /** @type {Document} */ (node).documentElement;
    return node.nodeType === 1 ? node : null;
  }

  function inContentArea(el, selector) {
    if (!selector) return null;
    try {
      for (let node = el; node; node = parentOf(node)) {
        if (node.matches && node.matches(selector)) return true;
      }
    } catch {
      return null;
    }
    return false;
  }

  /**
   * @param {{kind: "axe", selector: (string|string[])[]} | {kind: "alfa", path: string}} ref
   * @param {{detail: boolean, contentSelector?: string}} options
   */
  function resolveOne(ref, options) {
    let el = null;
    try {
      el = ref.kind === "axe" ? resolveAxe(ref.selector) : resolveAlfa(ref.path);
    } catch {
      el = null;
    }
    if (!el) return { path: null };
    const path = paths.get(el) || null;
    if (!options.detail) return { path };
    return {
      path,
      snippet: capture(el, 0),
      landmark: landmarkOf(el),
      inContent: inContentArea(el, options.contentSelector),
      empty: !el.firstElementChild && !el.shadowRoot && !(el.textContent || "").trim() && !el.hasAttribute("aria-owns"),
    };
  }

  /**
   * @param {{ref: any, detail: boolean}[]} requests
   * @param {string} [contentSelector]
   */
  function resolve(requests, contentSelector) {
    return requests.map((r) => resolveOne(r.ref, { detail: r.detail, contentSelector }));
  }

  /**
   * What `resolve` says, of elements the browser has named.
   * @param {Element[]} elements
   * @param {string} [contentSelector]
   */
  function describe(elements, contentSelector) {
    return elements.map((el) => ({ path: computePath(el), snippet: capture(el, 0), landmark: landmarkOf(el), inContent: inContentArea(el, contentSelector) }));
  }

  // ---------------------------------------------------------------- page info

  const ID_REFS = ["for", "headers", "aria-labelledby", "aria-describedby", "aria-controls", "aria-owns", "aria-activedescendant", "aria-details", "aria-errormessage", "aria-flowto", "list", "form"];

  /**
   * An element's markup with every id replaced by its place in the order of
   * ids, and every reference to one changed with it. A page that numbers its
   * ids as it draws ("table1-h0" on one visit, "table2-h0" on the next) then
   * has the same markup each time, while a reference that now points to a
   * different element still shows. Works on a copy; the page is not touched.
   * @param {Element} area
   */
  function steadyIds(area) {
    const copy = /** @type {Element} */ (area.cloneNode(true));
    const all = [copy, ...copy.querySelectorAll("*")];
    const names = new Map();
    for (const el of all) {
      const id = el.getAttribute("id");
      if (id && !names.has(id)) names.set(id, `id-${names.size + 1}`);
    }
    if (names.size === 0) return area.outerHTML || "";
    const rename = (token) => names.get(token) || token;
    for (const el of all) {
      const id = el.getAttribute("id");
      if (id) el.setAttribute("id", rename(id));
      for (const name of ID_REFS) {
        const value = el.getAttribute(name);
        if (value) el.setAttribute(name, value.split(/\s+/).map(rename).join(" "));
      }
      const href = el.getAttribute("href");
      if (href && href.startsWith("#")) el.setAttribute("href", "#" + rename(href.slice(1)));
    }
    return copy.outerHTML || "";
  }

  /** @param {string[]} selectors */
  function pageInfo(selectors, contentSelector) {
    let elements = 0;
    const frames = [];
    // Links of the page itself (shadow DOM included, frames not): where a
    // crawler may go next. `href` is the resolved address.
    const links = new Set();
    // Those among them with a link a visitor can see, as the page stands or once a part of it is opened.
    // Opacity is not asked about: much of what fades in as one scrolls has
    // none until then.
    const shown = new Set();
    const boxed = (el) => [...el.getClientRects()].some((r) => r.width > 0 && r.height > 0);
    const visible = (el) => {
      if (el.localName === "area") {
        // An area has no box of its own: it is where the image that uses its map is.
        const name = el.closest("map")?.name;
        return Boolean(name) && [...el.getRootNode().querySelectorAll("img[usemap]")].some((img) => img.useMap === "#" + name && visible(img));
      }
      if (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true })) return false;
      return boxed(el) || [...el.querySelectorAll("*")].some((inner) => boxed(inner) && (!inner.checkVisibility || inner.checkVisibility({ visibilityProperty: true })));
    };
    // A part that is closed now and has a control that opens it, such as a
    // tab, a fold or a menu: what is in it can be seen by any visitor.
    const above = (el) => el.assignedSlot || el.parentElement || (el.getRootNode() instanceof ShadowRoot ? el.getRootNode().host : null);
    const within = (part, el) => {
      for (let e = el; e; e = above(e)) if (e === part) return true;
      return false;
    };
    const hides = (el) => {
      const style = getComputedStyle(el);
      if (style.display === "none" || style.contentVisibility === "hidden") return true;
      const up = above(el);
      return style.visibility !== "visible" && (!up || getComputedStyle(up).visibility === "visible");
    };
    const ways = new Map();
    const controls = (part) => {
      if (ways.has(part)) return ways.get(part);
      const root = part.getRootNode();
      const found = [];
      if (part.id) {
        const id = CSS.escape(part.id);
        found.push(...root.querySelectorAll(`[aria-controls~="${id}"], [popovertarget="${id}"]`));
      }
      if (part.getAttribute("role") === "tabpanel") {
        for (const id of (part.getAttribute("aria-labelledby") || "").split(/\s+/)) {
          const tab = id && root.querySelector(`[role="tab"][id="${CSS.escape(id)}"]`);
          if (tab) found.push(tab);
        }
      }
      // A fold that names nothing: its button is just before it.
      // One that names another part opens that part, and not this one.
      const before = part.previousElementSibling;
      const folds = '[aria-expanded="false"]:not([aria-controls])';
      if (before) found.push(...(before.matches(folds) ? [before] : before.querySelectorAll(folds)));
      const outside = found.filter((control) => !within(part, control));
      ways.set(part, outside);
      return outside;
    };
    const canOpen = new Map();
    const reachable = (el, depth = 0) => {
      if (depth > 5) return false;
      let closed = false;
      for (let e = el; e; e = above(e)) {
        if (e.localName === "details" && !e.open) {
          const summary = [...e.children].find((c) => c.localName === "summary");
          // Without a summary of its own a fold gets one from the browser; a summary nobody can see opens nothing.
          if (summary ? !visible(summary) && !reachable(summary, depth + 1) : !boxed(e) && !hides(e)) return false;
          if (!summary || !within(summary, el)) closed = true;
        }
        if (hides(e)) {
          if (!canOpen.has(e)) {
            canOpen.set(e, false);
            canOpen.set(e, controls(e).some((control) => visible(control) || reachable(control, depth + 1)));
          }
          if (!canOpen.get(e)) return false;
          closed = true;
        }
      }
      return closed;
    };
    const collect = (root) => {
      const stack = [];
      for (let c = root.lastElementChild; c; c = c.previousElementSibling) stack.push(c);
      while (stack.length) {
        const el = stack.pop();
        if ((el.localName === "a" || el.localName === "area") && el.hasAttribute("href") && typeof el.href === "string" && /^https?:/i.test(el.href)) {
          links.add(el.href);
          if (!shown.has(el.href) && (visible(el) || reachable(el))) shown.add(el.href);
        }
        if (el.shadowRoot) collect(el.shadowRoot);
        for (let c = el.lastElementChild; c; c = c.previousElementSibling) stack.push(c);
      }
    };
    if (document.documentElement) collect(document);
    // What the head holds is not counted: it is never shown, and scripts
    // add stylesheets and other scripts to it at times of their own choosing.
    const head = document.head;
    walk(document, (el) => {
      if (!head || el === head || !head.contains(el)) elements++;
      if (el.localName === "iframe" || el.localName === "frame") {
        frames.push(el.getAttribute("src") || "");
      }
    });
    // The markup of the content area, for telling whether a page changed:
    // the site's own selector, else its main landmark, else the body. Markup
    // and not just text, because a fix is often an attribute (a text
    // alternative, a label) that changes no visible text.
    let area = null;
    try {
      if (contentSelector) area = document.querySelector(contentSelector);
    } catch {
      area = null;
    }
    area = area || document.querySelector("main, [role=main]") || document.body;
    const content = area ? steadyIds(area).slice(0, 2000000) : "";
    const matched = [];
    for (const selector of selectors) {
      try {
        if (document.querySelector(selector)) matched.push(selector);
      } catch {
        // an invalid marker selector matches nothing
      }
    }
    const body = document.body;
    return {
      title: (document.title || "").slice(0, 1000),
      elements,
      frames,
      matched,
      textLength: body ? (body.innerText || "").trim().length : 0,
      html: document.documentElement ? document.documentElement.outerHTML.slice(0, 200000) : "",
      contentType: (document.contentType || "").slice(0, 200),
      links: [...links].slice(0, 5000),
      hiddenLinks: [...links].slice(0, 5000).filter((link) => !shown.has(link)),
      content,
    };
  }

  /**
   * The page's large images, where they are, and what the page says in text:
   * whether an image full of text says anything the page does not. An image
   * no one can see now is left out. Text that is not shown counts as said, so
   * that a closed section never makes an image look worse than it is.
   */
  function largeImages(minSide, minArea, most, contentSelector) {
    const images = [];
    const parts = [];
    let length = 0;
    const read = (root) => {
      const texts = document.createTreeWalker(root, 4);
      for (let n = texts.nextNode(); n && length < 1000000; n = texts.nextNode()) {
        const holder = n.parentElement;
        if (!holder || /^(script|style|noscript|template)$/.test(holder.localName)) continue;
        parts.push(n.nodeValue);
        length += n.nodeValue.length;
      }
    };
    walk(document, (el) => {
      if (el.localName !== "img" || el.ownerDocument !== document || images.length >= most) return;
      const box = el.getBoundingClientRect();
      if (box.width < minSide || box.height < minSide || box.width * box.height < minArea) return;
      if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return;
      if (box.left + window.scrollX < 0 || box.top + window.scrollY < 0) return;
      const name = `${el.getAttribute("aria-label") || ""} ${el.getAttribute("alt") || ""} ${el.getAttribute("title") || ""}`;
      images.push({ path: paths.get(el) || computePath(el), snippet: capture(el, 0), landmark: landmarkOf(el), inContent: inContentArea(el, contentSelector), name, x: box.left + window.scrollX, y: box.top + window.scrollY, w: box.width, h: box.height });
    }, (root) => { if (root.ownerDocument === document || root === document) read(root); });
    const area = document.querySelector("main, [role=main]") || document.body;
    const pdf = !!area && [...area.querySelectorAll("a[href]")].some((a) => /\.pdf(?:$|[?#])/i.test(a.getAttribute("href") || ""));
    return { images, text: parts.join(" ").slice(0, 1000000), pdf, pageHeight: document.documentElement.scrollHeight };
  }

  /**
   * Scroll a large image into the window, for its picture. True only when it
   * is then where it was on the page, whole, with nothing in front of it: the
   * picture is then the one a window as tall as the page would show.
   */
  function bringImage(x, y, w, h) {
    window.scrollTo({ left: 0, top: Math.max(0, y - (window.innerHeight - h) / 2), behavior: "instant" });
    const left = x - window.scrollX;
    const top = y - window.scrollY;
    if (left < 0 || top < 0 || left + w > window.innerWidth || top + h > window.innerHeight) return false;
    let image = null;
    for (const across of [0.02, 0.5, 0.98]) {
      for (const down of [0.02, 0.25, 0.5, 0.75, 0.98]) {
        const el = document.elementFromPoint(left + w * across, top + h * down);
        if (!el || el.localName !== "img" || (image && el !== image)) return false;
        image = el;
      }
    }
    const box = image.getBoundingClientRect();
    return Math.abs(box.left - left) < 0.5 && Math.abs(box.top - top) < 0.5 && Math.abs(box.width - w) < 0.5 && box.height > h - 0.5;
  }

  // ------------------------------------------------------------------- reflow

  const SHOWN = "img, picture, video, audio, canvas, svg, iframe, object, embed, input, select, textarea, button, progress, meter";

  /**
   * What reaches past the right edge of the window, for a page narrowed
   * before (design §5.17). Looked for by what a reader sees, text and pictures
   * and controls, and named by the outermost element that is itself too wide.
   * Left out: what is not shown, a picture that is only decoration, what
   * stays in place while the page scrolls, and what a box of its own scrolls
   * or cuts off. Where the page cannot be scrolled sideways, what is wholly
   * past the edge is parked there (a menu, say) and is left out too.
   */
  function tooWide(most, contentSelector) {
    const html = document.documentElement;
    const width = html.clientWidth;
    // What is clipped, and not hidden, adds nothing to the width that can be asked for: such a page is looked through.
    const clips = () => [html, document.body].some((el) => el && getComputedStyle(el).overflowX === "clip");
    window.scrollTo({ left: 0, top: 0, behavior: "instant" });
    if (Math.max((document.scrollingElement || html).scrollWidth, document.body ? document.body.scrollWidth : 0) <= width + 1 && !clips()) return [];
    const styles = new Map();
    const styleOf = (el) => {
      let s = styles.get(el);
      if (!s) {
        const { overflowX, position, direction } = getComputedStyle(el);
        styles.set(el, (s = { overflowX, position, direction }));
      }
      return s;
    };
    // What html says of its overflow is the window's; when it says nothing, what body says is.
    const ofBody = styleOf(html).overflowX === "visible";
    const windows = ofBody && document.body ? styleOf(document.body).overflowX : styleOf(html).overflowX;
    const shuts = (overflow) => overflow === "hidden" || overflow === "clip";
    // Where html and body both cut, it is body that cuts what is in it: that is as far out of reach as past the window's edge.
    const twice = !ofBody && document.body && shuts(styleOf(document.body).overflowX) && document.body.getBoundingClientRect().right <= width + 1;
    const cut = shuts(windows) || Boolean(twice);
    // A page that runs from right to left grows on the other side.
    if (styleOf(html).direction === "rtl" || (document.body && styleOf(document.body).direction === "rtl")) throw new Error("a page that runs from right to left");
    const found = new Map();
    const piece = (from, left, right) => {
      if (right <= width + 1 || (cut && left >= width)) return;
      let widest = null;
      for (let el = from; el; el = parentOf(el)) {
        const { overflowX, position } = styleOf(el);
        if (position === "fixed") return;
        const its = el.getBoundingClientRect().right;
        if (el !== html && !((ofBody || twice) && el === document.body) && overflowX !== "visible") {
          right = Math.min(right, its);
          if (right <= width + 1 || left >= right) return;
        }
        if (its > width + 1) widest = el;
      }
      const el = widest || from;
      found.set(el, Math.max(found.get(el) || 0, right));
    };
    const seen = (el) => !el.checkVisibility || el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    walk(document, (el) => {
      if (el.ownerDocument !== document || /^(script|style|noscript|template|title|option)$/.test(el.localName)) return;
      const inSvg = el.closest("svg");
      if (inSvg && inSvg !== el) return;
      if (el.matches(SHOWN)) {
        const box = el.getBoundingClientRect();
        if (box.right <= width + 1 || box.width < 1 || box.height < 1 || !seen(el)) return;
        if ((el.localName === "img" && el.getAttribute("alt") === "") || (/^(img|svg|canvas|picture)$/.test(el.localName) && el.closest('[aria-hidden="true"], [role="presentation"], [role="none"]'))) return;
        piece(el, box.left, box.right);
        return;
      }
      for (let n = el.firstChild; n; n = n.nextSibling) {
        if (n.nodeType !== 3 || !/\S/.test(n.nodeValue)) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        const box = range.getBoundingClientRect();
        if (box.right <= width + 1 || box.width < 1 || box.height < 1 || !seen(el)) continue;
        for (const line of range.getClientRects()) piece(el, line.left, line.right);
      }
    });
    const elements = [...found.keys()].sort((a, b) => (a.compareDocumentPosition(b) & 4 ? -1 : 1)).slice(0, most);
    const at = describe(elements, contentSelector);
    return elements.map((el, i) => ({ ...at[i], right: found.get(el), cut }));
  }

  // ------------------------------------------------------------------ colours

  /**
   * Two questions about colour that neither engine asks (design §5.18).
   *
   * `sided`: the first text whose colour the page sets with no background
   * behind it, or that has a background the page sets and no colour of its
   * own (W3C failure F24). Whether the page set a colour is found by asking
   * the browser for its dark defaults: what the page set stays, what it did
   * not changes. Only the certain cases: a background picture, a see-through
   * background and a link in the browser's own blue are left alone.
   *
   * `links`: links in a sentence that differ from the words around them in
   * colour, by less than 3 to 1, and in nothing else but the typeface.
   *
   * The page is left as it was.
   */
  function colours(most, contentSelector) {
    const clear = (c) => c === "transparent" || /[,/] ?0\)$/.test(c);
    const seen = (el) => {
      const box = el.getBoundingClientRect();
      return box.width > 1 && box.height > 1 && (!el.checkVisibility || el.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
    };
    const texts = [];
    const anchors = [];
    const roots = [document];
    walk(document, (el) => {
      if (el.ownerDocument !== document) return;
      if (el.shadowRoot) roots.push(el.shadowRoot);
      if (/^(script|style|noscript|template|title|option)$/.test(el.localName) || el.closest("svg")) return;
      if (el.localName === "a" && el.hasAttribute("href") && /^(link)?$/.test(el.getAttribute("role") || "") && seen(el)) anchors.push(el);
      for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && /[\p{L}\p{N}]/u.test(n.nodeValue)) return void (seen(el) && texts.push(el));
    });

    // ---- links, first: the page is still as it was
    const pen = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const rgb = new Map();
    /** Red, green and blue, whatever way the colour is written; null when it is see-through. */
    const rgbOf = (c) => {
      if (!rgb.has(c)) {
        pen.clearRect(0, 0, 1, 1);
        pen.fillStyle = c;
        pen.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
        rgb.set(c, a === 255 ? [r, g, b] : null);
      }
      return rgb.get(c);
    };
    const light = (c) => {
      const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (one, other) => {
      const [a, b] = [rgbOf(one), rgbOf(other)];
      if (!a || !b) return null;
      const [x, y] = [light(a), light(b)];
      return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    };
    const blockOf = (el) => {
      let b = parentOf(el);
      while (b && /^(inline|contents)/.test(getComputedStyle(b).display)) b = parentOf(b);
      return b;
    };
    const beside = new Map();
    for (const el of texts) {
      if (el.closest("a, button")) continue;
      const block = /^(inline|contents)/.test(getComputedStyle(el).display) ? blockOf(el) : el;
      if (!block || beside.has(block)) continue;
      for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && /\p{L}{2}/u.test(n.nodeValue)) beside.set(block, el);
    }
    const EDGES = ["Top", "Right", "Bottom", "Left"];
    const marked = (el, text) => {
      const s = getComputedStyle(el);
      if (s.textDecorationLine !== "none" && s.textDecorationLine !== text.textDecorationLine) return true;
      if (EDGES.some((e) => s[`border${e}Style`] !== "none" && parseFloat(s[`border${e}Width`]) > 0 && !clear(s[`border${e}Color`]))) return true;
      if ((s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== "none") return true;
      if (!clear(s.backgroundColor) || s.backgroundImage !== "none") return true;
      if (["fontWeight", "fontStyle", "fontSize", "textTransform", "fontVariant", "letterSpacing"].some((p) => s[p] !== text[p])) return true;
      if (s.verticalAlign !== text.verticalAlign && !/^(baseline|middle|top|bottom|text-top|text-bottom)$/.test(s.verticalAlign)) return true; // raised or lowered, as a footnote is
      return ["::before", "::after"].some((w) => !/^(none|normal|"\s*")$/.test(getComputedStyle(el, w).content));
    };
    const links = anchors.filter((a) => {
      if (!/\S/.test(a.innerText || "") || a.querySelector("img, svg, picture, video, canvas")) return false;
      const near = beside.get(blockOf(a));
      if (!near || near.contains(a) && near.localName === "a") return false;
      const text = getComputedStyle(near);
      const own = getComputedStyle(a).color;
      if (own === text.color) return false; // not told apart by colour either
      const apart = ratio(own, text.color);
      if (apart !== null && apart >= 3) return false;
      for (let el = a; el && el !== near && !el.contains(near) && el !== blockOf(a); el = parentOf(el)) if (marked(el, text)) return false;
      return ![...a.querySelectorAll("*")].some((el) => marked(el, text));
    });
    if (links.length > most) throw new Error("more links than can be asked about");

    // ---- what the page sets, and what it leaves to the browser
    const still = new CSSStyleSheet();
    const sheets = roots.map((root) => [...root.adoptedStyleSheets]); // a copy: the list itself is live
    let first = null;
    try {
      for (const root of roots) root.adoptedStyleSheets = [...root.adoptedStyleSheets, still];
      const look = (scheme) => {
        still.replaceSync(`*, *::before, *::after { transition: none !important; animation: none !important } :root:root:root { color-scheme: ${scheme} !important }`);
        const grounds = new Map();
        const groundOf = (el) => {
          if (!grounds.has(el)) {
            const s = getComputedStyle(el);
            grounds.set(el, { color: s.backgroundColor, image: s.backgroundImage !== "none" });
          }
          return grounds.get(el);
        };
        return texts.map((el) => {
          const s = getComputedStyle(el);
          let ground = null;
          for (let b = el; b && !ground; b = parentOf(b)) if (groundOf(b).image || !clear(groundOf(b).color)) ground = groundOf(b);
          return { color: s.color, scheme: s.colorScheme, ground };
        });
      };
      const day = look("light");
      const night = look("dark");
      const at = texts.findIndex((el, i) => {
        if (/dark/.test(day[i].scheme) || !/dark/.test(night[i].scheme)) return false; // it sets a scheme of its own, so nothing can be told
        const ground = day[i].ground;
        if (day[i].color === night[i].color) return !ground && !night[i].ground;
        if (day[i].color !== "rgb(0, 0, 0)" || night[i].color !== "rgb(255, 255, 255)") return false;
        return Boolean(ground && !ground.image && night[i].ground && night[i].ground.color === ground.color && rgbOf(ground.color));
      });
      if (at >= 0) first = { el: texts[at], ground: Boolean(day[at].ground) };
    } finally {
      roots.forEach((root, i) => (root.adoptedStyleSheets = sheets[i]));
    }
    return { sided: first ? { ...describe([first.el], contentSelector)[0], ground: first.ground } : null, links: describe(links, contentSelector) };
  }

  // --------------------------------------------------------------- screenshot

  const SHOT_ID = "a11yblick-shot";
  // Fields a visitor types into or chooses from: what they hold is not kept.
  const FIELDS =
    'input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="checkbox"]):not([type="radio"]):not([type="image"]):not([type="hidden"]):not([type="range"]):not([type="color"]):not([type="file"]), textarea, select, [role="textbox"], [role="searchbox"], [role="combobox"], [role="spinbutton"]';
  // Another document inside this one: what it shows cannot be looked through here, so none of it is kept.
  const EMBEDS = "iframe, frame, object, embed";

  /** What a page offers its reader: its heading, its links, its controls. */
  const OFFERS = "h1, main, a[href], button, input, select, textarea, summary";

  /**
   * A box the page has opened in front of itself (design §5.15), while the
   * rest is switched off: nobody can reach what is behind it, and the
   * engines pass over some or all of it. `behind` is how many elements are, `buttons` the names of
   * the box's own. A box that switches nothing off is no obstacle, and a
   * part that is switched off with no box in front (the next slide of a
   * carousel) is not behind one: both count for nothing.
   */
  function popUp() {
    const drawn = (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && el.checkVisibility({ visibilityProperty: true });
    };
    const modal = (el) => el.localName === "dialog" && el.matches(":modal");
    const boxes = new Set();
    let topmost = false;
    walk(document, (el) => {
      if (el.ownerDocument !== document) return;
      if (modal(el) || (el.getAttribute("aria-modal") === "true" && drawn(el))) {
        boxes.add(el);
        topmost = topmost || modal(el);
      }
    });
    if (!boxes.size) return { behind: 0, buttons: [] };
    /** @type {WeakMap<Element, {box: boolean, off: Element | null}>} */
    const known = new WeakMap();
    /** @type {Map<Element, {n: number, offers: boolean}>} */
    const parts = new Map();
    const buttons = [];
    walk(document, (el) => {
      if (el.ownerDocument !== document) return;
      const up = known.get(parentOf(el)) || { box: false, off: null };
      const box = up.box || boxes.has(el);
      const off = up.off || (el.inert || el.getAttribute("aria-hidden") === "true" ? el : null);
      known.set(el, { box, off });
      if (box) {
        if (buttons.length < 10 && el.matches('button, [role="button"]') && drawn(el)) {
          const name = (el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim();
          if (name) buttons.push(name.slice(0, 200));
        }
        return;
      }
      // A dialog opened as modal switches everything else off by itself.
      const part = off || (topmost ? document.documentElement : null);
      if (!part || el === document.documentElement || el === document.body || !drawn(el)) return;
      const at = parts.get(part) || { n: 0, offers: false };
      at.n++;
      at.offers = at.offers || el.matches(OFFERS);
      parts.set(part, at);
    });
    // An icon hidden from screen readers is not something switched off.
    let behind = 0;
    for (const { n, offers } of parts.values()) if (offers) behind += n;
    return { behind, buttons };
  }

  /**
   * The parts of the window that a box in front fills with solid colour, so
   * that nothing behind shows through (design §5.6). Only what is certain:
   * drawn in full, unfaded and unshaped, and what a pointer lands on all
   * over it, with the parts behind it switched on for that moment.
   */
  function solidBoxes() {
    const out = [];
    const modals = [];
    walk(document, (el) => {
      if (el.ownerDocument === document && ((el.localName === "dialog" && el.matches(":modal")) || el.getAttribute("aria-modal") === "true")) modals.push(el);
    });
    // Many boxes at once are no welcome message, and each is asked about at 81 points for each place: then all is covered.
    if (!modals.length || modals.length > 5) return out;
    const solid = (c) => /^rgb\(\d+, \d+, \d+\)$/.test(c);
    const gradient = (image) => /^(linear|radial|conic)-gradient\(/.test(image) && !/url\(|var\(|transparent|rgba\(|color\(|color-mix|lab\(|lch\(|hsl|hwb/.test(image) && (image.match(/-gradient\(/g) || []).length === 1;
    // The box itself, or a card inside it: a box is often a clear frame around one.
    for (const [el, of] of modals.flatMap((m) => [m, ...[...m.querySelectorAll("*")].slice(0, 60)].map((e) => [e, m]))) {
      if (out.some((b) => b.of === of)) continue;
      const c = getComputedStyle(el);
      const plain = c.backgroundClip === "border-box" && (solid(c.backgroundColor) || (gradient(c.backgroundImage) && c.backgroundRepeat === "repeat"));
      if (!plain || c.visibility !== "visible" || c.contentVisibility !== "visible") continue;
      let whole = true;
      for (let at = el; at && whole; at = parentOf(at)) {
        const s = getComputedStyle(at);
        // Only the box itself may be moved into place; what is around it could cut it off.
        whole = s.opacity === "1" && s.filter === "none" && s.clipPath === "none" && s.clip === "auto" && s.maskImage === "none" && s.mixBlendMode === "normal" && (at === el || at === document.body || at === document.documentElement || (s.overflowX === "visible" && s.overflowY === "visible" && s.transform === "none"));
      }
      // Turned, skewed or scaled: its corners are not where its rectangle says.
      const moved = c.transform === "none" || /^matrix\(1, 0, 0, 1, /.test(c.transform);
      if (!whole || !moved || c.rotate !== "none" || c.scale !== "none") continue;
      const r = el.getBoundingClientRect();
      if (Math.abs(r.width - el.offsetWidth) > 1 || Math.abs(r.height - el.offsetHeight) > 1) continue;
      // Inside its rounded corners.
      const corner = Math.max(0, ...["TopLeft", "TopRight", "BottomLeft", "BottomRight"].flatMap((k) => c[`border${k}Radius`].split(" ").map((v) => (v.endsWith("%") ? (parseFloat(v) / 100) * Math.max(r.width, r.height) : parseFloat(v) || 0))));
      const inset = Math.ceil(Math.min(corner, Math.max(r.width, r.height) / 2) * 0.3) + 2;
      const box = { el, of, left: Math.ceil(r.left) + inset, top: Math.ceil(r.top) + inset, right: Math.floor(r.right) - inset, bottom: Math.floor(r.bottom) - inset };
      if (box.left < 0 || box.top < 0 || box.right > window.innerWidth || box.bottom > window.innerHeight || box.right - box.left < 20 || box.bottom - box.top < 20) continue;
      out.push(box);
    }
    return out;
  }

  /** Whether the box is what is seen wherever it and `el`, drawn at `r`, meet. Asked inside `answering`. */
  function isOver(box, el, r) {
    if (box.of.contains(el)) return false;
    for (let at = el; at; at = parentOf(at)) if (at.matches(":modal, :popover-open, :fullscreen")) return false;
    // A pixel in from its edges: they are rounded, and just outside them is something else.
    const left = Math.max(box.left, r.left + 1);
    const right = Math.min(box.right, r.right - 1);
    const top = Math.max(box.top, r.top + 1);
    const bottom = Math.min(box.bottom, r.bottom - 1);
    if (right <= left || bottom <= top) return false;
    // In the browser's top layer: above everything that is not. What it does not paint, the points below find out.
    const topmost = box.of.matches(":modal");
    // One that a pointer still passes over could be drawn above, and nothing would say so.
    if (!topmost && [el, ...el.querySelectorAll("*")].some((e) => getComputedStyle(e).pointerEvents === "none")) return false;
    let under = false;
    for (let i = 0; i <= 8; i++) {
      for (let j = 0; j <= 8; j++) {
        const x = left + ((right - left - 1) * i) / 8;
        const y = top + ((bottom - top - 1) * j) / 8;
        const seen = document.elementsFromPoint(x, y);
        // The solid part itself, not something in it that was raised above the rest.
        const mine = seen.indexOf(box.el);
        const its = seen.findIndex((e) => e === el || el.contains(e));
        if (mine < 0 || (!topmost && its >= 0 && its < mine)) return false;
        // Not at this point: a line that wraps is not everywhere in its rectangle.
        if (its >= 0) under = true;
      }
    }
    return topmost || under;
  }

  /**
   * Ask with every part of the page answering to a pointer: a part that is
   * switched off, or that lets a pointer through, is otherwise passed over
   * when the browser is asked what lies at a point. All in one step, and put
   * back before the page's scripts run again.
   */
  function answering(ask) {
    const off = [];
    walk(document, (el) => {
      if (el.ownerDocument === document && el.inert) off.push(el);
    });
    const sheets = [...document.adoptedStyleSheets];
    const sheet = new CSSStyleSheet();
    sheet.replaceSync("*, *::before, *::after { pointer-events: auto !important }");
    try {
      document.adoptedStyleSheets = [...sheets, sheet];
      for (const el of off) el.inert = false;
      return ask();
    } finally {
      for (const el of off) el.inert = true;
      document.adoptedStyleSheets = sheets;
    }
  }

  /** What has to be covered, without the part of a field that a box in front already hides. */
  function uncovered(hide) {
    const boxes = solidBoxes();
    if (!boxes.length) return hide;
    const sx = Math.round(window.scrollX);
    const sy = Math.round(window.scrollY);
    return answering(() => hide.flatMap((r) => {
      if (!r.el) return [r];
      const at = { left: r.x - sx, top: r.y - sy, right: r.x - sx + r.w, bottom: r.y - sy + r.h };
      const box = boxes.find((b) => isOver(b, r.el, at));
      if (!box) return [r];
      const [left, top, right, bottom] = [box.left + sx, box.top + sy, box.right + sx, box.bottom + sy];
      const [x2, y2] = [r.x + r.w, r.y + r.h];
      const midTop = Math.max(r.y, top);
      const midBottom = Math.min(y2, bottom);
      return [
        { x: r.x, y: r.y, w: r.w, h: top - r.y },
        { x: r.x, y: bottom, w: r.w, h: y2 - bottom },
        { x: r.x, y: midTop, w: left - r.x, h: midBottom - midTop },
        { x: right, y: midTop, w: x2 - right, h: midBottom - midTop },
      ].filter((p) => p.w > 0 && p.h > 0);
    }));
  }

  function isField(el) {
    return el.matches(FIELDS) || el.isContentEditable === true;
  }

  function clearLayer() {
    const old = document.getElementById(SHOT_ID);
    if (old) old.remove();
  }

  /** Take away what prepareShot put on the page, and let what holdStill stopped go on. */
  function clearShot() {
    clearLayer();
    for (const animation of held) {
      try {
        animation.play();
      } catch {
        // what it moved has gone
      }
    }
    held.clear();
  }

  /** @type {Set<Animation>} */
  const held = new Set();

  /** Animations that taking a picture would move: neither at their end, nor tied to scrolling, nor standing still for good. */
  function moving() {
    const out = [];
    walk(document, () => {}, (root) => {
      for (const a of root.getAnimations()) if (a.effect && a.playbackRate !== 0 && a.playState !== "finished" && !(a.timeline instanceof ScrollTimeline)) out.push(a);
    });
    return out;
  }

  /**
   * Bring every animation to where a picture shows it, before anyone asks
   * where things are (seventh audit): what takes the picture stops them all
   * first, and an address that was covered where it stood on its way would
   * be uncovered where it then stands. The same is done here as there: one
   * with an end goes to it, an endless one back to its start. With `pause`,
   * for a page that starts them again, each is stopped where it is.
   * Returns how many were moving.
   */
  function holdStill(pause) {
    const all = moving();
    for (const a of all) {
      try {
        if (pause) {
          if (a.playState !== "paused") a.pause();
          held.add(a);
        } else if (Number.isFinite(a.effect.getComputedTiming().endTime)) a.finish();
        else {
          a.cancel();
          held.add(a);
        }
      } catch {
        // one that cannot be ended is counted the next time too
      }
    }
    return all.length;
  }

  /** Whether anything could be moving now that holdStill has been asked. */
  const isStill = (paused) => moving().every((a) => paused && a.playState === "paused");

  /**
   * Where the page shows what a picture of it may not keep: form fields,
   * frames, email addresses and phone numbers, in page coordinates. `each`
   * is called for every element of the page's own document on the way.
   * @param {((el: Element, box: (r: DOMRect) => {x: number, y: number, w: number, h: number}) => void) | null} each
   */
  function privateBoxes(each) {
    /** @type {{x: number, y: number, w: number, h: number, inside?: {x: number, y: number, w: number, h: number}}[]} */
    const hide = [];
    const box = (r) => ({ x: Math.round(r.left + window.scrollX), y: Math.round(r.top + window.scrollY), w: Math.round(r.width), h: Math.round(r.height) });
    // An address or a number may be split over several elements
    // (<b>dana</b>@example.org), so a root's text is read as one run and
    // each match is traced back to the text nodes it lies in.
    const texts = (root) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      // The text is read two ways, and whatever either finds is blocked
      // out. Strict: a break at
      // every box that is not plain inline text, so that what ends one
      // table cell is not read with what begins the next. Loose: the same,
      // except that boxes laid side by side inside one container (flex and
      // grid items, inline blocks) do not break the run, because a number
      // is often written across them.
      /** @type {{node: Text, at: number[]}[]} */
      const nodes = [];
      const runs = ["", "", ""];
      const SEP = "\u0001"; // in no address or number, and not part of a word
      const sideBySide = (el, display) => {
        if (display.startsWith("inline")) return true;
        // Floated boxes line up beside each other as flex items do.
        if (getComputedStyle(el).float !== "none") return true;
        const parent = el.parentElement;
        if (!parent) return false;
        const outer = getComputedStyle(parent).display;
        return outer.includes("flex") || outer.includes("grid");
      };
      const finder = (loose) => {
        /** @type {WeakMap<Node, Node>} */
        const cache = new WeakMap();
        return (node) => {
          const trail = [];
          let at = node.parentNode;
          let found = root;
          while (at && at !== root) {
            const known = cache.get(at);
            if (known) {
              found = known;
              break;
            }
            trail.push(at);
            if (at.nodeType === 1) {
              const display = getComputedStyle(/** @type {Element} */ (at)).display;
              const breaks = display !== "inline" && display !== "contents" && !(loose && sideBySide(/** @type {Element} */ (at), display));
              if (breaks) {
                found = at;
                break;
              }
            }
            at = at.parentNode;
          }
          for (const el of trail) cache.set(el, found);
          return found;
        };
      };
      const blockOf = [null, finder(false), finder(true)];
      const last = [null, null, null];
      /** @type {WeakMap<Element, boolean>} */
      const shown = new WeakMap();
      const rendered = (node) => {
        // Text that is not drawn is not part of what the picture shows, and
        // must not come between the drawn pieces of an address or a number.
        const parent = node.parentElement;
        if (parent) {
          let visible = shown.get(parent);
          if (visible === undefined) {
            visible = getComputedStyle(parent).visibility === "visible";
            shown.set(parent, visible);
          }
          if (!visible) return false;
        }
        const range = document.createRange();
        range.selectNodeContents(node);
        return range.getClientRects().length > 0;
      };
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.nodeType !== 3) {
          // A line break ends a run as a box does, in the two readings that have breaks.
          // Only a break that is drawn: one that is not displayed breaks nothing on the page.
          if (/** @type {Element} */ (node).localName === "br" && /** @type {Element} */ (node).getClientRects().length > 0) for (const i of [1, 2]) if (runs[i] && !runs[i].endsWith(SEP)) runs[i] += SEP;
          continue;
        }
        const text = node.nodeValue || "";
        if (!text || !rendered(node)) continue;
        const at = [];
        for (let i = 0; i < 3; i++) {
          if (blockOf[i]) {
            const here = blockOf[i](node);
            if (last[i] !== null && here !== last[i]) runs[i] += SEP;
            last[i] = here;
          }
          at.push(runs[i].length);
          runs[i] += text;
        }
        nodes.push({ node: /** @type {Text} */ (node), at });
      }
      const joined = runs[0];
      if (joined.length < 7) return;
      // Each text node by itself as well: two table cells with nothing
      // between them read as one run, and a number at the end of one could
      // hide in the digits of the next.
      for (const { node } of nodes) {
        const text = node.nodeValue || "";
        if (text.length < 7) continue;
        for (const pattern of [EMAIL, PHONE]) {
          for (const m of text.matchAll(pattern)) {
            const range = document.createRange();
            range.setStart(node, m.index);
            range.setEnd(node, m.index + m[0].length);
            for (const r of range.getClientRects()) if (r.width > 0 && r.height > 0) hide.push({ ...box(r), el: range.startContainer.parentElement || undefined });
          }
        }
      }
      // The run-together reading is not searched: with nothing between two
      // boxes, an address would swallow the words on either side of it, and
      // whole blocks would be greyed. Text that is not drawn is already left
      // out, which is what that reading was for.
      for (let key = 1; key < 3; key++) {
        const run = runs[key];
        const locate = (offset) => {
          let lo = 0;
          let hi = nodes.length - 1;
          while (lo < hi) {
            const mid = (lo + hi + 1) >> 1;
            if (nodes[mid].at[key] <= offset) lo = mid;
            else hi = mid - 1;
          }
          return { node: nodes[lo].node, offset: offset - nodes[lo].at[key] };
        };
        for (const pattern of [EMAIL, PHONE]) {
          for (const m of run.matchAll(pattern)) {
            const from = locate(m.index);
            const to = locate(m.index + m[0].length - 1);
            const range = document.createRange();
            range.setStart(from.node, from.offset);
            range.setEnd(to.node, to.offset + 1);
            for (const r of range.getClientRects()) if (r.width > 0 && r.height > 0) hide.push({ ...box(r), el: range.startContainer.parentElement || undefined });
          }
        }
      }
      // Phone numbers once more, by a rule that does not depend on what a
      // neighbouring box happens to hold. In the reading where side-by-side
      // boxes run together, a number may begin where a piece of text begins
      // and end where one ends, whatever character lies beyond; and its
      // groups may be spaced any way (markup is often indented). Each
      // possible beginning is tried by itself, so one number's digits are
      // never read into the next.
      const run = runs[2];
      const starts = new Set(nodes.map((n) => n.at[2]));
      const ends = new Set(nodes.map((n) => n.at[2] + (n.node.nodeValue || "").length));
      const find = (offset) => {
        let lo = 0;
        let hi = nodes.length - 1;
        while (lo < hi) {
          const mid = (lo + hi + 1) >> 1;
          if (nodes[mid].at[2] <= offset) lo = mid;
          else hi = mid - 1;
        }
        return { node: nodes[lo].node, offset: offset - nodes[lo].at[2] };
      };
      for (let p = 0; p < run.length; p++) {
        const c = run.charCodeAt(p);
        // A number begins with a digit, "(" or "+".
        if (!((c >= 48 && c <= 57) || c === 40 || c === 43)) continue;
        if (!(p === 0 || starts.has(p) || !/[\w.]/.test(run[p - 1]))) continue;
        for (const pattern of PHONE_AT) {
          pattern.lastIndex = p;
          const m = pattern.exec(run);
          if (!m) continue;
          const end = p + m[0].length;
          if (!(end === run.length || ends.has(end) || !/\w/.test(run[end]))) continue;
          const from = find(p);
          const to = find(end - 1);
          const range = document.createRange();
          range.setStart(from.node, from.offset);
          range.setEnd(to.node, to.offset + 1);
          for (const r of range.getClientRects()) if (r.width > 0 && r.height > 0) hide.push({ ...box(r), el: range.startContainer.parentElement || undefined });
          p = end - 1;
          break;
        }
      }
    };
    walk(
      document,
      (el) => {
        // Only what is in the page's own document can be placed in its picture.
        if (el.ownerDocument !== document) return;
        if (each) each(el, box);
        // What a style sheet writes before or after an element is in no text node.
        for (const pseudo of ["::before", "::after"]) {
          const content = getComputedStyle(el, pseudo).content;
          if (content.length > 8 && content.length < 10000 && (content.search(EMAIL) >= 0 || content.search(PHONE) >= 0)) {
            const r = el.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) hide.push(box(r));
          }
        }
        const field = isField(el);
        if (field || el.matches(EMBEDS)) {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) {
            // What a field holds is drawn inside its border; the border itself says nothing.
            // Only for a field drawn at the size it was laid out: one that is
            // scaled, zoomed or turned is covered whole.
            const asLaidOut = Math.abs(r.width - el.offsetWidth) <= 1 && Math.abs(r.height - el.offsetHeight) <= 1;
            const inside = field && asLaidOut && el.clientWidth > 0 && el.clientHeight > 0 ? { x: Math.floor(r.left + window.scrollX + el.clientLeft), y: Math.floor(r.top + window.scrollY + el.clientTop), w: Math.ceil(el.clientWidth) + 1, h: Math.ceil(el.clientHeight) + 1 } : null;
            hide.push({ ...box(r), el, ...(inside ? { inside } : {}) });
          }
        }
      },
      (root) => {
        if (root === document || (root.nodeType === 11 && root.ownerDocument === document)) texts(root);
      },
    );
    return hide;
  }

  /**
   * The same, for a picture of one place on the screen (design §5.10), in
   * the window's coordinates. Of a field only what is inside its border: the
   * border is where keyboard focus shows.
   */
  function privateOnScreen() {
    return privateBoxes(null)
      .map((r) => r.inside || r)
      .map((r) => ({ x: r.x - Math.round(window.scrollX), y: r.y - Math.round(window.scrollY), w: r.w, h: r.h }))
      .filter((r) => r.x < window.innerWidth && r.y < window.innerHeight && r.x + r.w > 0 && r.y + r.h > 0);
  }

  /**
   * Get the page ready for its picture (design §5.6), after the engines are
   * done with it: outline the elements named, in order, with their number;
   * block out form fields, frames, email addresses and phone numbers, so
   * the picture holds no more personal data than the stored snippets do.
   * The blocks go in the browser's top layer, above an open dialog or
   * anything else the page has put there. Returns where each outline is, in
   * page coordinates; `ok` is false when a block could not be shown to be
   * on top, and then no picture may be taken.
   * @param {string[]} wanted canonical paths, most important first
   * @param {number} maxMarks
   * @param {{x: number, y: number, w: number, h: number}[]} closed parts the page's scripts cannot look into, covered whole
   */
  function prepareShot(wanted, maxMarks, closed, maxCovered) {
    clearLayer();
    shotStands = () => false;
    window.scrollTo(0, 0);
    const order = new Map(wanted.map((path, i) => [path, i]));
    /** @type {{path: string, x: number, y: number, w: number, h: number}[]} */
    const found = [];
    const all = privateBoxes((el, box) => {
      const path = paths.get(el);
      if (path && order.has(path)) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) found.push({ path, ...box(r) });
      }
    });
    // Counted before each is held against every box in front, which takes long for many.
    if (all.length + closed.length > maxCovered) return { ok: false, marks: [], hidden: all.length + closed.length, width: 1, height: 1 };
    const hide = [...uncovered(all), ...closed];
    if (hide.length > maxCovered) return { ok: false, marks: [], hidden: hide.length, width: 1, height: 1 };
    found.sort((a, b) => order.get(a.path) - order.get(b.path));
    const marks = found.slice(0, maxMarks).map((m, i) => ({ n: i + 1, ...m }));

    // The page's own style sheets must not be able to restyle any of this
    // (make a block clear, move it, hide it), so every property is set as
    // important, and the ones a sheet might reach for are set to nothing.
    const GREY = "rgb(118, 118, 118)";
    const PLAIN = { all: "initial", display: "block", visibility: "visible", opacity: "1", filter: "none", "clip-path": "none", mask: "none", transform: "none", translate: "none", scale: "none", rotate: "none", "mix-blend-mode": "normal", "content-visibility": "visible", margin: "0", padding: "0", border: "0", "pointer-events": "none" };
    const dress = (el, props) => {
      for (const [name, value] of Object.entries({ ...PLAIN, ...props })) el.style.setProperty(name, value, "important");
    };
    const layer = document.createElement("div");
    layer.id = SHOT_ID;
    layer.setAttribute("aria-hidden", "true");
    layer.setAttribute("popover", "manual");
    dress(layer, { position: "absolute", inset: "auto", left: "0", top: "0", width: "0", height: "0", overflow: "visible", background: "transparent", "z-index": "2147483647" });
    const place = (r, props) => {
      const d = document.createElement("div");
      dress(d, { position: "absolute", "box-sizing": "border-box", left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px`, ...props });
      layer.appendChild(d);
      return d;
    };
    const blocks = hide.map((r) => {
      const at = { x: r.x - 2, y: r.y - 2, w: r.w + 4, h: r.h + 4 };
      return { at, el: place(at, { background: GREY }) };
    });
    for (const m of marks) {
      place({ x: m.x - 3, y: m.y - 3, w: m.w + 6, h: m.h + 6 }, { border: "3px solid #d6006e", outline: "1px solid #fff" });
      const tag = place({ x: Math.max(0, m.x - 3), y: Math.max(0, m.y - 21), w: 0, h: 18 }, { width: "auto", padding: "0 5px", background: "#d6006e", color: "#fff", font: "700 12px/18px Arial,Helvetica,sans-serif", "white-space": "nowrap", outline: "1px solid #fff" });
      tag.textContent = String(m.n);
    }
    // Proof that the blocks are what is seen: at the middle of every block
    // now on screen, the block is what a pointer would land on. A dialog
    // the page opened as modal makes everything outside itself unreachable,
    // our layer included, though it would still be painted on top; so the
    // layer is then tried inside each such dialog, where it can be reached,
    // and it is drawn in the top layer just the same.
    const proven = () => {
      if (!layer.matches(":popover-open")) return false;
      const seen = (el) => {
        const c = getComputedStyle(el);
        return c.display !== "none" && c.visibility === "visible" && c.opacity === "1" && c.filter === "none" && c.transform === "none" && c.clipPath === "none";
      };
      if (!seen(layer)) return false;
      layer.style.setProperty("pointer-events", "auto", "important");
      let good = true;
      for (const { at, el } of blocks) {
        // Every block, on screen or not: where it should be, the size it should be, and solid.
        const r = el.getBoundingClientRect();
        const off = Math.abs(r.left + window.scrollX - at.x) + Math.abs(r.top + window.scrollY - at.y) + Math.abs(r.width - at.w) + Math.abs(r.height - at.h);
        if (off > 2 || !seen(el) || getComputedStyle(el).backgroundColor !== GREY) {
          good = false;
          break;
        }
        // And for those on screen: the block is what a pointer would land on.
        el.style.setProperty("pointer-events", "auto", "important");
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        const inView = x >= 0 && y >= 0 && x < window.innerWidth && y < window.innerHeight;
        const top = inView ? document.elementFromPoint(x, y) : null;
        el.style.setProperty("pointer-events", "none", "important");
        if (inView && (!top || !layer.contains(top))) {
          good = false;
          break;
        }
      }
      layer.style.setProperty("pointer-events", "none", "important");
      return good;
    };
    let ok = false;
    for (const host of [document.documentElement, ...document.querySelectorAll(":modal")]) {
      host.appendChild(layer);
      // Shown last, so it is the newest thing in the top layer.
      layer.showPopover();
      ok = proven();
      if (ok) break;
      layer.hidePopover();
      layer.remove();
    }
    // Asked after the picture was taken: the blocks are still on top, and
    // nothing that has to be covered has moved out from under them.
    shotStands = (closedNow) => {
      if (!ok || !layer.isConnected || !proven()) return false;
      const under = (r) => blocks.some(({ at }) => r.x >= at.x && r.y >= at.y && r.x + r.w <= at.x + at.w && r.y + r.h <= at.y + at.h);
      const spots = new Set(hide.map((r) => `${r.x} ${r.y} ${r.w} ${r.h}`));
      return [...uncovered(privateBoxes(null)), ...closedNow].every((r) => spots.has(`${r.x} ${r.y} ${r.w} ${r.h}`) || under(r));
    };
    const root = document.documentElement;
    return { ok, marks, hidden: all.length + closed.length, width: Math.max(root.scrollWidth, root.clientWidth), height: Math.max(root.scrollHeight, root.clientHeight, document.body ? document.body.scrollHeight : 0) };
  }

  /** @type {(closedNow: {x: number, y: number, w: number, h: number}[]) => boolean} */
  let shotStands = () => false;

  /** Where elements a person has to look at are in the picture: nothing is drawn for them. */
  function placesOf(wanted) {
    const left = new Set(wanted);
    const out = [];
    walk(document, (el) => {
      if (left.size === 0 || el.ownerDocument !== document) return;
      const path = paths.get(el);
      if (!path || !left.delete(path)) return;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return;
      out.push({ path, x: Math.round(r.left + window.scrollX), y: Math.round(r.top + window.scrollY), w: Math.round(r.width), h: Math.round(r.height) });
    });
    return out;
  }

  /** Snapshot the paths and start counting in one step: no gap between. */
  function begin() {
    const count = snapshot();
    startCounting();
    return count;
  }

  return {
    quiet,
    stabilize,
    settle,
    begin,
    snapshot,
    startCounting,
    stopCounting,
    mutations,
    resolve,
    describe,
    pageInfo,
    largeImages,
    bringImage,
    tooWide,
    colours,
    prepareShot,
    shotStands: (closedNow) => shotStands(closedNow),
    popUp,
    imagesDrawn,
    placesOf,
    clearShot,
    holdStill,
    isStill,
    privateOnScreen,
    capture: (el) => capture(el, 0),
    landmarkOf,
    mask,
  };
})()
