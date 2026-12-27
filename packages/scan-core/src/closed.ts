import { createHash } from "node:crypto";
import type { Hash } from "node:crypto";
import type { CDPSession, Page } from "playwright";
import config from "../../../a11yblick.config.ts";
import type { Box } from "./focus.ts";

// Closed shadow roots (design §5.6): parts of a page that its own scripts,
// and so the page agent, cannot look into. Whether they show an address or a
// number cannot be known, so in a picture the whole of each is covered. The
// browser itself says where they are. No engine can look into them either, so
// a person is asked about each (§5.16).

interface DomNode {
  backendNodeId: number;
  nodeType: number;
  localName?: string;
  nodeValue?: string;
  /** name, value, name, value */
  attributes?: string[];
  shadowRootType?: string;
  children?: DomNode[];
  shadowRoots?: DomNode[];
}

const ELEMENTS_MAX = 2000;
/** One document or shadow root to be described. `own`: written by the page, and not by the browser for a control of its own. */
interface Tree {
  id: number | null;
  part: Part | null;
  own: boolean;
}

/** What shows nothing by itself, or shows what is in the page and so was tested there (a slot). */
const SHOWS_NOTHING = new Set(["style", "script", "link", "meta", "template", "slot"]);

/** One closed root that is in no other: the element that has it, everything drawn in it, and whether it holds anything of its own. */
interface Part {
  host: number;
  ids: number[];
  holds: boolean;
  /** of what is in it */
  mark: Hash;
}

/** Often another on each visit, and not what a person judges. */
const PASSING = new Set(["id", "nonce"]);
/** Names an id, which passes too. What counts is the element it points at: a label that points at another, or at none, is another label. */
const POINTS = new Set(["for", "aria-labelledby", "aria-describedby", "aria-controls", "aria-owns", "aria-activedescendant"]);
/** The browser sends no more of a text than this. */
const TEXT_SENT = 10_000;
const attribute = (node: DomNode, name: string): string | undefined => {
  const list = node.attributes ?? [];
  for (let i = 0; i + 1 < list.length; i += 2) if (list[i] === name) return list[i + 1];
};
/** Where each id is in its tree, counted from the end. Of two elements with one id the first is meant: it is written last here. */
function idsIn(top: DomNode): Map<string, number> {
  const at = new Map<string, number>();
  const stack = [top];
  for (let n = 0; stack.length; n++) {
    const node = stack.pop()!;
    const id = attribute(node, "id");
    if (id) at.set(id, n);
    for (const child of node.children ?? []) stack.push(child);
  }
  return at;
}
/** One node, for the mark: each piece with its length, so that no two lists of pieces read the same. */
function marked(mark: Hash, node: DomNode, at: Map<string, number>): void {
  const pieces = [String(node.nodeType), node.localName ?? "", (node.nodeValue ?? "").replace(/\s+/g, " ").trim()];
  const list = node.attributes ?? [];
  for (let i = 0; i + 1 < list.length; i += 2) {
    if (PASSING.has(list[i]!)) continue;
    pieces.push(list[i]!, POINTS.has(list[i]!) ? list[i + 1]!.split(/\s+/).filter(Boolean).map((id) => at.get(id) ?? "none").join(" ") : list[i + 1]!);
  }
  pieces.push(String(node.children?.length ?? 0));
  for (const piece of pieces) mark.update(`${piece.length}:${piece},`);
}

/**
 * How long the browser's description of everything under a node would be, at
 * least. An answer too long for Node to turn into text ends the whole
 * scanner, past any catch, so it is counted first (sixth audit): every node
 * of any kind, its names, its attributes and its text, of which the browser
 * sends the first 10,000 characters; and a document's two addresses and the
 * style sheets it has adopted. Those of a closed shadow root cannot be seen
 * from here: a page that stops the scanner all the same is read again last
 * and alone, and then given up (`frontierClaim`). Run in a world of our own, where the
 * page's scripts have changed nothing.
 */
