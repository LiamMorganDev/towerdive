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
RUN pnpm install --frozen-lockfile --prod --ignore-scripts --filter @facecheck/worker...
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY packages/db packages/db
COPY packages/riot packages/riot
COPY apps/worker apps/worker
ENV NODE_ENV=production
USER node
CMD ["node", "apps/worker/src/index.ts"]
