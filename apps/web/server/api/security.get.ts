import record from "../../../../security/audits.json";
import { sessionOf } from "../utils/http";

// The security audits (security/audits.json, built into the app). For people
// who are signed in: the same record is in the README and on a11yblick.com.
export default defineEventHandler((event) => {
  sessionOf(event);
  return { audits: [...record.audits].sort((a, b) => b.date.localeCompare(a.date) || b.number - a.number) };
});
