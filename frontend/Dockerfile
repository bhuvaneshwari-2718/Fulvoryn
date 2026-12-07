FROM nginx:1.28-alpine
COPY infrastructure/nginx.conf /etc/nginx/conf.d/default.conf
COPY --chmod=755 frontend/dist /usr/share/nginx/html
