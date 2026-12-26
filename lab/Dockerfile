FROM node:24-bookworm-slim
WORKDIR /opt/lens/lab
COPY lab/package*.json ./
RUN npm ci --ignore-scripts --no-fund --no-audit --omit=dev
WORKDIR /opt/lens
COPY src/ ./src/
COPY examples/ ./examples/
COPY knowledge/ ./knowledge/
COPY lab/ ./lab/
ENV LAB_CONTAINER=1
USER node
CMD ["node","lab/server.mjs"]
