# Build context: repo root.
FROM node:26.14.0-alpine AS build
RUN npm install -g pnpm@10.28.0
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
COPY packages/ui/package.json packages/ui/
COPY packages/shared/package.json packages/shared/
COPY packages/client/package.json packages/client/
RUN pnpm install --frozen-lockfile --ignore-scripts --filter @towerdive/web...
COPY tsconfig.base.json tsconfig.react.json ./
COPY packages/ui packages/ui
COPY packages/shared packages/shared
COPY packages/client packages/client
COPY apps/web apps/web

RUN pnpm --filter @towerdive/web build

FROM node:26.14.0-alpine
WORKDIR /app
COPY --from=build /app/apps/web/.output .output
ENV NODE_ENV=production PORT=3000
USER node
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
