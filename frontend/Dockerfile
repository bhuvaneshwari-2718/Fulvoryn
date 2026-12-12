FROM node:24.22.3-alpine AS build
WORKDIR /app
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/index.html frontend/tsconfig.json frontend/vite.config.ts ./
COPY frontend/src ./src
COPY frontend/public ./public
RUN npm run build

FROM nginx:1.28-alpine AS runtime
COPY infrastructure/nginx.conf /etc/nginx/conf.d/default.conf

FROM runtime AS prebuilt
COPY --chmod=755 frontend/dist /usr/share/nginx/html

FROM runtime AS bundled
COPY --from=build /app/dist /usr/share/nginx/html
