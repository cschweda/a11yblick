import config from "../../../../a11yblick.config.ts";
import { keepBackups } from "../utils/backups";
import { core } from "../utils/core";
import { watchMemory } from "../utils/memory";

// On start: open both databases, print the one-time setup link if nobody
// has an account yet (design §10.3), and keep the small housekeeping going.

export default defineNitroPlugin(async (nitro) => {
  const { db, lib, accounts, auth, files } = await core();
  const say = (event: Record<string, unknown>) => process.stdout.write(JSON.stringify({ at: new Date().toISOString(), ...event }) + "\n");

  const forgotten = auth.reconcileSites(accounts, lib.siteIds(db));
  if (forgotten.length) say({ event: "access-withdrawn", reason: "sites no longer exist", siteIds: forgotten });

  const token = auth.beginSetup(accounts);
  if (token) {
    const base = (process.env.A11YBLICK_URL ?? (process.env.A11YBLICK_DOMAIN ? `https://${process.env.A11YBLICK_DOMAIN}` : `http://localhost:${process.env.NITRO_PORT ?? process.env.PORT ?? config.ports.web.dev}`)).replace(/\/$/, "");
    process.stdout.write(
      ["", "  a11yblick has no accounts yet.", "  Open this link within 60 minutes to create the first admin. It works once.", "", `  ${base}/setup?token=${token}`, "", "  (Restarting the web container makes a new link and cancels this one.)", ""].join("\n") + "\n",
    );
  } else say({ event: "web-started", users: auth.userCount(accounts) });

  const tidy = setInterval(() => {
    try {
      auth.pruneSessions(accounts);
      // The ledger's newest hash, noted where the worker cannot reach (design §9.1).
      auth.ledgerCheckpoint(accounts, lib.ledgerHead(db));
      lib.purgeDeletedSites(db);
    } catch (error) {
      say({ event: "housekeeping-failed", reason: error instanceof Error ? error.message : String(error) });
    }
  }, 30_000);
  tidy.unref();
  const raise = (alert: { kind: string; message: string }) => {
    try {
      lib.alert(db, alert);
    } catch (error) {
      say({ event: "alert-not-kept", ...alert, reason: error instanceof Error ? error.message : String(error) });
    }
  };
  watchMemory(raise);
  const endBackups = keepBackups({ lib, ...files, raise, say });
  nitro.hooks.hook("close", () => {
    clearInterval(tidy);
    endBackups();
  });

  // The page's own inline scripts carry the nonce the policy names.
  nitro.hooks.hook("render:html", (html, { event }) => {
    const nonce = event.context.cspNonce as string | undefined;
    if (!nonce) return;
    const stamp = (parts: string[]) => {
      for (let i = 0; i < parts.length; i++) parts[i] = parts[i]!.replace(/<script(?![^>]*\snonce=)/g, `<script nonce="${nonce}"`);
    };
    stamp(html.head);
    stamp(html.bodyPrepend);
    stamp(html.body);
    stamp(html.bodyAppend);
  });
});
