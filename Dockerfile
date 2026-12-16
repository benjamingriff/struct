# The planner API. Railway builds this from the repo root; see docs/deploy.md.
FROM node:24.18.0-alpine
WORKDIR /app
ENV NODE_ENV=production
# Server packages share the app's lockfile. Install scripts are only needed by native app tooling.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
# .dockerignore admits only server code and the shared domain rules, without tests or fixtures.
COPY server server
COPY src/domain src/domain
USER node
EXPOSE 8080
# No ENTRYPOINT, so Railway's pre-deploy command replaces this to run migrations.
CMD ["node", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "server/main.ts", "serve"]
