# syntax=docker/dockerfile:1
#
# a11yblick's images, built from the repository root:
#
#   docker build -f deploy/Dockerfile --target web          .
#   docker build -f deploy/Dockerfile --target worker       .
#   docker build -f deploy/Dockerfile --target egress-proxy .
#   docker build -f deploy/Dockerfile --target demo-site    .
#
# Node runs the TypeScript sources directly (type stripping), so there is no
# compile step and what runs is what is in the repository.

ARG NODE_IMAGE=node:24-bookworm-slim

# ---------------------------------------------------------------- egress proxy
# Node and two source folders. No npm packages at all: the proxy is the one
# part that faces both the worker and the internet, and it stays small enough
# to read.
FROM ${NODE_IMAGE} AS egress-proxy
WORKDIR /app
COPY packages/net-policy packages/net-policy
COPY apps/egress-proxy apps/egress-proxy
RUN mkdir -p apps/egress-proxy/node_modules/@a11yblick \
 && ln -s ../../../../packages/net-policy apps/egress-proxy/node_modules/@a11yblick/net-policy
USER node
ENV NODE_ENV=production
EXPOSE 3128
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD ["node", "-e", "require('node:net').connect(3128,'127.0.0.1').on('connect',()=>process.exit(0)).on('error',()=>process.exit(1))"]
CMD ["node", "apps/egress-proxy/src/main.ts"]

# ------------------------------------------------------------------- demo site
FROM ${NODE_IMAGE} AS demo-site
WORKDIR /app
COPY apps/demo-site apps/demo-site
USER node
ENV NODE_ENV=production
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8080/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "apps/demo-site/src/main.ts"]

# ------------------------------------------------------------------------ base
# The workspace with its production dependencies.
FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=1 COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages packages
COPY apps apps
COPY rule-map rule-map
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --prod
# Each volume takes its ownership from the folder it is mounted on.
RUN mkdir -p /data /private /backups && chown node:node /data /private /backups && chmod 700 /private /backups \
 && printf '#!/bin/sh\nexec node /app/packages/cli/src/main.ts "$@"\n' > /usr/local/bin/a11yblick && chmod +x /usr/local/bin/a11yblick
ENV NODE_ENV=production A11YBLICK_DB=/data/a11yblick.db

# ------------------------------------------------------------------------- web
FROM base AS web
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=4 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "apps/web/placeholder/server.ts"]

# ---------------------------------------------------------------------- worker
# The base plus Chromium, at the version the pinned Playwright expects, and
# the system libraries it needs. Chromium runs as the unprivileged `node`
# user with its sandbox on (design §10.1); the compose file supplies the
# seccomp profile that permits the sandbox's user namespaces.
FROM base AS worker
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN pnpm --filter @a11yblick/scan-core exec playwright install --with-deps --only-shell chromium \
 && chmod -R a+rX /ms-playwright \
 && rm -rf /var/lib/apt/lists/*
USER node
ENV HOME=/tmp/home
CMD ["node", "apps/worker/src/main.ts"]
