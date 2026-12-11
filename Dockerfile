FROM node:24-slim AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json vite.config.ts ./
COPY src ./src
COPY web ./web
RUN npm run build

FROM node:24-slim

WORKDIR /app

ENV NODE_ENV=production
ENV NODE_NO_WARNINGS=1

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist
COPY wanted_template.png* ./

EXPOSE 8080
VOLUME ["/app/data"]

CMD ["node", "dist/bot.js"]
