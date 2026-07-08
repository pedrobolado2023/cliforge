const express = require('express');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const { downloadVideo, getVideoInfo, isSupportedUrl } = require('../services/downloader');

const router = express.Router();

// POST /api/download/info — Get video metadata before download
router.post('/info', async (req, res) => {
  const { url } = req.body;

  if (!url) return res.status(400).json({ error: 'URL é obrigatória' });
  if (!isSupportedUrl(url)) {
    return res.status(400).json({ error: 'URL não suportada. Use YouTube, Vimeo, TikTok, Instagram ou Twitter.' });
  }

  try {
    console.log(`[Download] Getting info for: ${url}`);
    const info = await getVideoInfo(url);
    res.json({ success: true, info });
  } catch (err) {
    console.error('[Download Info Error]', err.message);
    res.status(500).json({ error: `Não foi possível obter informações do vídeo: ${err.message}` });
  }
});

// POST /api/download/start — Download a video from URL
router.post('/start', async (req, res) => {
  const { url } = req.body;

  if (!url) return res.status(400).json({ error: 'URL é obrigatória' });
  if (!isSupportedUrl(url)) {
    return res.status(400).json({ error: 'URL não suportada.' });
  }

  const jobId = uuidv4();
  const uploadDir = path.join(__dirname, '../../uploads');
  const outputBase = path.join(uploadDir, jobId);

  // Respond immediately with jobId
  res.json({
    success: true,
    jobId,
    message: 'Download iniciado!'
  });

  // Download in background and emit progress via Socket.IO
  downloadInBackground(jobId, url, outputBase, uploadDir);
});

async function downloadInBackground(jobId, url, outputBase, uploadDir) {
  function emit(data) {
    if (global.io) global.io.to(`job-${jobId}`).emit('download-progress', data);
    console.log(`[Download ${jobId}] ${data.message}`);
  }

  try {
    emit({ status: 'info', message: 'Obtendo informações do vídeo...', percent: 5 });

    // Get video info first
    const info = await getVideoInfo(url);

    emit({
      status: 'info',
      message: `📺 "${info.title}" — ${formatDuration(info.duration)}`,
      percent: 10,
      videoTitle: info.title,
      duration: info.duration,
      thumbnail: info.thumbnail
    });

    // Check duration limit (3 hours = 10800s)
    if (info.duration > 10800) {
      emit({ status: 'error', message: `Vídeo muito longo: ${formatDuration(info.duration)}. Limite: 3 horas.`, percent: 0 });
      return;
    }

    emit({ status: 'downloading', message: 'Baixando vídeo...', percent: 15 });

    // Download the video
    const finalPath = await downloadVideo(url, outputBase, ({ percent, speed, eta }) => {
      const totalPercent = 15 + Math.round(percent * 0.7); // 15% to 85%
      emit({
        status: 'downloading',
        message: `⬇️ Baixando: ${percent.toFixed(1)}% — ${speed} — ETA: ${eta}`,
        percent: totalPercent
      });
    });

    const fileSize = fs.statSync(finalPath).size;

    // Save job metadata
    const jobMeta = {
      jobId,
      originalName: `${info.title}.mp4`,
      filename: path.basename(finalPath),
      filePath: finalPath,
      fileSize,
      mimeType: 'video/mp4',
      uploadedAt: new Date().toISOString(),
      status: 'uploaded',
      sourceUrl: url,
      videoTitle: info.title,
      videoDuration: info.duration,
      thumbnail: info.thumbnail,
      uploader: info.uploader
    };

    const metaPath = path.join(uploadDir, `${jobId}.json`);
    fs.writeFileSync(metaPath, JSON.stringify(jobMeta, null, 2));

    emit({
      status: 'done',
      message: `✅ Download completo! "${info.title}"`,
      percent: 100,
      jobId,
      videoTitle: info.title,
      fileSize
    });

  } catch (err) {
    console.error(`[Download Error] Job ${jobId}:`, err.message);
    emit({
      status: 'error',
      message: `❌ Erro: ${err.message}`,
      percent: 0
    });
  }
}

function formatDuration(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h}h ${m}m ${s}s`;
  return `${m}m ${s}s`;
}

module.exports = router;
