# syntax=docker/dockerfile:1
FROM node:24.24.0-bookworm-slim AS base
ENV PNPM_HOME=/opt/pnpm
ENV PATH=${PNPM_HOME}:${PATH}
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/*
RUN npm install --global --allow-scripts=pnpm pnpm@12.29.0
WORKDIR /repo

FROM base AS dependencies
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
COPY packages/ai-harness/package.json packages/ai-harness/
COPY packages/contracts/package.json packages/contracts/
COPY packages/shared/package.json packages/shared/
COPY packages/database/package.json packages/database/
COPY evaluation/package.json evaluation/
RUN --mount=type=cache,id=gatekeeper-pnpm,target=/opt/pnpm/store pnpm install --frozen-lockfile

FROM dependencies AS build-packages
COPY tsconfig.base.json ./
COPY packages packages
RUN pnpm build:packages

FROM build-packages AS build-backend
COPY apps/api apps/api
COPY apps/worker apps/worker
COPY policies policies
RUN pnpm --filter @gatekeeper/api --filter @gatekeeper/worker build

FROM build-packages AS data-import
COPY policies policies
COPY evaluation evaluation
RUN pnpm --filter @gatekeeper/evaluation build
USER node
CMD ["node", "evaluation/dist/import.js"]

FROM build-backend AS migrate
WORKDIR /repo/packages/database
USER node
CMD ["sh", "-ec", "node node_modules/prisma/build/index.js migrate deploy && node dist/seed.js"]

FROM build-backend AS api
USER node
CMD ["node", "apps/api/dist/main.js"]

FROM build-backend AS worker
USER node
CMD ["node", "apps/worker/dist/main.js"]

FROM build-packages AS build-web
COPY apps/web apps/web
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @gatekeeper/web build

FROM node:24.24.0-bookworm-slim AS web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=build-web --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build-web --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
USER node
CMD ["node", "apps/web/server.js"]
