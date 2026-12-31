import config from "../../../../a11yblick.config.ts";
import { AlertMailer, ChangeWatch, SilenceWatch } from "../utils/alert-mail";
import { NewsMailer } from "../utils/news-mail";
import { keepBackups } from "../utils/backups";
import { opened } from "../utils/core";
import { mailConfigured, sendMail } from "../utils/mail";
import { appAddress, helpDesk } from "../utils/help";
import { OwnerMailer, setOwnerMailer, tellOwners } from "../utils/sign-in-mail";
import { keepRecordChecked } from "../utils/record-check";
import { stampPage } from "../utils/nonce";
import { start } from "../utils/start";
import { fileAuditHome, keepGrades } from "../utils/file-grades";
import { keepPasses } from "../utils/site-password";
import { followRebuilds } from "../utils/rebuild";
import { watchMemory } from "../utils/memory";
import { fetchReadings, readElsewhere, voicecapOn } from "../utils/voicecap";

// On start: open both databases, print the one-time setup link if nobody
// has an account yet (design §10.3), and keep the small housekeeping going.

export default defineNitroPlugin(async (nitro) => {
  // The page's own inline scripts carry the nonce the policy names.
  nitro.hooks.hook("render:html", (html, { event }) => {
    const nonce = event.context.cspNonce as string | undefined;
    if (!nonce) return;
    stampPage(html, nonce, event.context.pagePieces as string[] | undefined);
  });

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

  // Small jobs of the start. One that fails (the database busy, or damaged)
  // must not take the rest of the start with it, backups and the ledger's
  // checkpoints first of all: it is said, and tried again with the housekeeping.
  const jobs = new Map<string, () => void>([
    ["sites that no longer exist", () => {
      const forgotten = auth.reconcileSites(accounts, lib.siteIds(scanDb()));
      if (forgotten.length) say({ event: "access-withdrawn", reason: "sites no longer exist", siteIds: forgotten });
    }],
    ["sites behind a password", () => lib.syncPasses(scanDb(), auth.sitesWithPassword(accounts))],
    ["sites without a short name", () => lib.nameSites(scanDb())],
    ["scores under a new rule", () => lib.recordFormula(scanDb())],
    ["what group passes rest on", () => lib.rememberAlike(scanDb())],
    // Chosen before the scanner took pictures of them, or in a restored backup.
    ["pages chosen for Proof", () => lib.markProofPages(scanDb(), auth.publicSettings(accounts).proofPages)],
  ]);
  const said = new Map<string, string>();
  const doJobs = () => {
    for (const [name, job] of jobs) {
      try {
        job();
        jobs.delete(name);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        if (said.get(name) !== reason) say({ event: "start-job-failed", job: name, reason });
        said.set(name, reason);
        // Busy now is likely busy for the next one too, and each wait holds the app up.
        if (/locked|busy/i.test(reason)) return;
      }
    }
  };
  if (ours) doJobs();

  const base = appAddress();
  const token = auth.beginSetup(accounts);
  if (token) {
    process.stdout.write(
      ["", "  a11yblick has no accounts yet.", "  Open this link within 60 minutes to create the first admin. It works once.", "", `  ${base}/setup?token=${token}`, "", "  (Restarting the web container makes a new link and cancels this one.)", ""].join("\n") + "\n",
    );
  } else say({ event: "web-started", users: auth.userCount(accounts) });

  const tidy = setInterval(() => {
    if (jobs.size) doJobs();
    try {
      auth.pruneSessions(accounts);
      auth.pruneOwnerMail(accounts);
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
  const endRecord = keepRecordChecked({ auth, accounts, files, raise, say });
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
  // What the scans found that is new, once those that run or wait have finished.
  const news = new NewsMailer({
    between: (after, upTo) => lib.newsBetween(scanDb(), after, upTo),
    firstEndedAfter: (after) => lib.firstEndedAfter(scanDb(), after),
    scansGoOn: () => lib.scansGoOn(scanDb()),
    through: () => auth.newsMailedThrough(accounts),
    setThrough: (at) => auth.setNewsMailedThrough(accounts, at),
    recipients: () => auth.listUsers(accounts).filter((u) => u.role === "superadmin" && !u.disabled_at).map((u) => u.email),
    send: (mail) => sendMail(mail),
    link: `${base}/`,
    failed: (why) => say({ event: "news-not-emailed", reason: why }),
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
    if (!mailConfigured()) return;
    await mailer.look();
    await news.look();
  };
  const watchAlerts = setInterval(() => void lookOut().catch((error: unknown) => say({ event: "alerts-not-looked-at", reason: error instanceof Error ? error.message : String(error) })), config.mail.alerts.lookEverySeconds * 1000);
  watchAlerts.unref();
  // What the owners of accounts are to be told: what waited, and what failed before.
  setOwnerMailer(new OwnerMailer({ due: () => auth.ownerMailDue(accounts), done: (id, sent) => auth.ownerMailDone(accounts, id, sent), send: (mail) => sendMail(mail), help: helpDesk }));
  const watchOwners = setInterval(tellOwners, config.accounts.ownerMail.lookEverySeconds * 1000);
  watchOwners.unref();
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
  // Grades for the files pages link to, when the instance has a File Auditor.
  const endGrades = fileAuditHome() ? keepGrades({ db: scanDb, lib, say }) : undefined;
  // Sites being rebuilt before their scan, those from before a restart too.
  const rebuilds = followRebuilds({ accounts, db: scanDb, lib, auth, say });
  // Sites behind one password: the scanner asks, and is given a visitor’s cookie.
  const endPasses = keepPasses({ accounts, db: scanDb, lib, say });
  nitro.hooks.hook("close", () => {
    endPasses();
    endGrades?.();
    rebuilds.end();
    clearInterval(watchReadings);
    clearTimeout(firstReading);
    clearInterval(tidy);
    clearInterval(watchAlerts);
    clearInterval(watchOwners);
    endBackups();
    endRecord();
  });

  // Everything above is in place: from here on /health may say so.
  start.done = true;
});
