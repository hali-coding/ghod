# Builds the one-file page, then serves it with nginx. Used by compose.yaml.

# Keep the Node version the same as in mise.toml.
FROM node:26.15.1-alpine AS build
WORKDIR /repo/app
COPY app/package.json app/package-lock.json ./
RUN npm ci
COPY app ./
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.31.7-alpine
COPY --chmod=644 docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/dist/index.html /usr/share/nginx/html/index.html
