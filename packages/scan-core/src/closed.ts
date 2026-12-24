import type { CDPSession, Page } from "playwright";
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

export interface ClosedParts {
  /** where they are, in the page's coordinates */
  boxes(): Promise<Box[]>;
  close(): Promise<void>;
}

/** Throws when there are too many elements in such roots to cover: then there is no picture. */
export async function closedParts(page: Page): Promise<ClosedParts> {
  const session: CDPSession = await page.context().newCDPSession(page);
  const ids: number[] = [];
  const visit = (top: DomNode) => {
    const stack: { node: DomNode; closed: boolean }[] = [{ node: top, closed: false }];
    while (stack.length) {
      const { node, closed } = stack.pop()!;
      if (closed && node.nodeType === 1) ids.push(node.backendNodeId);
      for (const child of node.children ?? []) stack.push({ node: child, closed });
      for (const root of node.shadowRoots ?? []) {
        // The browser's own controls are fields, and those are covered already.
        if (root.shadowRootType === "user-agent" && !closed) continue;
        const inside = closed || root.shadowRootType === "closed";
        if (inside && !closed) ids.push(node.backendNodeId);
        stack.push({ node: root, closed: inside });
      }
    }
  };
  const { root } = (await session.send("DOM.getDocument", { depth: -1, pierce: true })) as { root: DomNode };
  visit(root);
  if (ids.length > ELEMENTS_MAX) {
    await session.detach().catch(() => {});
    throw new Error("too much of the page is closed to be covered");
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
