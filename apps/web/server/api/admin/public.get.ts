import { core } from "../../utils/core";
import { adminOf } from "../../utils/http";

export default defineEventHandler(async (event) => {
  adminOf(event);
  const { db, lib } = await core();
  return { settings: lib.publicSettings(db), sites: lib.publicSites(db) };
});
