import { core } from "../../../utils/core";
import { adminOf, num } from "../../../utils/http";
import { ledgerFilter } from "../../../utils/ledger";

// Entries of the scan ledger, newest first, exactly as they were written.
export default defineEventHandler(async (event) => {
  adminOf(event);
  const { db, lib } = await core();
  const q = getQuery(event);
  const { total, rows } = lib.ledgerEntries(db, { ...ledgerFilter(event), limit: Math.min(num(q.limit) ?? 50, 200), offset: num(q.offset) ?? 0 });
  return { total, rows: rows.map((r) => ({ ...r, entry: JSON.parse(r.entry) as unknown })) };
});
