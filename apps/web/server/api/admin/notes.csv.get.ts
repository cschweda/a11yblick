import { core } from "../../utils/core";
import { sendCsv } from "../../utils/csv";
import { heavyHandler } from "../../utils/heavy";
import { readerOf, record } from "../../utils/http";

// Every note of every site, those of deleted sites too.
export default heavyHandler(async (event) => {
  readerOf(event);
  const { accounts, auth } = await core();
  await record(event, "export", null, { file: "notes" });
  return sendCsv(event, auth.exportNotes(auth.allNotes(accounts), "all sites"));
});
