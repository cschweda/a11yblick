import { describe, expect, it } from "vitest";
import { helpDesk } from "../server/utils/help.ts";

describe("the help desk", () => {
  it("is the name in the server's settings, or none", () => {
    expect(helpDesk({ A11YBLICK_HELP_NAME: " Example Desk " })).toBe("Example Desk");
    expect(helpDesk({ A11YBLICK_HELP_NAME: " " })).toBeNull();
    expect(helpDesk({})).toBeNull();
  });
});
