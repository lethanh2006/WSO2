# Build một web Next.js của nrapp (nrapp-user-web hoặc nrapp-admin-web) mà KHÔNG sửa repo web:
# mã nguồn đi vào qua "named context" tên `app` (compose.yaml: additional_contexts), Dockerfile
# này nằm trong lab. Chỉ COPY đúng các thư mục cần build nên node_modules, .next, .env.local của
# máy dev không bị gửi vào image.
ARG NODE_VERSION=22-alpine

FROM node:${NODE_VERSION} AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=app package.json package-lock.json ./
RUN --mount=type=cache,id=nrapp-web-npm-cache,target=/root/.npm,sharing=shared \
    npm ci --no-audit --no-fund
COPY --from=app next.config.ts next-env.d.ts tsconfig.json ./
COPY --from=app app ./app
COPY --from=app components ./components
COPY --from=app lib ./lib
COPY --from=app public ./public
# next/font/google tải phông Inter lúc build, nên bước này cần Internet.
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:${NODE_VERSION} AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/package.json /app/next.config.ts ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/.next ./.next
USER node
EXPOSE 3000
# NRAPP_API_URL đọc lúc chạy (phía server của Next.js), nên một image dùng được cho mọi môi trường.
CMD ["node_modules/.bin/next", "start", "-H", "0.0.0.0", "-p", "3000"]
