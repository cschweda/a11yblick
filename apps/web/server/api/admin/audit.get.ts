import { core } from "../../utils/core";
import { adminOf, num, text } from "../../utils/http";

export default defineEventHandler(async (event) => {
  adminOf(event);
  const { accounts, auth } = await core();
  const q = getQuery(event);
  const before = num(q.before);
  const action = text(q.action, 40).replace(/[^a-z.-]/g, "");
  const rows = auth.auditLog(accounts, { limit: 100, ...(before ? { before } : {}), ...(action ? { action } : {}) });
  const count = auth.auditCount(accounts, { ...(before ? { before } : {}), ...(action ? { action } : {}) });
  return { ...count, rows: rows.map((r) => ({ ...r, detail: JSON.parse(r.detail) as Record<string, unknown> })), more: rows.length === 100 ? rows.at(-1)!.id : null };
});
