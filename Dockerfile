# the wallet button of the year badge, built apart: its tools do not go into the image that runs
FROM node:22-alpine AS wallet
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm clean-install --ignore-scripts
COPY scripts ./scripts
COPY web ./web
COPY public ./public
RUN npm run build

FROM node:22-alpine
# fonts for the share cards: Inter, and WenQuanYi Zen Hei for Chinese
RUN apk add --no-cache font-inter font-wqy-zenhei
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm clean-install --omit=dev
COPY *.mjs ./
COPY public ./public
COPY --from=wallet /app/public/wallet.js /app/public/year-badge.js ./public/
# Space Grotesk and JetBrains Mono for the share cards (SIL Open Font License, texts beside them)
COPY fonts ./fonts
# the platform mounts a volume at /app/data; owned by node so the server can write its state there
RUN mkdir -p /app/data && chown node:node /app/data
ENV PORT=8080 DATA_DIR=/app/data
EXPOSE 8080
USER node
CMD ["node", "server.mjs"]
