FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends libreoffice-impress libreoffice-writer libreoffice-draw python3 openssl util-linux fonts-liberation fonts-dejavu fonts-noto-core && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
RUN mkdir -p /data && chown node /data
ENV DATA_DIR=/data NODE_ENV=production
USER node
CMD ["node","server.js"]
