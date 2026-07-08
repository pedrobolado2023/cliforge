const express = require('express');
const path = require('path');
const fs = require('fs');

const router = express.Router();

// GET /api/clips/:jobId — Get all clips for a job
router.get('/:jobId', (req, res) => {
  const metaPath = path.join(__dirname, '../../uploads', `${req.params.jobId}.json`);
  if (!fs.existsSync(metaPath)) {
    return res.status(404).json({ error: 'Job não encontrado' });
  }
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
  res.json({
    jobId: meta.jobId,
    originalName: meta.originalName,
    status: meta.status,
    clips: meta.clips || [],
    videoInfo: meta.videoInfo
  });
});

// GET /api/clips — List all jobs
router.get('/', (req, res) => {
  const uploadsDir = path.join(__dirname, '../../uploads');
  const jobs = [];

  const files = fs.readdirSync(uploadsDir).filter(f => f.endsWith('.json'));
  for (const file of files) {
    const meta = JSON.parse(fs.readFileSync(path.join(uploadsDir, file), 'utf-8'));
    jobs.push({
      jobId: meta.jobId,
      originalName: meta.originalName,
      status: meta.status,
      uploadedAt: meta.uploadedAt,
      completedAt: meta.completedAt,
      clipCount: meta.clips ? meta.clips.length : 0
    });
  }

  // Sort by newest first
  jobs.sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
  res.json(jobs);
});

// DELETE /api/clips/:jobId — Delete a job and all its files
router.delete('/:jobId', (req, res) => {
  const jobId = req.params.jobId;
  const metaPath = path.join(__dirname, '../../uploads', `${jobId}.json`);

  if (!fs.existsSync(metaPath)) {
    return res.status(404).json({ error: 'Job não encontrado' });
  }

  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));

  // Delete original video
  if (fs.existsSync(meta.filePath)) fs.unlinkSync(meta.filePath);

  // Delete output folder
  const outputDir = path.join(__dirname, '../../output', jobId);
  if (fs.existsSync(outputDir)) fs.rmSync(outputDir, { recursive: true });

  // Delete meta file
  fs.unlinkSync(metaPath);

  res.json({ success: true, message: 'Job deletado com sucesso' });
});

// PUT /api/clips/:jobId/:clipIndex/metadata — Update clip metadata
router.put('/:jobId/:clipIndex/metadata', (req, res) => {
  const { jobId, clipIndex } = req.params;
  const { title, description, hashtags } = req.body;

  const metaPath = path.join(__dirname, '../../uploads', `${jobId}.json`);
  if (!fs.existsSync(metaPath)) {
    return res.status(404).json({ error: 'Job não encontrado' });
  }

  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
  const idx = parseInt(clipIndex) - 1;

  if (!meta.clips || !meta.clips[idx]) {
    return res.status(404).json({ error: 'Clipe não encontrado' });
  }

  if (title) meta.clips[idx].metadata.title = title;
  if (description) meta.clips[idx].metadata.description = description;
  if (hashtags) meta.clips[idx].metadata.hashtags = hashtags;

  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
  res.json({ success: true, clip: meta.clips[idx] });
});

module.exports = router;
