FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY verifier/package.json verifier/
RUN npm ci --workspace shared --workspace verifier --include-workspace-root=false
COPY shared shared
COPY verifier verifier
EXPOSE 4001
CMD ["npx", "tsx", "verifier/src/server.ts"]
