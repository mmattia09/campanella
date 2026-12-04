# syntax=docker/dockerfile:1.7

# Dependencies and the Next.js build run on the build machine's own platform:
# the standalone output is plain JavaScript (node:sqlite is built into Node,
# sharp is excluded), so one build serves both amd64 and arm64. Only the small
# runtime stage is assembled per target platform.
ARG NODE_VERSION=24
# Must match the Alpine release node:${NODE_VERSION}-alpine is built on (musl/libstdc++ ABI).
ARG ALPINE_VERSION=3.24

FROM --platform=$BUILDPLATFORM node:${NODE_VERSION}-alpine${ALPINE_VERSION} AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    NEXT_TELEMETRY_DISABLED=1
RUN npm install -g pnpm@12.23.0 --silent
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm config set store-dir /pnpm/store && \
    pnpm install --frozen-lockfile

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm build

# Just the Node binary for the target platform, without debug symbols
# (~13 MB less). npm, yarn and corepack from the official image stay behind.
FROM node:${NODE_VERSION}-alpine${ALPINE_VERSION} AS node
RUN apk add --no-cache binutils && strip /usr/local/bin/node

# Runtime: bare Alpine + the C++ runtime Node links against + node + the app.
# No tzdata: Node's bundled ICU resolves Europe/Rome on its own.
FROM alpine:${ALPINE_VERSION} AS runner
ARG APP_VERSION=dev
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    TZ=Europe/Rome \
    DATABASE_PATH=/data/campanella.db \
    APP_VERSION=${APP_VERSION}
RUN apk add --no-cache libstdc++ \
 && addgroup -S -g 1001 campanella \
 && adduser -S -u 1001 -G campanella campanella \
 && mkdir -p /data \
 && chown campanella:campanella /data
COPY --from=node /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY --from=build --chown=campanella:campanella /app/.next/standalone ./
COPY --from=build --chown=campanella:campanella /app/.next/static ./.next/static
COPY --from=build --chown=campanella:campanella /app/public ./public
USER campanella
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health >/dev/null || exit 1
CMD ["node", "server.js"]
