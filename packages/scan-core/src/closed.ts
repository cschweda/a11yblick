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
 * How much text the attributes under a node hold; the browser sends all of it
 * with a description. An answer too long for Node to turn into text ends the
 * whole scanner, past any catch, so it is counted first (sixth audit). Run in
 * a world of our own, where the page's scripts have changed nothing.
 */
const ATTRIBUTES = `function (limit) {
  let n = 0;
  for (const el of this.querySelectorAll("*")) {
    n += 200;
    for (const name of el.getAttributeNames()) n += name.length + el.getAttribute(name).length;
    if (n > limit) return n;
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
    while (trees.length) {
      const { id, closed } = trees.pop()!;
      const { object } = await session.send("DOM.resolveNode", { backendNodeId: id, executionContextId });
      const { result } = await session.send("Runtime.callFunctionOn", { objectId: object.objectId!, functionDeclaration: ATTRIBUTES, arguments: [{ value: config.scanning.picture.maxMarkupChars }], returnByValue: true });
      if (!(typeof result.value === "number" && result.value <= config.scanning.picture.maxMarkupChars)) throw new Error("the page is too large for a picture");
      const { node } = (await session.send("DOM.describeNode", { backendNodeId: id, depth: -1 })) as { node: DomNode };
      visit(node, closed, trees);
      if (ids.length > ELEMENTS_MAX || trees.length > ELEMENTS_MAX) throw new Error("too much of the page is closed to be covered");
    }
  } catch (error) {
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
