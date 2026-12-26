FROM node:24-alpine AS build
WORKDIR /app
RUN apk add --no-cache openssl

COPY package.json package-lock.json tsconfig.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci
COPY nest-cli.json tsconfig.build.json ./
COPY src ./src
RUN npm run build



FROM build AS migrate
CMD ["npx", "prisma", "migrate", "deploy"]



FROM node:24-alpine AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --omit=peer --ignore-scripts


FROM node:24-alpine AS app
WORKDIR /app
ENV NODE_ENV=production
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
