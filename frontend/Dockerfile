# Stage 1: build the static bundle
FROM node:22-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# Stage 2: nginx serves the bundle, terminates HTTPS and proxies /ws and /health
FROM nginx:1.31-alpine AS runner

# openssl generates the self-signed fallback certificate at startup
RUN apk add --no-cache openssl

COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY nginx/security-headers.conf nginx/proxy-headers.conf /etc/nginx/snippets/
COPY --chmod=755 nginx/40-tls-certificate.sh /docker-entrypoint.d/
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80 443
