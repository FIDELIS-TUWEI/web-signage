# syntax=docker/dockerfile:1.7
# CMS + API as a standalone Node server (AWS Lightsail containers, ECS, any Docker host).
# Build from the repository root:
#   docker build -f apps/admin/Dockerfile -t pulse-cms \
#     --build-arg NEXT_PUBLIC_SENTRY_DSN=... .
# Runtime configuration comes from environment variables (see apps/admin/.env.example).

ARG NODE_VERSION=22.12.0

FROM node:${NODE_VERSION}-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /repo

# ── Dependencies (cached until a manifest or the lockfile changes) ───────────
FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/admin/package.json apps/admin/
COPY apps/player/package.json apps/player/
COPY packages/shared/package.json packages/shared/
COPY packages/ui-tokens/package.json packages/ui-tokens/
COPY packages/player-ui/package.json packages/player-ui/
COPY tooling/tsconfig/package.json tooling/tsconfig/
COPY tooling/eslint/package.json tooling/eslint/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter "@pulse/admin..." --config.ignore-scripts=true

# ── Build ────────────────────────────────────────────────────────────────────
FROM deps AS build
COPY . .
# Inlined into the browser bundle, so they must be known at build time.
ARG NEXT_PUBLIC_SENTRY_DSN=""
ARG NEXT_PUBLIC_SENTRY_ENVIRONMENT="production"
ENV NEXT_OUTPUT=standalone \
    NEXT_PUBLIC_SENTRY_DSN=$NEXT_PUBLIC_SENTRY_DSN \
    NEXT_PUBLIC_SENTRY_ENVIRONMENT=$NEXT_PUBLIC_SENTRY_ENVIRONMENT
# Source maps upload only when the token secret is provided:
#   docker build --secret id=sentry,env=SENTRY_AUTH_TOKEN ...
RUN --mount=type=secret,id=sentry,required=false \
    if [ -f /run/secrets/sentry ]; then export SENTRY_AUTH_TOKEN="$(cat /run/secrets/sentry)"; fi; \
    pnpm --filter @pulse/admin build

# ── Runtime: only the traced server files, non-root ──────────────────────────
FROM node:${NODE_VERSION}-alpine AS runner
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
RUN addgroup -S -g 1001 pulse && adduser -S -u 1001 -G pulse pulse
COPY --from=build --chown=pulse:pulse /repo/apps/admin/.next/standalone ./
COPY --from=build --chown=pulse:pulse /repo/apps/admin/.next/static ./apps/admin/.next/static
USER pulse
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health > /dev/null || exit 1
CMD ["node", "apps/admin/server.js"]
