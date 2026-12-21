import config from "../../../a11yblick.config.ts";
import { startDemoSite } from "./site.ts";

// The demo site as its own container (compose profile `demo`).
//   DEMO_PORT        port to listen on (default 8080)
//   DEMO_HOST        address to listen on (default 0.0.0.0, for the container)
//   DEMO_PUBLIC_URL  the address the scanner knows it by, for its sitemap
const site = await startDemoSite({ port: Number(process.env.DEMO_PORT ?? config.ports.demoSite.container), host: process.env.DEMO_HOST ?? "0.0.0.0", ...(process.env.DEMO_PUBLIC_URL ? { publicUrl: process.env.DEMO_PUBLIC_URL } : {}) });
process.stdout.write(`demo site listening on ${site.port}\n`);
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => void site.close().then(() => process.exit(0)));
