import config from "../../../../../../a11yblick.config.ts";
import { core } from "../../../utils/core";
import { siteOfRow } from "../../../utils/http";

// Every page an issue is on, for a list that shows only the first few until it is opened.
export default defineEventHandler(async (event) => {
  const { id } = await siteOfRow(event, "issues");
  const { db, lib } = await core();
  return { pages: lib.issuePages(db, [id], config.crawl.issuePagesListed)[id] ?? [] };
});
