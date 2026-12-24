import config from "../../../a11yblick.config.ts";

// robots.txt (RFC 9309), as much of it as a scanner that visits pages needs:
// which paths it may fetch, how long to wait between pages, and which
// sitemaps the site names.

export interface Robots {
  /** may this address be fetched? */
  allowed(url: string): boolean;
  /** Crawl-delay for this scanner, if the file gives one */
  crawlDelayMs: number | null;
  /** Sitemap: lines, as written */
  sitemaps: string[];
  /** rules of that group past the number that is kept */
  leftOut?: number;
  /** the group that applied: "a11yblick", "*", or null when none did */
  group: string | null;
}

interface Rule {
  allow: boolean;
  pattern: string;
}

/** Rules kept: every address is held against each of them. */
export const ROBOTS_RULES: number = config.crawl.robotsRules;

export const ROBOTS_TOKEN = "a11yblick";

/**
 * Does `pattern` match the start of `path`? `*` stands for any run of
 * characters and a final `$` anchors the end. Done by searching for each
 * literal piece in turn, so the time is linear in the path however many
 * stars a hostile file strings together.
 */
export function matches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const pieces = (anchored ? pattern.slice(0, -1) : pattern).split("*");
  let at = 0;
  for (const [i, piece] of pieces.entries()) {
    if (i === 0) {
      if (!path.startsWith(piece)) return false;
      at = piece.length;
    } else if (anchored && i === pieces.length - 1) {
      // The last piece must end the path, after everything matched so far.
      return path.length - piece.length >= at && path.endsWith(piece);
    } else {
      const found = path.indexOf(piece, at);
      if (found < 0) return false;
      at = found + piece.length;
    }
  }
  return anchored ? at === path.length : true;
}

/** Compare percent-encodings the same way on both sides. */
function canonical(path: string): string {
  try {
    return encodeURI(decodeURI(path));
  } catch {
    return path;
  }
}

export function parseRobots(text: string, token: string = ROBOTS_TOKEN): Robots {
  const groups: { agents: string[]; rules: Rule[]; delay: number | null }[] = [];
  const sitemaps: string[] = [];
  let current: (typeof groups)[number] | null = null;
  let lastWasAgent = false;
  // A robots.txt is read up to 500 KiB, as the standard asks of crawlers.
  for (const raw of text.slice(0, 512_000).split(/\r\n|\r|\n/)) {
    const line = (raw.includes("#") ? raw.slice(0, raw.indexOf("#")) : raw).trim();
    const colon = line.indexOf(":");
    if (colon < 1) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (field === "sitemap") {
      if (value) sitemaps.push(value);
      continue;
    }
    if (field === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [], delay: null };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (field === "allow" || field === "disallow") {
      // "Disallow:" with nothing after it disallows nothing.
      if (value) current.rules.push({ allow: field === "allow", pattern: canonical(value) });
    } else if (field === "crawl-delay") {
      const seconds = Number(value);
      if (Number.isFinite(seconds) && seconds >= 0) current.delay = seconds;
    }
  }

  // The group that names this scanner, else the group for everyone. Groups
  // naming the same agent are read as one.
  const named = groups.filter((g) => g.agents.includes(token.toLowerCase()));
  const chosen = named.length ? named : groups.filter((g) => g.agents.includes("*"));
  const all = chosen.flatMap((g) => g.rules);
  // Longest first, and Allow before Disallow of the same length: the first that matches decides.
  const once = [...new Map(all.map((r) => [`${r.allow} ${r.pattern}`, r])).values()];
  let wildcards = 0;
  const rules = once
    .filter((r) => !r.pattern.includes("*") || ++wildcards <= config.crawl.robotsWildcards)
    .slice(0, ROBOTS_RULES)
    .sort((a, b) => b.pattern.length - a.pattern.length || Number(b.allow) - Number(a.allow));
  const delays = chosen.map((g) => g.delay).filter((d): d is number => d !== null);

  return {
    leftOut: once.length - rules.length,
    sitemaps,
    group: chosen.length ? (named.length ? token : "*") : null,
    crawlDelayMs: delays.length ? Math.round(Math.max(...delays) * 1000) : null,
    allowed(url) {
      let path: string;
      try {
        const u = new URL(url);
        path = canonical(u.pathname + u.search);
      } catch {
        return false;
      }
      if (path === "/robots.txt") return true;
      return rules.find((rule) => matches(rule.pattern, path))?.allow ?? true;
    },
  };
}

/** A site with no robots.txt allows everything. */
export const ALLOW_ALL: Robots = { allowed: () => true, crawlDelayMs: null, sitemaps: [], group: null };
