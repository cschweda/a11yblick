import config from "../../../a11yblick.config.ts";
import { startProxy } from "./proxy.ts";

// Settings come from the environment, and there are few of them on purpose.
//   EGRESS_PORT          port to listen on (default 3128)
//   EGRESS_PORTS         destination ports allowed (default "80,443")
//   EGRESS_ALLOW         exact host:port destinations allowed although private,
//                        comma-separated (the demo site in its compose profile)
const list = (value: string | undefined) => (value ?? "").split(",").map((s) => s.trim()).filter(Boolean);

const ports = list(process.env.EGRESS_PORTS).map(Number).filter((n) => Number.isInteger(n) && n > 0);
const allow = list(process.env.EGRESS_ALLOW).map((s) => s.toLowerCase());
const proxy = await startProxy({ port: Number(process.env.EGRESS_PORT ?? config.ports.egressProxy), ports: ports.length ? ports : [...config.egressAllowedPorts], ...(allow.length ? { allow } : {}) });
process.stdout.write(JSON.stringify({ at: new Date().toISOString(), event: "listening", port: proxy.port, ports: ports.length ? ports : [80, 443], allow }) + "\n");

for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => void proxy.close().then(() => process.exit(0)));
