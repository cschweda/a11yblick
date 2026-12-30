import { describe, expect, it } from "vitest";
import { acceptInvitation, createUser, getUser, invitationFor, invite, listInvitations, listUsers, openAuthDb, updateUser } from "../src/auth.ts";

// What a person is called at work, beside their level (design §10.2). It is words on a screen: it gives and takes no right.
const GOOD = "violet-harbor-lamp-93";
const make = async () => {
  const db = openAuthDb(":memory:");
  const chief = await createUser(db, { email: "ada@example.org", name: "Ada Quill", role: "superadmin", password: GOOD });
  return { db, chief };
};

describe("a person's title", () => {
  it("goes from the invitation to the account, and changes no right", async () => {
    const { db, chief } = await make();
    const { token, invitation } = invite(db, { email: "jane@example.org", role: "viewer", createdBy: chief.id, title: "  Chief Information Officer " });
    expect(invitation.title).toBe("Chief Information Officer");
    expect(invitationFor(db, token)!.title).toBe("Chief Information Officer");
    expect(listInvitations(db)[0]!.title).toBe("Chief Information Officer");
    const user = await acceptInvitation(db, token, { name: "Jane Doe", password: GOOD });
    expect(user).toMatchObject({ title: "Chief Information Officer", role: "viewer" });
    expect(listUsers(db).find((u) => u.id === user.id)!.title).toBe("Chief Information Officer");
  });
  it("is none unless one is given, and an empty one is none", async () => {
    const { db, chief } = await make();
    expect(chief.title).toBeNull();
    expect(invite(db, { email: "jane@example.org", role: "viewer", createdBy: chief.id, title: "  " }).invitation.title).toBeNull();
  });
  it("can be changed and taken away, and stays when something else changes", async () => {
    const { db, chief } = await make();
    expect(updateUser(db, chief.id, { title: "Director" }).title).toBe("Director");
    expect(updateUser(db, chief.id, { name: "Ada Q." }).title).toBe("Director");
    updateUser(db, chief.id, { title: "" });
    expect(getUser(db, chief.id)!.title).toBeNull();
  });
  it("is one line, of 80 characters at most", async () => {
    const { db, chief } = await make();
    expect(updateUser(db, chief.id, { title: "Head\r\nof\tStaff" }).title).toBe("Head of Staff");
    expect(() => updateUser(db, chief.id, { title: "x".repeat(81) })).toThrow("80 characters");
  });
});
