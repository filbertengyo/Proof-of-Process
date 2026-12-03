# syntax=docker/dockerfile:1

FROM node:lts-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

FROM nginx:alpine

RUN mkdir /config && \
    ln -s /config /usr/share/nginx/html/config

COPY <<'CONF' /etc/nginx/conf.d/default.conf
server {
    listen 80;
    root /usr/share/nginx/html;
    location / {
        try_files $uri $uri/ /index.html;
    }
    location /config/ {
        try_files $uri =404;
    }
}
CONF

COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
