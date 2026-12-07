# syntax=docker/dockerfile:1
FROM node:20-alpine AS base

# Produção: sem devDependencies, sem cache desnecessário
FROM base AS production

WORKDIR /app

# Copiar apenas o necessário para instalar dependências
COPY package.json package-lock.json* ./

# Instalar somente dependências de produção
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

# Copiar código-fonte e arquivos servidos pelo PDV (Zappy Agente)
COPY src/ ./src/
COPY agente/ ./agente/

# Variáveis de build-time (não secretas)
ENV NODE_ENV=production
ENV TZ=America/Sao_Paulo

# Porta padrão do Fly.io; o app já lê process.env.PORT (fly.toml: internal_port 8080)
EXPOSE 8080

# Health check leve (o /saude responde 200 sem banco)
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:${PORT:-8080}/saude || exit 1

# Não rodar como root
USER node

CMD ["node", "src/servidor.js"]
