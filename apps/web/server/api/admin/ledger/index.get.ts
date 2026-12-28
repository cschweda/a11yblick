import { core } from "../../../utils/core";
import { heavyHandler } from "../../../utils/heavy";
import { num, readerOf } from "../../../utils/http";
import { ledgerFilter } from "../../../utils/ledger";

// Entries of the scan ledger, newest first, exactly as they were written.
export default heavyHandler(async (event) => {
  readerOf(event);
  const { db, lib } = await core();
  const q = getQuery(event);
  const { total, rows } = lib.ledgerEntries(db, { ...ledgerFilter(event), limit: Math.floor(Math.min(num(q.limit) ?? 50, 200)), offset: Math.floor(Math.min(num(q.offset) ?? 0, Number.MAX_SAFE_INTEGER)) });
  return { total, rows: rows.map((r) => ({ ...r, entry: lib.ledgerEntryOf(r) ?? { unreadable: r.entry.slice(0, 2000) } })) };
});
