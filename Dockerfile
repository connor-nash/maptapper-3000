FROM node:24-slim AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:24-slim

WORKDIR /app

ENV NODE_ENV=production
ENV NODE_NO_WARNINGS=1

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist
COPY wanted_template.png* ./

VOLUME ["/app/data"]

CMD ["node", "dist/bot.js"]
