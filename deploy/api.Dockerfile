# DEAD AIR API (Bun + Hono). Build from the repo root:
#   docker build -f deploy/api.Dockerfile -t dead-air-api .
# The same image serves three roles (see deploy/do-app.yaml):
#   run command      bun run start                 (default CMD)
#   release step     bun run db:deploy             (prisma migrate deploy)
#   cleanup job      bun run cleanup               (expired-session cleanup)
FROM oven/bun:1.3.13 AS app
WORKDIR /app

# Manifests first so the dependency layer is cached until a package.json or the lockfile changes.
COPY package.json bun.lock ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
# --ignore-scripts: the root `postinstall` runs `prisma generate`, which needs prisma/schema.prisma,
# not yet copied. Dev dependencies stay installed because the Prisma CLI (generate + migrate deploy)
# is one. NODE_ENV is set to production only after install for the same reason.
RUN bun install --frozen-lockfile --ignore-scripts

COPY tsconfig.base.json prisma.config.ts ./
COPY prisma prisma
COPY packages packages
COPY apps/api apps/api
COPY scripts scripts
# Generates the Prisma client into apps/api/generated. DATABASE_URL is not needed to generate.
RUN bun run db:generate

ENV NODE_ENV=production
ENV PORT=3001
RUN chown -R bun:bun /app
USER bun
EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD bun -e "const r = await fetch('http://127.0.0.1:' + (process.env.PORT ?? 3001) + '/v1/health'); process.exit(r.ok ? 0 : 1)"

CMD ["bun", "run", "start"]
