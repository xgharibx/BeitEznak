# syntax=docker/dockerfile:1.7
# ============================================================================
# Project VEIL — Production Multi-Stage Dockerfile (Zero-PII Split-Brain OS)
#   Stage 1: Build React + Vite SPA (`app/client`)
#   Stage 2: Compile TypeScript API server & prune devDependencies (`app/server`)
#   Stage 3: Hardened non-root Node 24 slim runtime serving API + SPA on :4000
# ============================================================================

# ----------------------------------------------------------------------------
# Stage 1: Client SPA Builder
# ----------------------------------------------------------------------------
FROM node:24-slim AS client-builder

WORKDIR /build/client

COPY app/client/package.json app/client/package-lock.json ./
RUN npm ci

COPY app/client/ ./
RUN npm run build

# ----------------------------------------------------------------------------
# Stage 2: Server TypeScript Builder
# ----------------------------------------------------------------------------
FROM node:24-slim AS server-builder

WORKDIR /build/server

COPY app/server/package.json app/server/package-lock.json ./
RUN npm ci

COPY app/server/ ./
RUN npm run build && npm prune --omit=dev

# ----------------------------------------------------------------------------
# Stage 3: Minimal Hardened Production Runtime (Non-Root `node` User)
# ----------------------------------------------------------------------------
FROM node:24-slim AS runtime

LABEL org.opencontainers.image.title="Project VEIL" \
      org.opencontainers.image.description="Anonymous-First, Intent-Verified Real Estate Brokerage OS (Split-Brain Zero-PII Runtime)" \
      org.opencontainers.image.vendor="Project VEIL"

WORKDIR /app

# Copy production server bundle and pruned node_modules
COPY --from=server-builder --chown=node:node /build/server/package.json /app/server/package.json
COPY --from=server-builder --chown=node:node /build/server/node_modules /app/server/node_modules
COPY --from=server-builder --chown=node:node /build/server/dist /app/server/dist

# Copy compiled React/Vite static assets for unified SERVE_CLIENT=true hosting
COPY --from=client-builder --chown=node:node /build/client/dist /app/client/dist

# Provision persistent /app/data volume mount point and symlink /app/server/data -> /app/data
# so both DATA_DIR=/app/data and relative ../data paths resolve cleanly to the mounted volume.
RUN mkdir -p /app/data \
  && ln -s /app/data /app/server/data \
  && chown -R node:node /app \
  && chmod 750 /app/data

ENV NODE_ENV=production \
    SERVE_CLIENT=true \
    PORT=4000 \
    DATA_DIR=/app/data \
    CLIENT_DIST_DIR=/app/client/dist

VOLUME ["/app/data"]

EXPOSE 4000

USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:4000/api/health').then((r) => { if (!r.ok) process.exit(1); }).catch(() => process.exit(1));"]

CMD ["node", "server/dist/index.js"]
