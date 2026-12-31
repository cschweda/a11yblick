import config from "../../../../../a11yblick.config.ts";
import { core } from "../../utils/core";
import { sessionOf } from "../../utils/http";
import { mailConfigured } from "../../utils/mail";

// How often a new password was asked for on the sign-in page, for the person's own account only.
export default defineEventHandler(async (event) => {
  const session = sessionOf(event);
  const { accounts, auth } = await core();
  return { possible: mailConfigured(), days: config.accounts.forgotten.keptDays, asks: auth.passwordAsks(accounts, session.user.id) };
});
