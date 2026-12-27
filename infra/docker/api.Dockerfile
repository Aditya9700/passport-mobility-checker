FROM node:22-alpine AS dependencies
WORKDIR /app/apps/api
COPY apps/api/package*.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:22-alpine AS base
WORKDIR /app/apps/api
ENV NODE_ENV=production
COPY --from=dependencies /app/apps/api/node_modules ./node_modules
COPY apps/api/package.json apps/api/api.ts apps/api/server.ts ./
COPY apps/api/slug.ts apps/api/public.ts ./
COPY apps/web/index.html ../web/
COPY apps/web/assets/metadata.json ../web/assets/
COPY apps/api/route.ts apps/api/admin.ts apps/api/editor.ts ./
COPY apps/api/updates.ts apps/api/worker.ts ./
COPY apps/api/admin ./admin
USER node
CMD ["node", "server.ts"]

FROM base AS migration
COPY apps/api/cli.ts apps/api/archive.ts apps/api/database.ts ./
COPY apps/api/migrations ./migrations

FROM migration AS importer
COPY apps/web/assets/matrix.csv apps/web/assets/metadata.json apps/web/assets/LICENSE-dataset /app/apps/web/assets/

FROM base AS api
