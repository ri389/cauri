# API image. Build from the repository root:
#   docker build -f apps/api/Dockerfile -t cauri-api .
# Starts with dist/hosted.js: creates the restricted role, migrates, then serves.
FROM node:22-slim

ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN corepack enable
WORKDIR /repo

COPY . .
# Only the API and the packages it depends on (not the site nor the mobile app).
RUN pnpm install --frozen-lockfile --filter "@cauri/api..." \
  && pnpm --filter @cauri/api generate \
  && pnpm --filter "@cauri/api..." --sort run build

ENV NODE_ENV=production
WORKDIR /repo/apps/api
EXPOSE 10000
CMD ["node", "dist/hosted.js"]
