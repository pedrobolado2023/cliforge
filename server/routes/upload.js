const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

const router = express.Router();

// Configure multer for large video uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(__dirname, '../../uploads');
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const jobId = uuidv4();
    const ext = path.extname(file.originalname) || '.mp4';
    const filename = `${jobId}${ext}`;
    req.jobId = jobId;
    cb(null, filename);
  }
});

const fileFilter = (req, file, cb) => {
  const allowed = ['.mp4', '.mov', '.avi', '.mkv', '.webm', '.m4v'];
  const ext = path.extname(file.originalname).toLowerCase();
  if (allowed.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error('Formato de vídeo não suportado. Use: MP4, MOV, AVI, MKV, WEBM'), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 10 * 1024 * 1024 * 1024 // 10GB max
  }
});

// POST /api/upload — Upload single video
router.post('/', upload.single('video'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Nenhum arquivo enviado' });
    }

    const jobId = path.basename(req.file.filename, path.extname(req.file.filename));

    // Save job metadata
    const jobMeta = {
      jobId,
      originalName: req.file.originalname,
      filename: req.file.filename,
      filePath: req.file.path,
      fileSize: req.file.size,
      mimeType: req.file.mimetype,
      uploadedAt: new Date().toISOString(),
      status: 'uploaded'
    };

    const metaPath = path.join(__dirname, '../../uploads', `${jobId}.json`);
    fs.writeFileSync(metaPath, JSON.stringify(jobMeta, null, 2));

    console.log(`[Upload] Job ${jobId} — ${req.file.originalname} (${(req.file.size / 1024 / 1024).toFixed(1)}MB)`);

    res.json({
      success: true,
      jobId,
      filename: req.file.originalname,
      fileSize: req.file.size,
      message: 'Vídeo carregado com sucesso!'
    });
  } catch (err) {
    console.error('[Upload Error]', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/upload/info/:jobId — Get job metadata
router.get('/info/:jobId', (req, res) => {
  const metaPath = path.join(__dirname, '../../uploads', `${req.params.jobId}.json`);
  if (!fs.existsSync(metaPath)) {
    return res.status(404).json({ error: 'Job não encontrado' });
  }
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
  res.json(meta);
});

module.exports = router;
