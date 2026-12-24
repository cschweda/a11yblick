import config from "../../../../a11yblick.config.ts";
import { AlertMailer, SilenceWatch } from "../utils/alert-mail";
import { keepBackups } from "../utils/backups";
import { core } from "../utils/core";
import { mailConfigured, sendMail } from "../utils/mail";
import { watchMemory } from "../utils/memory";

// On start: open both databases, print the one-time setup link if nobody
// has an account yet (design §10.3), and keep the small housekeeping going.

export default defineNitroPlugin(async (nitro) => {
  const { db, lib, accounts, auth, files } = await core();
  const say = (event: Record<string, unknown>) => process.stdout.write(JSON.stringify({ at: new Date().toISOString(), ...event }) + "\n");

  const forgotten = auth.reconcileSites(accounts, lib.siteIds(db));
  if (forgotten.length) say({ event: "access-withdrawn", reason: "sites no longer exist", siteIds: forgotten });

  const base = (process.env.A11YBLICK_URL ?? (process.env.A11YBLICK_DOMAIN ? `https://${process.env.A11YBLICK_DOMAIN}` : `http://localhost:${process.env.NITRO_PORT ?? process.env.PORT ?? config.ports.web.dev}`)).replace(/\/$/, "");
  const token = auth.beginSetup(accounts);
  if (token) {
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
      if (mailConfigured()) auth.setAlertsToMail(accounts, [...auth.alertsToMail(accounts), alert.kind]);
      lib.alert(db, alert);
    } catch (error) {
      say({ event: "alert-not-kept", ...alert, reason: error instanceof Error ? error.message : String(error) });
    }
  };
  watchMemory(raise);
  const endBackups = keepBackups({ lib, ...files, raise, say });
  // A scanner gone quiet, and every new alert by email to the superadmins.
  const silence = new SilenceWatch();
  const mailer = new AlertMailer({
    after: (id) => lib.alertsAfter(db, id),
    newest: () => lib.newestAlert(db),
    through: () => auth.alertsMailedThrough(accounts),
    setThrough: (id) => auth.setAlertsMailedThrough(accounts, id),
    own: () => auth.alertsToMail(accounts),
    clearOwn: (n) => auth.setAlertsToMail(accounts, auth.alertsToMail(accounts).slice(n)),
    recipients: () => auth.listUsers(accounts).filter((u) => u.role === "superadmin" && !u.disabled_at).map((u) => u.email),
    send: (mail) => sendMail(mail),
    link: `${base}/admin/system`,
    failed: (why) => say({ event: "alert-not-emailed", reason: why }),
  });
  const lookOut = async () => {
    let heard: string | null = null;
    try {
      heard = (db.prepare("select heartbeat_at from worker_state where id = 1").get() as { heartbeat_at: string } | undefined)?.heartbeat_at ?? null;
    } catch {
      // Not readable is not heard from.
    }
    const quiet = silence.look(heard);
    if (quiet) raise(quiet);
    if (mailConfigured()) await mailer.look();
  };
  const watchAlerts = setInterval(() => void lookOut().catch((error: unknown) => say({ event: "alerts-not-looked-at", reason: error instanceof Error ? error.message : String(error) })), config.mail.alerts.lookEverySeconds * 1000);
  watchAlerts.unref();
  nitro.hooks.hook("close", () => {
    clearInterval(tidy);
    clearInterval(watchAlerts);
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
