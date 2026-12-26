import { core } from "../../../../utils/core";
import { fail, idParam } from "../../../../utils/http";
import { sendHomePicture } from "../../../../utils/picture";
import { sharedAnswer } from "../../../../utils/shared";

// The picture of a page in a shared report, and of no other page.
export default defineEventHandler(async (event) => {
  const report = await sharedAnswer(event);
  const id = idParam(event, "page");
  const shown = [...(report.images ?? []), ...(report.others?.sources.flatMap((s) => s.pages) ?? [])].some((one) => one.picture?.pageId === id);
  if (!shown) return fail(404, "Not found.");
  const { db, lib, shots } = await core();
  return sendHomePicture(event, lib.readShot(db, shots, id));
});
