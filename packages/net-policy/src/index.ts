import { lookup as dnsLookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

// Which addresses the scanner may talk to (design §10.1). One definition,
// used by the egress proxy (which enforces it on every connection) and by
// anything that fetches on the scanner's behalf.
//
// No dependencies beyond Node: the proxy must stay small enough to read.

// IPv4 that is never a public website: this machine, private networks,
// carrier-grade NAT, link-local (which includes cloud metadata at
// 169.254.169.254), and the ranges set aside for documentation, benchmarking
// and multicast.
const NOT_PUBLIC_V4 = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  // Azure's platform address, which answers every machine there.
  ["168.63.129.16", 32],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const) NOT_PUBLIC_V4.addSubnet(net, bits, "ipv4");

// IPv6 the other way round: only global unicast (2000::/3) can be a public
// website, minus the parts of it that tunnel to or stand for something else.
const PUBLIC_V6 = new BlockList();
PUBLIC_V6.addSubnet("2000::", 3, "ipv6");
const NOT_PUBLIC_V6 = new BlockList();
for (const [net, bits] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
] as const) NOT_PUBLIC_V6.addSubnet(net, bits, "ipv6");

/** Is this IP address one a public website cannot have? */
export function isPrivateAddress(address: string): boolean {
  const kind = isIP(address);
  if (kind === 0) return true; // not an address at all
  if (kind === 4) return NOT_PUBLIC_V4.check(address, "ipv4");
  // An IPv4 address written as IPv6 is judged as the IPv4 address it is.
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return NOT_PUBLIC_V4.check(mapped[1]!, "ipv4");
  return !PUBLIC_V6.check(address, "ipv6") || NOT_PUBLIC_V6.check(address, "ipv6");
}

export type Resolve = (host: string) => Promise<string[]>;
export const systemResolve: Resolve = async (host) => (await dnsLookup(host, { all: true })).map((a) => a.address);

export interface Vetted {
  /** the address to connect to: the one that was checked */
  address: string;
  family: 4 | 6;
  /** all the addresses the name gave, all of them public */
  addresses: string[];
}

export class Refused extends Error {
  readonly reason: "private-address" | "unresolvable" | "port" | "malformed";
  constructor(reason: Refused["reason"], message: string) {
    super(message);
    this.reason = reason;
  }
}

export interface Policy {
  /** ports a destination may be reached on (default 80 and 443) */
  ports?: number[];
  /**
   * Exact `host:port` destinations that are allowed even though they are
   * private: the demo site in its compose profile, a test server. Never a
   * pattern, never a range.
   */
  allow?: string[];
  resolve?: Resolve;
}

/**
 * Decide whether `host:port` may be connected to, and to which address.
 * The name is resolved here, every address it gives is checked (one private
 * address among public ones refuses the lot), and the caller connects to the
 * returned address, not to the name: there is no second lookup for a
 * rebinding DNS server to answer differently.
 */
export async function vet(host: string, port: number, policy: Policy = {}): Promise<Vetted> {
  const name = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (!name || !Number.isInteger(port) || port < 1 || port > 65535) throw new Refused("malformed", "not a host and port");
  const exempt = (policy.allow ?? []).includes(`${name}:${port}`);
  if (!exempt && !(policy.ports ?? [80, 443]).includes(port)) throw new Refused("port", `port ${port} is not allowed`);
  let addresses: string[];
  if (isIP(name)) addresses = [name];
  else {
    try {
      addresses = await (policy.resolve ?? systemResolve)(name);
    } catch {
      addresses = [];
    }
  }
  if (addresses.length === 0) throw new Refused("unresolvable", "the name does not resolve");
  if (!exempt) {
    const bad = addresses.find(isPrivateAddress);
    if (bad !== undefined) throw new Refused("private-address", `${bad} is a private, local or reserved address`);
  }
  const address = addresses[0]!;
  return { address, family: isIP(address) === 6 ? 6 : 4, addresses };
}
