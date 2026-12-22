# API image for Cloud Run (docs/deploy.md). Built once per commit by the CD and
# promoted unchanged from staging to production. Migrations and the tax-table seed
# run from the workflow, not from this image.

# Same Node as .nvmrc, pinned by digest; Dependabot proposes the updates.
FROM node:26-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214 AS base
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

FROM base AS build
COPY prisma.config.ts ./
COPY prisma ./prisma
RUN pnpm install --frozen-lockfile
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN pnpm build

# Runtime dependencies only, in a clean install. Their install scripts are not
# needed: the Prisma client is generated inside dist/.
FROM base AS deps
RUN pnpm install --frozen-lockfile --prod --ignore-scripts

FROM node:26-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214
ENV NODE_ENV=production
WORKDIR /app
COPY --from=base /app/package.json ./
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
USER node
# Cloud Run sets PORT (8080); the API reads it.
CMD ["node", "dist/main.js"]
