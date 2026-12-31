import { describe, expect, it } from "vitest";
import { Refused, isPrivateAddress, vet } from "../src/index.ts";

describe("isPrivateAddress", () => {
  it("refuses everything that is not a public website", () => {
    for (const a of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.0.1", "169.254.169.254", "168.63.129.16", "192.88.99.1", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "not-an-ip", ""]) expect(isPrivateAddress(a), a).toBe(true);
    for (const a of ["::1", "::", "fe80::1", "fc00::1", "fd12:3456::1", "::ffff:10.0.0.1", "64:ff9b:1::a00:5", "64:ff9b::7f00:1", "2002:7f00:1::", "::7f00:1", "fec0::1", "::ffff:7f00:1", "2001::1", "2001:db8::1", "3fff::1", "ff02::1", "100::1"]) expect(isPrivateAddress(a), a).toBe(true);
  });
  it("accepts public addresses", () => {
    for (const a of ["93.184.216.34", "8.8.8.8", "172.32.0.1", "100.128.0.1", "2606:4700:4700::1111", "2a00:1450:4001::64", "::ffff:8.8.8.8"]) expect(isPrivateAddress(a), a).toBe(false);
  });
});

describe("vet", () => {
  const resolve = (answers: Record<string, string[]>) => async (host: string) => answers[host] ?? [];

  it("returns the address to connect to", async () => {
    expect(await vet("example.org", 443, { resolve: resolve({ "example.org": ["93.184.216.34", "2606:2800:220:1::1"] }) })).toEqual({ address: "93.184.216.34", family: 4, addresses: ["93.184.216.34", "2606:2800:220:1::1"] });
    expect(await vet("[2606:4700:4700::1111]", 443)).toMatchObject({ address: "2606:4700:4700::1111", family: 6 });
  });

  it("refuses a name when any of its addresses is private", async () => {
    await expect(vet("mixed.test", 443, { resolve: resolve({ "mixed.test": ["93.184.216.34", "10.0.0.5"] }) })).rejects.toMatchObject({ reason: "private-address" });
    await expect(vet("metadata.test", 80, { resolve: resolve({ "metadata.test": ["169.254.169.254"] }) })).rejects.toBeInstanceOf(Refused);
  });

  it("refuses private addresses written out, in any spelling Node accepts", async () => {
    for (const host of ["127.0.0.1", "169.254.169.254", "10.0.0.1", "[::1]", "[::ffff:127.0.0.1]", "[fd00::1]"]) await expect(vet(host, 80), host).rejects.toMatchObject({ reason: "private-address" });
  });

  it("refuses ports that are not web ports", async () => {
    const r = resolve({ "example.org": ["93.184.216.34"] });
    for (const port of [22, 25, 3306, 6379, 8080]) await expect(vet("example.org", port, { resolve: r }), String(port)).rejects.toMatchObject({ reason: "port" });
    expect((await vet("example.org", 8080, { resolve: r, ports: [80, 443, 8080] })).address).toBe("93.184.216.34");
  });

  it("refuses a name that does not resolve, and nonsense", async () => {
    await expect(vet("nowhere.test", 443, { resolve: resolve({}) })).rejects.toMatchObject({ reason: "unresolvable" });
    await expect(vet("broken.test", 443, { resolve: async () => { throw new Error("SERVFAIL"); } })).rejects.toMatchObject({ reason: "unresolvable" });
    await expect(vet("", 443)).rejects.toMatchObject({ reason: "malformed" });
    await expect(vet("example.org", 70000)).rejects.toMatchObject({ reason: "malformed" });
  });

  it("allows an exact host and port that is listed, and nothing near it", async () => {
    const policy = { allow: ["demo-site:8080"], resolve: resolve({ "demo-site": ["172.18.0.5"], "other-service": ["172.18.0.6"] }) };
    expect((await vet("demo-site", 8080, policy)).address).toBe("172.18.0.5");
    expect((await vet("DEMO-SITE", 8080, policy)).address).toBe("172.18.0.5");
    await expect(vet("demo-site", 80, policy)).rejects.toMatchObject({ reason: "private-address" });
    await expect(vet("demo-site", 5432, policy)).rejects.toMatchObject({ reason: "port" });
    await expect(vet("other-service", 8080, policy)).rejects.toBeInstanceOf(Refused);
    await expect(vet("172.18.0.5", 8080, policy)).rejects.toBeInstanceOf(Refused);
  });

  it("looks a name up once: the answer checked is the answer used", async () => {
    let asked = 0;
    const rebinding = async () => (asked++ === 0 ? ["93.184.216.34"] : ["127.0.0.1"]);
    expect((await vet("rebind.test", 80, { resolve: rebinding })).address).toBe("93.184.216.34");
    expect(asked).toBe(1);
    await expect(vet("rebind.test", 80, { resolve: rebinding })).rejects.toMatchObject({ reason: "private-address" });
  });
});
