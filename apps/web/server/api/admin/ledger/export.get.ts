import { core } from "../../../utils/core";
import { sendCsv } from "../../../utils/csv";
import { readerOf, record } from "../../../utils/http";
import { ledgerFilter } from "../../../utils/ledger";

// The ledger, as filtered, as a file: one row for each entry, with its hash
// and the hash before it, so the file can be checked against the database.
export default defineEventHandler(async (event) => {
  readerOf(event);
  const { db, lib } = await core();
  const filter = ledgerFilter(event);
  await record(event, "export", filter.siteId !== undefined ? `site:${filter.siteId}` : null, { file: "ledger", filter });
  return sendCsv(event, lib.exportLedger(db, filter));
});
