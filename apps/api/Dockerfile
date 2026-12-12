# Build context: repo root. Runs TypeScript directly via Node 26 type stripping (no build step).
FROM node:26.14.0-alpine
RUN npm install -g pnpm@10.28.0
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY packages/shared/package.json packages/shared/
COPY packages/db/package.json packages/db/
COPY packages/riot/package.json packages/riot/
RUN pnpm install --frozen-lockfile --prod --ignore-scripts --filter @towerdive/api...
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY packages/db packages/db
COPY packages/riot packages/riot
COPY apps/api apps/api
# Deploy bundle: scripts/pull-build-deploy.sh copies /deploy into the server's deploy folder.
COPY docker-compose.prod.yml /deploy/
COPY scripts/pull-build-deploy.sh /deploy/scripts/
ENV NODE_ENV=production
USER node
CMD ["node", "apps/api/src/index.ts"]
