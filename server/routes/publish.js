const express = require('express');
const path = require('path');
const fs = require('fs');

const youtubeService = require('../services/youtube');
const instagramService = require('../services/instagram');
const tiktokService = require('../services/tiktok');

const router = express.Router();

// POST /api/publish/youtube — Publish clip to YouTube
router.post('/youtube', async (req, res) => {
  const { jobId, clipIndex } = req.body;

  try {
    const meta = getJobMeta(jobId);
    const clip = getClip(meta, clipIndex);
    const videoPath = path.join(__dirname, '../..', clip.videoPath);

    if (!fs.existsSync(videoPath)) {
      return res.status(404).json({ error: 'Arquivo de vídeo não encontrado' });
    }

    const result = await youtubeService.uploadShort(
      videoPath,
      clip.metadata.title,
      clip.metadata.description,
      clip.metadata.hashtags
    );

    // Save publish info
    clip.published = clip.published || {};
    clip.published.youtube = {
      videoId: result.videoId,
      url: result.url,
      publishedAt: new Date().toISOString()
    };
    saveJobMeta(jobId, meta);

    res.json({ success: true, ...result });
  } catch (err) {
    console.error('[Publish YouTube Error]', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/publish/instagram — Publish clip to Instagram Reels
router.post('/instagram', async (req, res) => {
  const { jobId, clipIndex, videoUrl } = req.body;

  try {
    const meta = getJobMeta(jobId);
    const clip = getClip(meta, clipIndex);

    // Instagram requires a public URL for the video
    if (!videoUrl) {
      return res.status(400).json({
        error: 'videoUrl público é necessário para o Instagram. Use um servidor público ou ngrok.'
      });
    }

    const result = await instagramService.publishReel(
      videoUrl,
      clip.metadata.title + '\n\n' + clip.metadata.description + '\n\n' + clip.metadata.hashtags.map(h => `#${h}`).join(' ')
    );

    // Save publish info
    clip.published = clip.published || {};
    clip.published.instagram = {
      mediaId: result.mediaId,
      publishedAt: new Date().toISOString()
    };
    saveJobMeta(jobId, meta);

    res.json({ success: true, ...result });
  } catch (err) {
    console.error('[Publish Instagram Error]', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/publish/tiktok — Publish clip to TikTok Studio using cookies
router.post('/tiktok', async (req, res) => {
  const { jobId, clipIndex } = req.body;

  try {
    const meta = getJobMeta(jobId);
    const clip = getClip(meta, clipIndex);
    const videoPath = path.join(__dirname, '../..', clip.videoPath);

    if (!fs.existsSync(videoPath)) {
      return res.status(404).json({ error: 'Arquivo de vídeo não encontrado' });
    }

    const result = await tiktokService.publishVideo(
      videoPath,
      clip.metadata.title,
      clip.metadata.description,
      clip.metadata.hashtags
    );

    // Save publish info
    clip.published = clip.published || {};
    clip.published.tiktok = {
      publishedAt: new Date().toISOString()
    };
    saveJobMeta(jobId, meta);

    res.json({ success: true, ...result });
  } catch (err) {
    console.error('[Publish TikTok Error]', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/publish/all — Publish to all platforms
router.post('/all', async (req, res) => {
  const { jobId, clipIndex, videoUrl } = req.body;

  try {
    const meta = getJobMeta(jobId);
    const clip = getClip(meta, clipIndex);
    const videoPath = path.join(__dirname, '../..', clip.videoPath);

    const results = {};

    // YouTube
    try {
      const ytResult = await youtubeService.uploadShort(
        videoPath,
        clip.metadata.title,
        clip.metadata.description,
        clip.metadata.hashtags
      );
      results.youtube = { success: true, ...ytResult };
      clip.published = clip.published || {};
      clip.published.youtube = {
        videoId: ytResult.videoId,
        url: ytResult.url,
        publishedAt: new Date().toISOString()
      };
    } catch (ytErr) {
      results.youtube = { success: false, error: ytErr.message };
    }

    // Instagram (requires public URL)
    if (videoUrl) {
      try {
        const igResult = await instagramService.publishReel(
          videoUrl,
          clip.metadata.title + '\n\n' + clip.metadata.description + '\n\n' +
          clip.metadata.hashtags.map(h => `#${h}`).join(' ')
        );
        results.instagram = { success: true, ...igResult };
        clip.published = clip.published || {};
        clip.published.instagram = {
          mediaId: igResult.mediaId,
          publishedAt: new Date().toISOString()
        };
      } catch (igErr) {
        results.instagram = { success: false, error: igErr.message };
      }
    }

    // TikTok
    try {
      const ttResult = await tiktokService.publishVideo(
        videoPath,
        clip.metadata.title,
        clip.metadata.description,
        clip.metadata.hashtags
      );
      results.tiktok = { success: true, ...ttResult };
      clip.published = clip.published || {};
      clip.published.tiktok = {
        publishedAt: new Date().toISOString()
      };
    } catch (ttErr) {
      results.tiktok = { success: false, error: ttErr.message };
    }

    saveJobMeta(jobId, meta);
    res.json({ success: true, results });

  } catch (err) {
    console.error('[Publish All Error]', err);
    res.status(500).json({ error: err.message });
  }
});

// Helpers
function getJobMeta(jobId) {
  const metaPath = path.join(__dirname, '../../uploads', `${jobId}.json`);
  if (!fs.existsSync(metaPath)) throw new Error('Job não encontrado');
  return JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
}

function getClip(meta, clipIndex) {
  const idx = parseInt(clipIndex) - 1;
  if (!meta.clips || !meta.clips[idx]) throw new Error('Clipe não encontrado');
  return meta.clips[idx];
}

function saveJobMeta(jobId, meta) {
  const metaPath = path.join(__dirname, '../../uploads', `${jobId}.json`);
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
}

module.exports = router;
