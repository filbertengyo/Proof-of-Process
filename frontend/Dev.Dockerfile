# syntax=docker/dockerfile:1

FROM node:lts-alpine
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci && chmod -R 777 node_modules

EXPOSE 3000
CMD [ "npm", "run", "dev", "--", "--host" ]
