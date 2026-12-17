# Single-origin production image: Express 5 serves the API and the built SPA.
# Public client config is baked in at build time (Vite inlines VITE_*), so
# pass it as build args; server secrets are runtime env only, never args.
#
#   docker build -t hw3-chat \
#     --build-arg VITE_FIREBASE_API_KEY=... --build-arg VITE_FIREBASE_AUTH_DOMAIN=... \
#     --build-arg VITE_FIREBASE_PROJECT_ID=... --build-arg VITE_FIREBASE_APP_ID=... \
#     --build-arg VITE_PUSHER_KEY=... --build-arg VITE_PUSHER_CLUSTER=... .
#   docker run -p 8080:8080 --env-file server/.env hw3-chat

FROM node:22-alpine AS client
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html vite.config.js ./
COPY public ./public
COPY src ./src
ARG VITE_FIREBASE_API_KEY
ARG VITE_FIREBASE_AUTH_DOMAIN
ARG VITE_FIREBASE_PROJECT_ID
ARG VITE_FIREBASE_APP_ID
ARG VITE_PUSHER_KEY
ARG VITE_PUSHER_CLUSTER
RUN npm run build

FROM node:22-alpine
ENV NODE_ENV=production SERVE_CLIENT=true PORT=8080
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY server/src ./src
COPY --from=client /app/dist /app/dist
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:8080/api/v2/health || exit 1
CMD ["node", "src/server.js"]
