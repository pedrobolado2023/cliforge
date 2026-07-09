# ============================================================
# ClipForge AI — Dockerfile para EasyPanel / VPS Linux
# ============================================================

FROM node:20-slim

WORKDIR /app

# 1. Instalar dependências do sistema: FFmpeg, Chromium, yt-dlp
RUN apt-get update && apt-get install -y \
    ffmpeg \
    curl \
    wget \
    gnupg \
    ca-certificates \
    python3 \
    # Dependências do Chromium/Playwright
    libnss3 \
    libnspr4 \
    libatk1.0-0 \
    libatk-bridge2.0-0 \
    libcups2 \
    libdrm2 \
    libdbus-1-3 \
    libxcb1 \
    libxkbcommon0 \
    libx11-6 \
    libxcomposite1 \
    libxdamage1 \
    libxext6 \
    libxfixes3 \
    libxrandr2 \
    libgbm1 \
    libpango-1.0-0 \
    libcairo2 \
    libasound2 \
    libatspi2.0-0 \
    libgtk-3-0 \
    && curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp \
       -o /usr/local/bin/yt-dlp \
    && chmod a+rx /usr/local/bin/yt-dlp \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

# 2. Copiar package.json e instalar dependências Node
COPY package*.json ./
# --ignore-scripts evita que yt-dlp-exec verifique o binário python no build
RUN npm ci --omit=dev --ignore-scripts

# 3. Instalar browsers do Playwright (versão correta para o package instalado)
RUN npx playwright install chromium

# 4. Copiar código da aplicação
COPY . .

# 5. Criar diretórios necessários (serão substituídos por volumes no EasyPanel)
RUN mkdir -p uploads output server/config

# 6. Expor porta
EXPOSE 3000

# 7. Health check
HEALTHCHECK --interval=30s --timeout=15s --start-period=90s --retries=3 \
  CMD curl -f http://localhost:3000/api/health || exit 1

# 8. Iniciar
CMD ["node", "server/server.js"]
