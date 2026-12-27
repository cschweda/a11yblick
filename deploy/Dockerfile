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

# The base image is named by digest, so that a moved tag cannot change what is
# built. Dependabot proposes the newer ones; merge them, or the images stop
# getting Debian's and Node's fixes.

# ---------------------------------------------------------------- egress proxy
# Node and two source folders. No npm packages at all: the proxy is the one
# part that faces both the worker and the internet, and it stays small enough
# to read.
FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS egress-proxy
WORKDIR /app
COPY a11yblick.config.ts ./
COPY packages/net-policy packages/net-policy
COPY apps/egress-proxy apps/egress-proxy
RUN mkdir -p apps/egress-proxy/node_modules/@a11yblick \
 && ln -s ../../../../packages/net-policy apps/egress-proxy/node_modules/@a11yblick/net-policy
USER node
# Threads for name lookups: see containers.egressProxy.lookupThreads in a11yblick.config.ts.
ENV NODE_ENV=production UV_THREADPOOL_SIZE=64
EXPOSE 3128
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD ["node", "-e", "require('node:net').connect(3128,'127.0.0.1').on('connect',()=>process.exit(0)).on('error',()=>process.exit(1))"]
CMD ["node", "apps/egress-proxy/src/main.ts"]

# ------------------------------------------------------------------- demo site
FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS demo-site
WORKDIR /app
COPY a11yblick.config.ts ./
COPY apps/demo-site apps/demo-site
USER node
ENV NODE_ENV=production
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8080/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "apps/demo-site/src/main.ts"]

# ------------------------------------------------------------------------ base
# The workspace with its production dependencies.
FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=1 COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml a11yblick.config.ts ./
COPY packages packages
COPY apps apps
COPY rule-map rule-map
COPY security security
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --prod
# Each volume takes its ownership from the folder it is mounted on.
RUN mkdir -p /data /private /backups && chown node:node /data /private /backups && chmod 700 /private /backups \
 && printf '#!/bin/sh\nexec node /app/packages/cli/src/main.ts "$@"\n' > /usr/local/bin/a11yblick && chmod +x /usr/local/bin/a11yblick
ENV NODE_ENV=production A11YBLICK_DB=/data/a11yblick.db

# ------------------------------------------------------------------------- web
# The web app is built here, with its build tools, and only what it built is
# carried into the image that runs.
FROM base AS web-build
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile \
 && pnpm --filter @a11yblick/web build

FROM base AS web
COPY --from=web-build /app/apps/web/.output apps/web/.output
# The commit this was built from and its time, for the bar at the end of every
# screen: rebuild.sh passes them on. Empty when it was built by hand.
ARG A11YBLICK_COMMIT=""
ARG A11YBLICK_COMMITTED_AT=""
ENV NUXT_PUBLIC_COMMIT=$A11YBLICK_COMMIT NUXT_PUBLIC_COMMITTED_AT=$A11YBLICK_COMMITTED_AT
USER node
# 0.0.0.0 inside the container; compose publishes the port on 127.0.0.1 only.
ENV A11YBLICK_APP_DIR=/app/apps/web NITRO_HOST=0.0.0.0 NITRO_PORT=3000
WORKDIR /app/apps/web
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=4 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", ".output/server/index.mjs"]

FROM base AS worker
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN pnpm --filter @a11yblick/scan-core exec playwright install --with-deps --only-shell chromium \
 && chmod -R a+rX /ms-playwright \
 && rm -rf /var/lib/apt/lists/*
USER node
ENV HOME=/tmp/home
CMD ["node", "apps/worker/src/main.ts"]
