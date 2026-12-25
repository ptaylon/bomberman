# Um container só: serve o jogo e o multiplayer na mesma porta.
FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/client/package.json apps/client/
RUN npm ci
COPY . .
RUN npm run build -w @estopim/client
ENV PORT=2567
EXPOSE 2567
CMD ["npm", "start"]
