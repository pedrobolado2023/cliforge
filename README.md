# ClipForge AI 🎬

Plataforma de cortes inteligentes de vídeo com IA — alternativa open-source ao OpusClip.

## ✨ Funcionalidades

- 📤 Upload de vídeos de **até 3 horas** (MP4, MOV, AVI, MKV, WEBM)
- 🎤 Transcrição ultra-rápida com **Groq Whisper**
- 🧠 Identificação dos melhores momentos com **Groq LLaMA 3**
- ✂️ Cortes de **15 segundos até 15 minutos** (você escolhe)
- 📱 Conversão automática para **9:16** (Shorts/Reels)
- 💬 **5 estilos de legenda** animados (Default, TikTok, Minimal, Neon, Fire)
- 🤖 **Título, descrição e hashtags** gerados por IA
- 🚀 Publicação automática no **YouTube Shorts** e **Instagram Reels**

---

## 🚀 Instalação

### Pré-requisitos

1. **Node.js** (v18+): https://nodejs.org
2. **FFmpeg** (obrigatório para processar vídeos):
   - Windows: https://ffmpeg.org/download.html
   - Baixe a versão completa, extraia e adicione ao PATH
   - Ou configure o caminho no `.env`: `FFMPEG_PATH=C:\ffmpeg\bin\ffmpeg.exe`
3. **Conta Groq** (gratuita): https://console.groq.com

### Passos

```bash
# 1. Entre na pasta do projeto
cd clipforge-ai

# 2. Instale as dependências
npm install

# 3. Configure as variáveis de ambiente
copy .env.example .env
# Edite o .env com suas credenciais

# 4. Inicie o servidor
npm run dev
```

Acesse: **http://localhost:3000**

---

## 🔑 Configuração de APIs

### 1. Groq API Key (obrigatório)
1. Acesse https://console.groq.com
2. Crie uma conta gratuita
3. Vá em API Keys → Create API Key
4. Cole em `GROQ_API_KEY=` no `.env`

### 2. YouTube Data API (para publicação)
1. Acesse https://console.cloud.google.com
2. Crie um projeto
3. Ative "YouTube Data API v3"
4. Crie credenciais OAuth 2.0 (Desktop App)
5. Baixe o `client_secret.json`
6. Configure `YOUTUBE_CLIENT_ID` e `YOUTUBE_CLIENT_SECRET`
7. Para obter o Refresh Token, use o OAuth Playground: https://developers.google.com/oauthplayground

### 3. Instagram Graph API (para publicação)
1. Acesse https://developers.facebook.com
2. Crie um App (Business)
3. Adicione o produto "Instagram Graph API"
4. Configure permissão `instagram_content_publish`
5. Obtenha `INSTAGRAM_ACCESS_TOKEN` e `INSTAGRAM_USER_ID`
6. **Nota:** Requer conta Instagram Business e vídeo em URL pública

---

## 📁 Estrutura do Projeto

```
clipforge-ai/
├── server/
│   ├── server.js          # Express + Socket.IO
│   ├── routes/            # API endpoints
│   └── services/          # Integração com APIs
├── public/                # Frontend (HTML/CSS/JS)
├── uploads/               # Vídeos enviados (temporário)
├── output/                # Clips processados
└── .env                   # Credenciais
```

---

## 🎬 Como Usar

1. **Acesse** http://localhost:3000
2. **Arraste** um vídeo ou clique em "Selecionar Vídeo"
3. **Configure**:
   - Duração dos clips (15s a 15min)
   - Número de clips (3, 5, 8 ou 10)
   - Estilo de legenda
   - Idioma do vídeo
4. **Clique** "Iniciar Processamento com IA"
5. **Aguarde** (progresso em tempo real via Socket.IO)
6. **Revise** os clips gerados e edite os metadados
7. **Publique** no YouTube Shorts ou Instagram Reels

---

## ⚡ Stack Tecnológica

| Tecnologia | Uso |
|---|---|
| **Groq Whisper** | Transcrição de áudio |
| **Groq LLaMA 3.3 70B** | Análise e metadados |
| **FFmpeg** | Processamento de vídeo |
| **Express + Socket.IO** | Backend + Tempo real |
| **YouTube Data API v3** | Upload Shorts |
| **Instagram Graph API** | Publicação Reels |

---

## 🐛 Troubleshooting

**FFmpeg não encontrado:**
```
FFMPEG_PATH=C:\caminho\para\ffmpeg.exe
FFPROBE_PATH=C:\caminho\para\ffprobe.exe
```

**Groq API erro 413 (arquivo muito grande):**
O áudio é automaticamente dividido em chunks de 10 minutos. Se ainda houver erro, verifique se o áudio foi extraído corretamente.

**Instagram: "Container not ready":**
O Instagram pode levar até 5 minutos para processar o vídeo. A plataforma faz polling automático a cada 5 segundos.

---

## 📄 Licença

MIT License — Use, modifique e distribua livremente.
