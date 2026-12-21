# syntax=docker/dockerfile:1

FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS base
WORKDIR /app
RUN chown node:node /app

# Development & verification sandbox stage (installs & runs strictly as non-root node user)
FROM base AS dev
USER node
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --no-fund
COPY --chown=node:node . .
EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "5173"]

# Production client + server build stage
FROM dev AS builder
RUN npm run build && npm run build:server

# Hardened Node 22 + SQLite API server stage (non-root node user, port 3001)
FROM base AS api
USER root
RUN mkdir -p /data && chown -R node:node /data
USER node
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev --no-fund
COPY --from=builder --chown=node:node /app/dist-server /app/dist-server
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3001/api/health || exit 1
CMD ["node", "dist-server/index.js"]

# Unprivileged static production server stage (non-root UID 101, port 8080)
FROM nginxinc/nginx-unprivileged:1.27-alpine@sha256:65e3e85dbaed8ba248841d9d58a899b6197106c23cb0ff1a132b7bfe0547e4c0 AS prod
USER root
RUN mkdir -p /etc/nginx/snippets && chown -R 101:101 /etc/nginx/snippets
USER 101
COPY --chown=101:101 nginx-security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --chown=101:101 nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder --chown=101:101 /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
CMD ["nginx", "-g", "daemon off;"]

# Playwright E2E browser sandbox stage (Ubuntu + preinstalled Chromium, non-root pwuser)
FROM mcr.microsoft.com/playwright:v1.66.1-noble@sha256:6e51ecafc37cbc4a35e851b5610767561f89e7f0de7d2e91032b74a24f854199 AS e2e
WORKDIR /app
RUN chown pwuser:pwuser /app
USER pwuser
COPY --chown=pwuser:pwuser package.json package-lock.json ./
RUN npm ci --no-fund
COPY --chown=pwuser:pwuser . .
ENV CI=true
CMD ["npm", "run", "test:e2e"]
