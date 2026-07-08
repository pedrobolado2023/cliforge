const express = require('express');
const { getAuthUrl, getTokensFromCode } = require('../services/youtube');

const router = express.Router();

// GET /auth/youtube — Redirect user to Google OAuth
router.get('/youtube', (req, res) => {
  try {
    const url = getAuthUrl();
    res.redirect(url);
  } catch (err) {
    res.status(500).send(`<h1>Erro</h1><p>${err.message}</p><p>Verifique YOUTUBE_CLIENT_ID e YOUTUBE_CLIENT_SECRET no .env</p>`);
  }
});

// GET /auth/youtube/callback — Google redirects here with code
router.get('/youtube/callback', async (req, res) => {
  const { code, error } = req.query;

  if (error) {
    return res.send(`
      <html><body style="font-family:monospace;background:#0d0d14;color:#f0f0ff;padding:40px">
        <h2>❌ Autorização negada</h2>
        <p>${error}</p>
      </body></html>
    `);
  }

  if (!code) {
    return res.status(400).send('Código de autorização ausente');
  }

  try {
    const tokens = await getTokensFromCode(code);

    const refreshToken = tokens.refresh_token;

    res.send(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>YouTube OAuth — ClipForge AI</title>
        <style>
          * { box-sizing: border-box; margin: 0; padding: 0; }
          body { font-family: 'Inter', sans-serif; background: #050508; color: #f0f0ff; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px; }
          .card { background: #111118; border: 1px solid rgba(255,255,255,0.08); border-radius: 20px; padding: 48px; max-width: 600px; width: 100%; }
          h1 { font-size: 28px; margin-bottom: 8px; }
          .success { color: #22c55e; }
          p { color: #9090b0; margin-bottom: 24px; }
          .token-box { background: #1a1a24; border: 1px solid rgba(124,58,237,0.3); border-radius: 12px; padding: 20px; margin-bottom: 24px; }
          .token-label { font-size: 12px; color: #9090b0; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px; }
          .token-value { font-family: monospace; font-size: 13px; color: #06b6d4; word-break: break-all; }
          .instruction { background: rgba(245,158,11,0.08); border: 1px solid rgba(245,158,11,0.2); border-radius: 12px; padding: 20px; }
          .instruction h3 { color: #f59e0b; margin-bottom: 12px; }
          .instruction code { background: #0d0d14; padding: 2px 6px; border-radius: 4px; font-size: 12px; color: #a855f7; }
          .step { margin-bottom: 8px; font-size: 14px; }
          a { display: inline-block; margin-top: 24px; padding: 12px 24px; background: linear-gradient(135deg, #7c3aed, #06b6d4); border-radius: 12px; color: #fff; text-decoration: none; font-weight: 600; }
        </style>
      </head>
      <body>
        <div class="card">
          <h1>✅ <span class="success">Autorização concluída!</span></h1>
          <p>YouTube conectado com sucesso ao ClipForge AI.</p>

          <div class="token-box">
            <div class="token-label">🔑 Refresh Token (copie este valor)</div>
            <div class="token-value">${refreshToken || 'Token não retornado — tente novamente'}</div>
          </div>

          <div class="instruction">
            <h3>📝 Próximo passo</h3>
            <div class="step">1. Abra o arquivo <code>.env</code> do projeto</div>
            <div class="step">2. Substitua a linha:</div>
            <div class="token-box" style="margin: 8px 0">
              <div class="token-value">YOUTUBE_REFRESH_TOKEN=${refreshToken || 'TOKEN_AQUI'}</div>
            </div>
            <div class="step">3. Salve o arquivo e reinicie o servidor</div>
          </div>

          <a href="/">← Voltar ao ClipForge AI</a>
        </div>
      </body>
      </html>
    `);
  } catch (err) {
    res.status(500).send(`
      <html><body style="font-family:monospace;background:#0d0d14;color:#f0f0ff;padding:40px">
        <h2>❌ Erro ao obter tokens</h2>
        <pre style="color:#ef4444">${err.message}</pre>
      </body></html>
    `);
  }
});

module.exports = router;
