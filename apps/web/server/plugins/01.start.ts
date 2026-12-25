import config from "../../../../a11yblick.config.ts";
import { AlertMailer, ChangeWatch, SilenceWatch } from "../utils/alert-mail";
import { keepBackups } from "../utils/backups";
import { opened } from "../utils/core";
import { mailConfigured, sendMail } from "../utils/mail";
import { watchMemory } from "../utils/memory";
import { fetchReadings, readElsewhere, voicecapOn } from "../utils/voicecap";

// On start: open both databases, print the one-time setup link if nobody
// has an account yet (design §10.3), and keep the small housekeeping going.

export default defineNitroPlugin(async (nitro) => {
  const { db, lib, accounts, auth, files } = await opened();
  const say = (event: Record<string, unknown>) => process.stdout.write(JSON.stringify({ at: new Date().toISOString(), ...event }) + "\n");

  // Nothing reads the scan database while it holds something that is not ours (see core.ts).
  const scanDb = () => {
    const foreign = lib.foreignSchema(db);
    if (foreign.length) throw new Error("the scan database holds something a11yblick did not make");
    return db;
  };
  let ours = true;
  try {
    scanDb();
  } catch {
    ours = false;
  }

  const forgotten = !ours ? [] : auth.reconcileSites(accounts, lib.siteIds(db));
  if (forgotten.length) say({ event: "access-withdrawn", reason: "sites no longer exist", siteIds: forgotten });

  // Pages chosen for Proof before the scanner took pictures of them, or in a restored backup.
  if (ours) lib.recordFormula(db);
  if (ours) lib.markProofPages(db, auth.publicSettings(accounts).proofPages);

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
      auth.ledgerCheckpoint(accounts, lib.ledgerHead(scanDb()));
      lib.purgeDeletedSites(db);
    } catch (error) {
      say({ event: "housekeeping-failed", reason: error instanceof Error ? error.message : String(error) });
    }
  }, 30_000);
  tidy.unref();
  const raise = (alert: { kind: string; message: string }) => {
    try {
      if (mailConfigured()) auth.setAlertsToMail(accounts, [...auth.alertsToMail(accounts), alert.kind]);
      lib.alert(scanDb(), alert);
    } catch (error) {
      say({ event: "alert-not-kept", ...alert, reason: error instanceof Error ? error.message : String(error) });
    }
  };
  watchMemory(raise);
  const endBackups = keepBackups({ lib, ...files, raise, say });
  // A scanner gone quiet, and every new alert by email to the superadmins.
  const silence = new SilenceWatch();
  const mailer = new AlertMailer({
    after: (id) => lib.alertsAfter(scanDb(), id),
    newest: () => lib.newestAlert(scanDb()),
    through: () => auth.alertsMailedThrough(accounts),
    setThrough: (id) => auth.setAlertsMailedThrough(accounts, id),
    own: () => auth.alertsToMail(accounts),
    clearOwn: (n) => auth.setAlertsToMail(accounts, auth.alertsToMail(accounts).slice(n)),
    recipients: () => auth.listUsers(accounts).filter((u) => u.role === "superadmin" && !u.disabled_at).map((u) => u.email),
    send: (mail) => sendMail(mail),
    link: `${base}/admin/system`,
    failed: (why) => say({ event: "alert-not-emailed", reason: why }),
  });
  const changes = new ChangeWatch();
  const lookOut = async () => {
    let heard: string | null = null;
    const change = changes.look(() => lib.foreignSchema(db));
    if (change) raise(change);
    try {
      heard = (scanDb().prepare("select heartbeat_at from worker_state where id = 1").get() as { heartbeat_at: string } | undefined)?.heartbeat_at ?? null;
    } catch {
      // Not readable is not heard from.
    }
    const quiet = silence.look(heard);
    if (quiet) raise(quiet);
    if (mailConfigured()) await mailer.look();
  };
  const watchAlerts = setInterval(() => void lookOut().catch((error: unknown) => say({ event: "alerts-not-looked-at", reason: error instanceof Error ? error.message : String(error) })), config.mail.alerts.lookEverySeconds * 1000);
  watchAlerts.unref();
  // What a screen reader said on these pages, when the instance has a Voicecap address.
  const listen = async () => {
    try {
      const got = await fetchReadings({ db: scanDb, lib, read: (held) => readElsewhere(files.library, held) });
      if (got.kept || got.failed.length) say({ event: "voicecap-read", ...got });
    } catch (error) {
      say({ event: "voicecap-not-read", reason: error instanceof Error ? error.message : String(error) });
    }
  };
  const watchReadings = voicecapOn() ? setInterval(() => void listen(), config.voicecap.everyHours * 3_600_000) : undefined;
  watchReadings?.unref();
  // Not at once: whoever is waiting for the app to start comes first.
  const firstReading = voicecapOn() ? setTimeout(() => void listen(), config.voicecap.firstAfterSeconds * 1000) : undefined;
  firstReading?.unref();
  nitro.hooks.hook("close", () => {
    clearInterval(watchReadings);
    clearTimeout(firstReading);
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
