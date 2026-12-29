import { core } from "../../utils/core";
import config from "../../../../../a11yblick.config.ts";
import { fail, sessionOf } from "../../utils/http";
import { statusWithRebuild, waitingFor } from "../../utils/site-status";

// Live scan status (design §6.4), as server-sent events: each visible
// site's status, and the order in which what waits will run, sent when they
// change, looked at every two seconds. The stream ends with the session.
/** streams open now, by account; one web process serves an instance */
const open = new Map<number, number>();

export default defineEventHandler(async (event) => {
  const session = sessionOf(event);
  const { lib, accounts, auth } = await core();
  const userId = session.user.id;
  if ((open.get(userId) ?? 0) >= config.instance.liveStreamsPerAccount) return fail(429, "Too many live status connections are open for this account. Close some tabs.");
  open.set(userId, (open.get(userId) ?? 0) + 1);
  const stream = createEventStream(event);
  const last = new Map<number, string>();
  let lastOrder = "";
  let closed = false;

  const look = async () => {
    if (closed) return;
    // Asked again every time: the session may have ended, and the person's
    // role or sites may have changed, since the stream was opened.
    const user = auth.sessionAlive(accounts, session);
    if (!user || auth.mustSetUpTwoStep(accounts, user)) return void stream.close();
    // And the database is looked at again: it may have been changed meanwhile (see core.ts).
    const { db } = await core();
    const visible = auth.visibleSites(accounts, user);
    const ids = (db.prepare("select id from sites where deleting_at is null").all() as { id: number }[]).map((r) => r.id).filter((id) => visible === null || visible.includes(id));
    for (const id of ids) {
      const status = statusWithRebuild({ lib, auth, accounts, db }, id);
      // The estimate moves every second; what is compared leaves it out.
      const key = JSON.stringify({ ...status, current: status.current ? { ...status.current, secondsLeft: null, estimatedFinish: null } : null });
      if (last.get(id) === key) continue;
      last.set(id, key);
      await stream.push({ event: "status", data: JSON.stringify(status) });
    }
    // The order in which what waits will run: a start or a request for one site moves the others.
    const order = JSON.stringify(waitingFor({ lib, db }, visible));
    if (order !== lastOrder) {
      lastOrder = order;
      await stream.push({ event: "order", data: order });
    }
    for (const id of [...last.keys()]) {
      if (!ids.includes(id)) {
        last.delete(id);
        await stream.push({ event: "gone", data: JSON.stringify({ siteId: id }) });
      }
    }
  };

  const timer = setInterval(() => void look().catch(() => {}), 2000);
  const beat = setInterval(() => void stream.push({ event: "ping", data: "" }).catch(() => {}), 25_000);
  stream.onClosed(() => {
    if (closed) return;
    closed = true;
    const left = (open.get(userId) ?? 1) - 1;
    if (left > 0) open.set(userId, left);
    else open.delete(userId);
    clearInterval(timer);
    clearInterval(beat);
  });
  void look().catch(() => {});
  return stream.send();
});
