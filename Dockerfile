# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS node-base

FROM node-base AS production-node
RUN install -D /usr/local/bin/node /node-root/usr/local/bin/node \
    && find /node-root -exec touch -h -d @0 {} +

FROM node-base AS dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 make g++ libcairo2-dev libpango1.0-dev libjpeg-dev libgif-dev librsvg2-dev libpixman-1-dev \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json pnpm-lock.yaml .npmrc ./
RUN corepack enable && corepack prepare pnpm@10.33.0 --activate \
    && pnpm install --frozen-lockfile

FROM dependencies AS build
COPY . .
ARG GAME_BUILD_ID=development
ARG RELEASE_CHANNEL=stable
ENV GAME_BUILD_ID=$GAME_BUILD_ID RELEASE_CHANNEL=$RELEASE_CHANNEL
RUN pnpm run build:hosted-frontend \
    && REPLAY_VIEWER_ROOT=/app/viewer-builds pnpm run build:replay-viewer

FROM dependencies AS production-dependencies
# pnpm's local install state contains timestamps and is only used by pnpm.
RUN pnpm prune --prod \
    && rm -f node_modules/.modules.yaml node_modules/.pnpm-workspace-state-v1.json \
    && install -d /dependencies-root/app \
    && mv node_modules /dependencies-root/app/ \
    && chown -hR 1000:1000 /dependencies-root/app/node_modules \
    && find /dependencies-root -exec touch -h -d @0 {} +

# Native PostgreSQL 18 clients match the local database major version.
FROM postgres:18-bookworm@sha256:3725f4e2499eef5134592b3b4ab79a543ed7f8e533b05b5b637af926630f6650 AS production
# Keep these layers before the package install so their snapshots can also be shared.
COPY --link --from=production-node /node-root/ /
COPY --link --from=production-dependencies /dependencies-root/ /
RUN apt-get update && apt-get install -y --no-install-recommends \
    libcairo2 libpango-1.0-0 libpangocairo-1.0-0 libjpeg62-turbo libgif7 librsvg2-2 libpixman-1-0 \
    && rm -rf /var/lib/apt/lists/*
RUN groupadd --gid 1000 node && useradd --uid 1000 --gid node --create-home node
WORKDIR /app
COPY --from=build --chown=node:node /app/dist ./frontend-dist
COPY --from=build --chown=node:node /app/viewer-builds ./viewer-builds
COPY --from=build --chown=node:node /app/public/i18n ./public/i18n
COPY --chown=node:node package.json pnpm-lock.yaml tsconfig*.json ./
COPY --chown=node:node shared/ ./shared/
COPY --chown=node:node server/ ./server/
COPY --chown=node:node scripts/ ./scripts/
ARG GAME_BUILD_ID=development
ARG RELEASE_CHANNEL=stable
ARG FORMAL_IDENTITY_BOUNDARY
RUN mkdir -p data output && chown node:node data output \
    && if [ -n "$FORMAL_IDENTITY_BOUNDARY" ]; then printf '%s %s\n' "$GAME_BUILD_ID" "$FORMAL_IDENTITY_BOUNDARY" > /app/formal-identity-boundary; fi
ENV GAME_BUILD_ID=$GAME_BUILD_ID RELEASE_CHANNEL=$RELEASE_CHANNEL
LABEL org.opencontainers.image.revision=$GAME_BUILD_ID io.open-agricola.release-channel=$RELEASE_CHANNEL
ENV NODE_ENV=production BACKEND_PORT=5175 BACKEND_HOST=0.0.0.0 APP_INSTANCES=1 PG_CLIENT_MODE=local FRONTEND_ROOT=/app/frontend-dist
EXPOSE 5175
HEALTHCHECK --interval=10s --timeout=5s --start-period=60s --retries=6 \
    CMD node -e "fetch('http://127.0.0.1:5175/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
USER node
ENTRYPOINT []
CMD ["node", "--import", "./scripts/typescript-runtime.mjs", "scripts/container-entry.ts"]
