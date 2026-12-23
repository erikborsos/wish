FROM node:24-bookworm-slim AS builder
WORKDIR /app
COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --ignore-scripts; else npm install --ignore-scripts; fi
COPY scripts/bundle-icon.mjs ./scripts/
COPY src ./src
COPY static ./static
COPY tests/login.mjs tests/wish-hooks.mjs ./tests/
COPY tsconfig.json vite.config.ts ./
RUN npm run check && npm test && npm run build && test -f build/index.js

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 WISH_DB_PATH=/data/wishes.sqlite
RUN mkdir -p /data && chown node:node /data
COPY --from=builder /app/build ./build
COPY package.json LICENSE ./
USER node
RUN set -eu; \
    dir="$(mktemp -d /data/probe.XXXXXX)"; \
    WISH_DB_PATH="$dir/test.sqlite" node build/index.js & pid=$!; \
    trap 'kill "$pid" 2>/dev/null || true; rm -rf "$dir"' EXIT; \
    node --input-type=module -e "import { setTimeout } from 'node:timers/promises'; \
      for (let i=0; i<40; i++) { \
        const r = await fetch('http://127.0.0.1:3000/health/ready', {signal:AbortSignal.timeout(1000)}).catch(()=>null); \
        if (r?.ok && (await r.json()).database === 'ok') process.exit(0); \
        await setTimeout(250); \
      } process.exit(1)"; \
    test -f "$dir/test.sqlite"
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "build/index.js"]