const LENGTH = `function (limit, deep) {
  // Asked of the browser's own prototypes: a form answers with its fields' names for its own properties.
  const sheets = (root) => 30 * Object.getOwnPropertyDescriptor(Object.getPrototypeOf(root) === ShadowRoot.prototype ? ShadowRoot.prototype : Document.prototype, "adoptedStyleSheets").get.call(root).length;
  const get = (of, key) => Object.getOwnPropertyDescriptor(of.prototype, key).get;
  const typeOf = get(Node, "nodeType"), nameOf = get(Node, "nodeName"), valueOf = get(Node, "nodeValue"), attributesOf = get(Element, "attributes"), shadowOf = get(Element, "shadowRoot"), baseOf = get(Node, "baseURI"), addressOf = get(Document, "URL");
  let n = 0;
  const walk = Document.prototype.createTreeWalker.call(document, this, NodeFilter.SHOW_ALL);
  if (typeOf.call(this) === 9) n += addressOf.call(this).length + baseOf.call(this).length + sheets(this);
  else if (typeOf.call(this) === 11) n += sheets(this);
  if (!deep) return n;
  for (let node = this; node && n <= limit; node = walk.nextNode()) {
    const type = typeOf.call(node);
    n += 200 + 2 * nameOf.call(node).length;
    if (type === 1) {
      const shadow = shadowOf.call(node);
      if (shadow) n += sheets(shadow);
      const list = attributesOf.call(node);
      for (let i = 0; i < list.length; i++) n += list.item(i).name.length + list.item(i).value.length;
    } else if (type === 10) n += node.publicId.length + node.systemId.length;
    else n += Math.min((valueOf.call(node) || "").length, 10000);
  }
  return n;
}`;

const TEXT_PART = 1_000_000;
const SLICE = `function (from, to) {
  return Object.getOwnPropertyDescriptor(Node.prototype, "nodeValue").get.call(this).slice(from, to);
}`;

export interface ClosedParts {
  /** where they are, in the page's coordinates */
  boxes(): Promise<Box[]>;
  /** the elements that have one with something in it that is drawn, as the browser numbers them, each with a mark of what is in it */
  hosts(): Promise<{ id: number; mark: string }[]>;
  close(): Promise<void>;
}

