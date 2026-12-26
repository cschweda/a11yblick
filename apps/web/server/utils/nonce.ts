// The nonce of the Content-Security-Policy (server/middleware/01.gate.ts) on
// the page's own scripts: a browser runs no inline script that lacks it.

/** What Nuxt's `render:html` hook hands over: the parts a page is put together from. */
export interface PageParts { head: string[]; bodyPrepend: string[]; body: string[]; bodyAppend: string[] }

const OPENS = "<script";

/** Put the nonce on every script tag in some HTML that has none yet. */
export const stampScripts = (html: string, nonce: string) => html.replace(/<script(?![^>]*\snonce=)/g, `<script nonce="${nonce}"`);

/** Does a text given in pieces hold a script tag, be it cut in two by the end of a piece? */
export function holdsScript(pieces: readonly string[]): boolean {
  let end = "";
  for (const piece of pieces) {
    if (piece.includes(OPENS) || (end + piece.slice(0, OPENS.length - 1)).includes(OPENS)) return true;
    end = (end + piece.slice(1 - OPENS.length)).slice(1 - OPENS.length);
  }
  return false;
}

/**
 * Stamp every script of a page. `pieces` is what Vue drew, as it drew it
 * (app/plugins/pieces.server.ts). On a large site that is 50 million characters,
 * and to search it whole, V8 first copies it into one string of 100 MB, which
 * ended the web app for want of memory. So it is searched piece by piece, and
 * left alone when it holds no script: none of the app's screens draws one, and
 * text that reads "<script" is escaped. Left alone, Nuxt sends the pieces as
 * they are. In any doubt the whole is stamped.
 */
export function stampPage(page: PageParts, nonce: string, pieces?: readonly string[]): void {
  for (const parts of [page.head, page.bodyPrepend, page.body, page.bodyAppend]) {
    for (let i = 0; i < parts.length; i++) {
      const drawn = parts === page.body && i === 0 && pieces !== undefined && pieces.reduce((n, piece) => n + piece.length, 0) === parts[i]!.length;
      if (drawn && !holdsScript(pieces)) continue;
      parts[i] = stampScripts(parts[i]!, nonce);
    }
  }
}
