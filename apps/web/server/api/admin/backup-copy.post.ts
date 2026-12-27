import { copiesReport, sendCopyNow } from "../../utils/backups";
import { core } from "../../utils/core";
import { fail, record, superOf } from "../../utils/http";

// Take a backup and send it to the second place now, and not wait for the
// week's own: for a day on which many items were judged or notes written.
export default defineEventHandler(async (event) => {
  superOf(event);
  const { lib } = await core();
  if (!copiesReport(lib)) fail(409, "No second place for the backups is set up on this server.");
  if (!sendCopyNow()) fail(409, "A copy is on its way already.");
  await record(event, "backup.sent", null);
  return { sending: true };
});
