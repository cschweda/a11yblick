// Loaded before the web app where its email is tested: the mail service is
// never asked, and each message is added to the file TEST_MAIL instead.
import { appendFileSync } from "node:fs";
const ask = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (!String(url).startsWith("https://api.resend.com/")) return ask(url, init);
  appendFileSync(process.env.TEST_MAIL, `${init.body}\n`);
  return new Response("{}");
};
