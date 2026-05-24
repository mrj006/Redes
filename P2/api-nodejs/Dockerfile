# Stage 1: instalar solo dependencias de producción
FROM node:20-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --only=production

# Stage 2: imagen final liviana
FROM node:20-alpine AS runtime
WORKDIR /app

COPY --from=builder /app/node_modules ./node_modules
COPY src ./src
COPY server.js ./
COPY api ./api

EXPOSE 3000
CMD ["node", "server.js"]
