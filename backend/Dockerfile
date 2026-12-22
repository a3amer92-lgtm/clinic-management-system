# syntax=docker/dockerfile:1
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json prisma.platform.config.ts prisma.tenant.config.ts ./
COPY prisma ./prisma
RUN npm run prisma:generate
COPY src ./src
RUN npm run build

# One-shot platform migration runner (has the Prisma CLI, which the runtime image does not need).
FROM build AS migrate
COPY tools/apply-runtime-grants.mjs ./tools/
CMD ["sh", "-c", "npx prisma migrate deploy --config prisma.platform.config.ts && node tools/apply-runtime-grants.mjs"]

FROM build AS prod-deps
RUN npm prune --omit=dev

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
RUN addgroup -S app && adduser -S app -G app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# Tenant migration files are read at runtime by the provisioning worker.
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/prisma.platform.config.ts /app/prisma.tenant.config.ts ./
COPY package.json ./
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --retries=3 CMD wget -qO- http://127.0.0.1:3000/health || exit 1
CMD ["node", "dist/main.js"]
