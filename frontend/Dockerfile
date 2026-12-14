# syntax=docker/dockerfile:1

FROM node:lts-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

FROM nginx:alpine

COPY <<'CONF' /etc/nginx/conf.d/default.conf
server {
    listen 80;
    root /usr/share/nginx/html;
    location / {
        try_files $uri $uri/ /index.html;
    }
    location = /env.json {
        add_header Cache-Control "no-store";
        try_files $uri =404;
    }
    location /plugins/ {
        add_header Cache-Control "no-cache";
        try_files $uri =404;
    }
}
CONF

COPY --from=build /app/dist /usr/share/nginx/html
RUN mkdir /plugins && rm -rf /usr/share/nginx/html/plugins && ln -s /plugins /usr/share/nginx/html/plugins
VOLUME /plugins
COPY --chmod=755 scripts/generate-env-json.sh /docker-entrypoint.d/40-generate-env-json.sh
EXPOSE 80
