import type { CDPSession, Page } from "playwright";
import config from "../../../a11yblick.config.ts";
import type { Box } from "./focus.ts";

// Closed shadow roots (design §5.6): parts of a page that its own scripts,
// and so the page agent, cannot look into. Whether they show an address or a
// number cannot be known, so in a picture the whole of each is covered. The
// browser itself says where they are.

interface DomNode {
  backendNodeId: number;
  nodeType: number;
  shadowRootType?: string;
  children?: DomNode[];
  shadowRoots?: DomNode[];
}

const ELEMENTS_MAX = 2000;

/**
 * How long the browser's description of everything under a node would be, at
 * least. An answer too long for Node to turn into text ends the whole
 * scanner, past any catch, so it is counted first (sixth audit): every node
 * of any kind, its names, its attributes and its text, of which the browser
 * sends the first 10,000 characters. Run in a world of our own, where the
 * page's scripts have changed nothing.
 */
const LENGTH = `function (limit) {
  // Asked of the browser's own prototypes: a form answers with its fields' names for its own properties.
  const get = (of, key) => Object.getOwnPropertyDescriptor(of.prototype, key).get;
  const typeOf = get(Node, "nodeType"), nameOf = get(Node, "nodeName"), valueOf = get(Node, "nodeValue"), attributesOf = get(Element, "attributes");
  let n = 0;
  const walk = Document.prototype.createTreeWalker.call(document, this, NodeFilter.SHOW_ALL);
  for (let node = this; node && n <= limit; node = walk.nextNode()) {
    const type = typeOf.call(node);
    n += 200 + 2 * nameOf.call(node).length;
    if (type === 1) {
      const list = attributesOf.call(node);
      for (let i = 0; i < list.length; i++) n += list.item(i).name.length + list.item(i).value.length;
    } else if (type === 10) n += node.publicId.length + node.systemId.length;
    else n += Math.min((valueOf.call(node) || "").length, 10000);
  }
  return n;
}`;

export interface ClosedParts {
  /** where they are, in the page's coordinates */
  boxes(): Promise<Box[]>;
  close(): Promise<void>;
}

/** Throws when there are too many elements in such roots to cover: then there is no picture. */
export async function closedParts(page: Page): Promise<ClosedParts> {
  const session: CDPSession = await page.context().newCDPSession(page);
  const ids: number[] = [];
  const visit = (top: DomNode, closed: boolean, trees: { id: number; closed: boolean }[]) => {
    const stack: DomNode[] = [top];
    while (stack.length) {
      const node = stack.pop()!;
      if (closed && node.nodeType === 1) ids.push(node.backendNodeId);
      for (const child of node.children ?? []) stack.push(child);
      for (const root of node.shadowRoots ?? []) {
        // The browser's own controls are fields, and those are covered already.
        if (root.shadowRootType === "user-agent" && !closed) continue;
        const inside = closed || root.shadowRootType === "closed";
        if (inside && !closed) ids.push(node.backendNodeId);
        trees.push({ id: root.backendNodeId, closed: inside });
      }
    }
  };
  try {
    const { frameTree } = await session.send("Page.getFrameTree");
    const { executionContextId } = await session.send("Page.createIsolatedWorld", { frameId: frameTree.frame.id });
    const { root } = (await session.send("DOM.getDocument", { depth: 0 })) as { root: DomNode };
    // One tree at a time: the document, then each shadow root in it. A frame is covered whole, so none is looked into.
    const trees: { id: number; closed: boolean }[] = [{ id: root.backendNodeId, closed: false }];
    let left = config.scanning.picture.maxMarkupChars;
    // The page's scripts stand still between the count and the description, so that nothing can grow in between.
    await session.send("Emulation.setScriptExecutionDisabled", { value: true });
    while (trees.length) {
      const { id, closed } = trees.pop()!;
      const { object } = await session.send("DOM.resolveNode", { backendNodeId: id, executionContextId });
      const { result } = await session.send("Runtime.callFunctionOn", { objectId: object.objectId!, functionDeclaration: LENGTH, arguments: [{ value: left }], returnByValue: true });
      if (!(typeof result.value === "number" && result.value <= left)) throw new Error("the page is too large for a picture");
      left -= result.value;
      const { node } = (await session.send("DOM.describeNode", { backendNodeId: id, depth: -1 })) as { node: DomNode };
      visit(node, closed, trees);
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
    close: () => session.detach().catch(() => {}),
  };
}