/** Throws when there are too many elements in such roots to cover: then there is no picture. */
export async function closedParts(page: Page): Promise<ClosedParts> {
  const session: CDPSession = await page.context().newCDPSession(page);
  const ids: number[] = [];
  const parts: Part[] = [];
  /** `part`: the closed root this tree is in, if any */
  const visit = (top: DomNode, part: Part | null, own: boolean, trees: Tree[], long: { id: number; mark: Hash }[]) => {
    const closed = part !== null;
    const at = part && own ? idsIn(top) : new Map<string, number>();
    const stack: DomNode[] = [top];
    while (stack.length) {
      const node = stack.pop()!;
      // What the browser itself puts in a field is left out: it is what was typed there.
      if (part && own) {
        marked(part.mark, node, at);
        const texts = node.localName === "style" ? (node.children ?? []) : node.nodeType === 3 ? [node] : [];
        for (const text of texts) {
          if (text !== node) marked(part.mark, text, at); // how it looks is judged too; it is no text that is shown
          if ((text.nodeValue?.length ?? 0) >= TEXT_SENT) long.push({ id: text.backendNodeId, mark: part.mark });
        }
      }
      if (part && node.nodeType === 1) {
        ids.push(node.backendNodeId);
        part.ids.push(node.backendNodeId);
        if (!SHOWS_NOTHING.has(node.localName ?? "")) part.holds = true;
      } else if (part && node.nodeType === 3 && node.nodeValue?.trim()) part.holds = true;
      // The text of a style sheet or a script is not shown to anyone.
      if (part && (node.localName === "style" || node.localName === "script")) continue;
      for (const child of node.children ?? []) stack.push(child);
      for (const root of node.shadowRoots ?? []) {
        // The browser's own controls are fields, and those are covered already.
        if (root.shadowRootType === "user-agent" && !closed) continue;
        const inside = closed || root.shadowRootType === "closed";
        let within = part;
        if (inside && !within) {
          ids.push(node.backendNodeId);
          parts.push((within = { host: node.backendNodeId, ids: [node.backendNodeId], holds: false, mark: createHash("sha256") }));
        }
        trees.push({ id: root.backendNodeId, part: within, own: own && root.shadowRootType !== "user-agent" });
      }
    }
  };
  try {
    let left = config.scanning.picture.maxMarkupChars;
    const tooLarge = () => new Error("the page is too large for a picture");
    // The page's scripts stand still from here to the last description, so that nothing can grow in between.
    await session.send("Emulation.setScriptExecutionDisabled", { value: true });
    const count = async (objectId: string, deep: boolean) => {
      const { result } = await session.send("Runtime.callFunctionOn", { objectId, functionDeclaration: LENGTH, arguments: [{ value: left }, { value: deep }], returnByValue: true });
      if (!(typeof result.value === "number" && result.value <= left)) throw tooLarge();
      left -= result.value;
    };
    // Every frame is told of in a message of its own. The list of them all (`Page.getFrameTree`) carries their
    // names and addresses, which a page can make as long as it likes.
    const frames = new Set<string>();
    session.on("Runtime.executionContextCreated", ({ context }) => {
      const id = (context.auxData as { frameId?: unknown } | undefined)?.frameId;
      if (typeof id === "string") frames.add(id);
    });
    await session.send("Runtime.enable");
    await session.send("Runtime.disable");
    if (frames.size > config.scanning.picture.maxFrames) throw tooLarge();
    // A page's own frame goes by the page's id.
    const { targetInfo } = await session.send("Target.getTargetInfo");
    frames.add(targetInfo.targetId);
    let world = 0;
    let top = "";
    for (const frameId of frames) {
      const { executionContextId } = await session.send("Page.createIsolatedWorld", { frameId });
      const { result } = await session.send("Runtime.evaluate", { contextId: executionContextId, expression: "document" });
      if (frameId === targetInfo.targetId) [world, top] = [executionContextId, result.objectId!];
      // A frame's own two addresses and sheets come with the element that holds it; what is in it does not.
      else await count(result.objectId!, false);
    }
    // One tree at a time: the document, then each shadow root in it. A frame is covered whole, so none is looked into.
    const trees: Tree[] = [{ id: null, part: null, own: true }];
    while (trees.length) {
      const { id, part, own } = trees.pop()!;
      const objectId = id === null ? top : (await session.send("DOM.resolveNode", { backendNodeId: id, executionContextId: world })).object.objectId!;
      await count(objectId, true);
      const { node } = (await session.send("DOM.describeNode", { objectId, depth: -1 })) as { node: DomNode };
      const long: { id: number; mark: Hash }[] = [];
      visit(node, part, own, trees, long);
      // The rest of a text the browser cut short, a part at a time.
      for (const { id: text, mark } of long) {
        const { objectId: whole } = (await session.send("DOM.resolveNode", { backendNodeId: text, executionContextId: world })).object;
        for (let from = TEXT_SENT; ; from += TEXT_PART) {
          const { result } = await session.send("Runtime.callFunctionOn", { objectId: whole!, functionDeclaration: SLICE, arguments: [{ value: from }, { value: from + TEXT_PART }], returnByValue: true });
          if (typeof result.value !== "string") throw tooLarge();
          mark.update(result.value);
          left -= result.value.length;
          if (left < 0) throw tooLarge();
          if (result.value.length < TEXT_PART) break;
        }
      }
      if (ids.length > ELEMENTS_MAX || trees.length > ELEMENTS_MAX) throw new Error("too much of the page is closed to be covered");
    }
    await session.send("Emulation.setScriptExecutionDisabled", { value: false });
  } catch (error) {
    await session.send("Emulation.setScriptExecutionDisabled", { value: false }).catch(() => {});
    await session.detach().catch(() => {});
    throw error;
  }
  return {
    async boxes() {
      if (!ids.length) return [];
      const { cssVisualViewport: view } = await session.send("Page.getLayoutMetrics");
      const found = await Promise.all(
        ids.map(async (backendNodeId): Promise<Box | null> => {
          // Refused for an element that is not drawn.
          const answer = await session.send("DOM.getBoxModel", { backendNodeId }).catch(() => null);
          if (!answer) return null;
          const xs = answer.model.border.filter((_, i) => i % 2 === 0);
          const ys = answer.model.border.filter((_, i) => i % 2 === 1);
          const x = Math.floor(Math.min(...xs));
          const y = Math.floor(Math.min(...ys));
          return { x: x + Math.round(view.pageX), y: y + Math.round(view.pageY), w: Math.ceil(Math.max(...xs)) - x, h: Math.ceil(Math.max(...ys)) - y };
        }),
      );
      return found.filter((b): b is Box => b !== null && b.w > 0 && b.h > 0);
    },
    async hosts() {
      const drawn = async (backendNodeId: number) => {
        const answer = await session.send("DOM.getBoxModel", { backendNodeId }).catch(() => null);
        return answer !== null && answer.model.width > 0 && answer.model.height > 0;
      };
      const out: { id: number; mark: string }[] = [];
      for (const part of parts) {
        if (!part.holds) continue;
        for (const id of part.ids) {
          if (!(await drawn(id))) continue;
          out.push({ id: part.host, mark: part.mark.copy().digest("hex").slice(0, 32) });
          break;
        }
      }
      return out;
    },
    close: () => session.detach().catch(() => {}),
  };
}
