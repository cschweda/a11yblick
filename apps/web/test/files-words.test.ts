import { fileWhere } from "../app/utils/format.ts";
import { describe, expect, it } from "vitest";
import { filesHeading, filesNote } from "../app/utils/files.ts";

// "No files" and "not looked yet" are different facts, and each is said as what it is.
const list = { files: 0, pagesRead: 7, pagesInAll: 7, full: false };

describe("a site without files", () => {
  it("is said to have none only when every page was read for all its links", () => {
    expect(filesHeading(list)).toBe("0 files linked from the 7 pages read");
    expect(filesHeading({ ...list, pagesRead: 5 })).toBe("0 files found so far, on 5 of 7 pages");
    expect(filesHeading({ ...list, full: true })).toBe("0 files found so far");
    expect(filesHeading({ ...list, pagesRead: 0 })).toBe("Files not counted yet");
  });
  it("shows a count as before when there are files", () => {
    expect(filesHeading({ ...list, files: 1 })).toBe("1 file linked from this site’s pages");
  });
});

describe("the words under the number of files", () => {
  it("say why it is 0, and that a number is not final while pages are unread", () => {
    expect(filesNote({ count: 0, complete: true })).toBe("No page visibly links to a file.");
    expect(filesNote({ count: 52, complete: true })).toBe("Not in the score");
    expect(filesNote({ count: 0, complete: false })).toMatch(/^So far/);
  });
});

describe("what Local and External mean", () => {
  it("names the organization, and says who can correct an external file", () => {
    expect(fileWhere(false, "Example Agency")).toBe("This file is on a local server, controlled by this organization (Example Agency).");
    expect(fileWhere(true, "Example Agency")).toBe("This file is on an external server, not controlled by this organization (Example Agency). Only whoever runs that server can correct it there.");
    expect(fileWhere(true, " ", true)).toBe("These files are on external servers, not controlled by this organization. Only whoever runs those servers can correct them there.");
  });
});
