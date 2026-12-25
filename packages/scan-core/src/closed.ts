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

export interface ClosedParts {
  /** where they are, in the page's coordinates */
  boxes(): Promise<Box[]>;
  close(): Promise<void>;
}

/** Throws when there are too many elements in such roots to cover: then there is no picture. */
export async function closedParts(page: Page): Promise<ClosedParts> {
  const session: CDPSession = await page.context().newCDPSession(page);
  const ids: number[] = [];
  const visit = (top: DomNode, closed: boolean, trees: { id: number | null; closed: boolean }[]) => {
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
    const trees: { id: number | null; closed: boolean }[] = [{ id: null, closed: false }];
    while (trees.length) {
      const { id, closed } = trees.pop()!;
      const objectId = id === null ? top : (await session.send("DOM.resolveNode", { backendNodeId: id, executionContextId: world })).object.objectId!;
      await count(objectId, true);
      const { node } = (await session.send("DOM.describeNode", { objectId, depth: -1 })) as { node: DomNode };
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
