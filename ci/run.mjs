// The GitHub side of `a11yblick ci` (design §17.1): find this commit's
// preview, run the comparison, and put the report where people look. Values
// come in as environment variables, never as part of a command line.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { github } from "./github.mjs";

const env = process.env;
const MARK = "<!-- a11yblick-ci -->";
const event = env.GITHUB_EVENT_PATH ? JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, "utf8")) : {};
const pull = event.pull_request;
const commit = pull?.head?.sha ?? env.GITHUB_SHA;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The address Netlify reports for this very commit, so that an older preview is never tested in its place. */
async function previewOf(sha) {
  const until = Date.now() + Number(env.CI_WAIT_MINUTES || 15) * 60_000;
  for (;;) {
    // Newest first: the first Netlify status is the present one.
    const latest = (await github(`/commits/${sha}/statuses?per_page=100`)).find((s) => s.creator?.login === "netlify[bot]" && /netlify/i.test(s.context));
    if (latest?.state === "success" && /^https:\/\/[\w.-]+\.netlify\.app\/?$/.test(latest.target_url ?? "")) return latest.target_url;
    // Netlify calls a preview it did not make a success too, and says so in the text alone.
    if (latest?.state === "success" && /\bcancell?ed\b/i.test(latest.description ?? "")) throw new Error("Netlify made no preview of this commit: nothing that it builds the site from had changed, or a newer commit took its place");
    if (latest?.state === "failure" || latest?.state === "error") throw new Error("Netlify could not build the preview of this commit");
    if (Date.now() > until) throw new Error(`no preview of this commit after ${env.CI_WAIT_MINUTES} minutes`);
    await sleep(10_000);
  }
}

async function comment(body) {
  if (!pull || env.CI_COMMENT === "false") return;
  try {
    let mine;
    for (let page = 1; !mine && page <= 10; page++) {
      const some = await github(`/issues/${pull.number}/comments?per_page=100&page=${page}`);
      mine = some.find((c) => c.user?.type === "Bot" && c.body?.startsWith(MARK));
      if (some.length < 100) break;
    }
    await github(mine ? `/issues/comments/${mine.id}` : `/issues/${pull.number}/comments`, { method: mine ? "PATCH" : "POST", body: JSON.stringify({ body: `${MARK}\n${body}`.slice(0, 65_000) }) });
  } catch (error) {
    // A pull request from a fork or from Dependabot may not write: the summary has the report.
    console.log(`::notice::The report is in this run's summary; it could not be put on the pull request (${error.message}).`);
  }
}

function finish(verdict, report) {
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, report);
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `verdict=${verdict}\n`);
}

try {
  const preview = env.CI_PREVIEW || (await previewOf(commit));
  console.log(`Preview: ${preview}`);
  const out = mkdtempSync(join(tmpdir(), "a11yblick-ci-"));
  const args = [join(import.meta.dirname, "../packages/cli/bin/a11yblick.mjs"), "ci", "--preview", preview, "--live", env.CI_LIVE, "--sitemap", env.CI_SITEMAP || "/sitemap.xml", "--out", out];
  if (env.CI_MAX) args.push("--max", env.CI_MAX);
  for (const path of (env.CI_PAGES ?? "").split("\n").map((p) => p.trim()).filter(Boolean)) args.push("--page", path);
  // The scanned pages' scripts run in the browser this starts: it gets no token.
  const { CI_TOKEN: _token, ...clean } = env;
  // What a page says is printed too, and must not be read as a command to GitHub.
  const pause = randomUUID();
  console.log(`::stop-commands::${pause}`);
  // Not spawnSync: that would stop this process for as long as the comparison
  // takes, and it would not notice GitHub closing the connection meanwhile.
  const exit = await new Promise((resolve, reject) => {
    spawn(process.execPath, args, { stdio: "inherit", env: clean }).once("error", reject).once("close", (code, signal) => resolve(code ?? signal));
  });
  console.log(`::${pause}::`);
  if (!existsSync(join(out, "report.md"))) throw new Error(`the comparison did not finish (exit ${exit})`);
  const report = readFileSync(join(out, "report.md"), "utf8");
  const { verdict } = JSON.parse(readFileSync(join(out, "result.json"), "utf8"));
  finish(verdict, report);
  await comment(report);
  if (verdict === "new-failures") {
    console.log(`::${env.CI_BLOCK === "true" ? "error" : "warning"}::There are new accessibility failures. The report says what and how to fix them.`);
    if (env.CI_BLOCK === "true") process.exitCode = 1;
  } else if (verdict === "undecided") console.log("::warning::Some pages could not be checked; see the report.");
} catch (error) {
  // Nothing was tested. That is said, and is never taken for a pass.
  const report = `### Accessibility: not checked\n\n${error.message}.\n`;
  finish("undecided", report);
  await comment(report);
  console.log(`::warning::Accessibility was not checked: ${error.message}`);
}
