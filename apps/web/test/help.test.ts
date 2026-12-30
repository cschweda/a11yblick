import config from "../../../a11yblick.config.ts";
import { describe, expect, it } from "vitest";
import { csvNote, helpNote, helpDesk } from "../server/utils/help.ts";

describe("the help desk", () => {
  it("is the name in the server's settings, or none", () => {
    expect(helpDesk({ A11YBLICK_HELP_NAME: " Example Desk " })).toBe("Example Desk");
    expect(helpDesk({ A11YBLICK_HELP_NAME: " " })).toBeNull();
    expect(helpDesk({})).toBeNull();
  });
  it("uses the installation's own words where it has any, on one line, and the usual ones otherwise", () => {
    expect(helpNote({})).toBe(config.notices.help);
    expect(helpNote({ A11YBLICK_HELP_NOTE: "  " })).toBe(config.notices.help);
    expect(helpNote({ A11YBLICK_HELP_NOTE: " Do not\n telephone. " })).toBe("Do not telephone.");
    expect(csvNote({})).toBe(config.notices.csv);
    expect(csvNote({ A11YBLICK_CSV_NOTE: "x".repeat(999) })).toHaveLength(config.notices.mostChars);
  });
});
