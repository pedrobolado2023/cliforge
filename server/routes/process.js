const express = require('express');
const path = require('path');
const fs = require('fs');

const transcriptionService = require('../services/transcription');
const analyzerService = require('../services/analyzer');
const ffmpegService = require('../services/ffmpeg');
const subtitlesService = require('../services/subtitles');
const metadataService = require('../services/metadata');
const schedulerService = require('../services/scheduler');
const thumbnailService = require('../services/thumbnail');

const router = express.Router();

// Emit progress via Socket.IO
function emitProgress(jobId, data) {
  if (global.io) {
    global.io.to(`job-${jobId}`).emit('progress', data);
  }
  console.log(`[Job ${jobId}] ${data.step}: ${data.message} (${data.percent}%)`);
}

// POST /api/process/start — Start processing a video
router.post('/start', async (req, res) => {
  const { jobId, clipDuration = 60, maxClips = 5, subtitleStyle = 'default', language = 'pt', generateThumbnails = false } = req.body;

  if (!jobId) return res.status(400).json({ error: 'jobId é obrigatório' });

  // Load job metadata
  const metaPath = path.join(__dirname, '../../uploads', `${jobId}.json`);
  if (!fs.existsSync(metaPath)) {
    return res.status(404).json({ error: 'Job não encontrado' });
  }

  const jobMeta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));

  // Respond immediately, process in background
  res.json({
    success: true,
    jobId,
    message: 'Processamento iniciado!',
    estimatedTime: 'Alguns minutos...'
  });

  // Run processing pipeline asynchronously
  processVideoPipeline(jobId, jobMeta, {
    clipDuration: parseInt(clipDuration),
    maxClips: parseInt(maxClips),
    subtitleStyle,
    language,
    generateThumbnails: !!generateThumbnails
  }).catch(err => {
    console.error(`[Pipeline Error] Job ${jobId}:`, err);
    emitProgress(jobId, {
      step: 'error',
      message: `Erro: ${err.message}`,
      percent: 0,
      error: true
    });
    // Update meta status
    jobMeta.status = 'error';
    jobMeta.error = err.message;
    fs.writeFileSync(metaPath, JSON.stringify(jobMeta, null, 2));
  });
});

async function processVideoPipeline(jobId, jobMeta, options) {
  const metaPath = path.join(__dirname, '../../uploads', `${jobId}.json`);
  const outputDir = path.join(__dirname, '../../output', jobId);
  if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

  try {
    // STEP 1: Get video info
    emitProgress(jobId, { step: 'analyzing', message: 'Analisando vídeo...', percent: 5 });
    const videoInfo = await ffmpegService.getVideoInfo(jobMeta.filePath);
    jobMeta.videoInfo = videoInfo;
    jobMeta.status = 'processing';
    fs.writeFileSync(metaPath, JSON.stringify(jobMeta, null, 2));

    // STEP 2: Extract audio
    emitProgress(jobId, { step: 'extracting_audio', message: 'Extraindo áudio...', percent: 10 });
    const audioPath = path.join(outputDir, 'audio.mp3');
    await ffmpegService.extractAudio(jobMeta.filePath, audioPath);

    // STEP 3: Transcribe with Groq Whisper
    emitProgress(jobId, { step: 'transcribing', message: 'Transcrevendo com IA (Groq Whisper)...', percent: 20 });
    const transcription = await transcriptionService.transcribe(audioPath, options.language);
    jobMeta.transcription = transcription;
    fs.writeFileSync(metaPath, JSON.stringify(jobMeta, null, 2));

    // STEP 4: Analyze best moments with LLaMA
    emitProgress(jobId, { step: 'analyzing_moments', message: 'Analisando melhores momentos com IA...', percent: 40 });
    const moments = await analyzerService.findBestMoments(
      transcription,
      videoInfo.duration,
      options.clipDuration,
      options.maxClips
    );
    jobMeta.moments = moments;
    fs.writeFileSync(metaPath, JSON.stringify(jobMeta, null, 2));

    // Helper for parallel execution limit
    async function mapLimit(items, limit, fn) {
      const results = [];
      const executing = [];
      for (const item of items) {
        const p = Promise.resolve().then(() => fn(item));
        results.push(p);
        if (limit <= items.length) {
          const e = p.then(() => executing.splice(executing.indexOf(e), 1));
          executing.push(e);
          if (executing.length >= limit) {
            await Promise.race(executing);
          }
        }
      }
      return Promise.all(results);
    }

    // STEP 5: Render clips (seek, cut, 9:16 blur, burn subtitles in 1 pass) in parallel (limit 2)
    emitProgress(jobId, { step: 'cutting', message: `Iniciando processamento paralelo de ${moments.length} clipes...`, percent: 55 });
    
    let processedCount = 0;
    const clips = await mapLimit(moments.map((moment, idx) => ({ moment, index: idx + 1 })), 2, async ({ moment, index }) => {
      const clipWithSubsPath = path.join(outputDir, `clip_${index}_subtitled.mp4`);
      const assPath = path.join(outputDir, `clip_${index}.ass`);

      // STEP 6: Generate subtitles ASS file
      const segmentTranscription = subtitlesService.extractSegmentTranscription(
        transcription, moment.start, moment.start + moment.duration
      );
      await subtitlesService.generateASS(segmentTranscription, assPath, options.subtitleStyle);

      // STEP 7: Single-pass FFmpeg rendering
      await ffmpegService.processClipFull(jobMeta.filePath, moment.start, moment.duration, assPath, clipWithSubsPath);

      // STEP 8: Generate metadata with LLaMA
      const metadata = await metadataService.generateMetadata(
        moment.text,
        moment.topic,
        options.language
      );

      // STEP 9: Generate AI Thumbnail with Gemini + Imagen if active
      let thumbnailPath = null;
      if (options.generateThumbnails) {
        thumbnailPath = await thumbnailService.createClipThumbnail(moment.topic, moment.text, jobId, index, clipWithSubsPath);
      }

      processedCount++;
      emitProgress(jobId, {
        step: 'cutting',
        message: `Processados ${processedCount} de ${moments.length} clipes...`,
        percent: 55 + Math.round((processedCount / moments.length) * 20)
      });

      return {
        index,
        start: moment.start,
        duration: moment.duration,
        score: moment.score,
        topic: moment.topic,
        text: moment.text,
        videoPath: `/output/${jobId}/clip_${index}_subtitled.mp4`,
        thumbnailPath,
        metadata
      };
    });

    // Sort clips back by original index since parallel execution might complete out of order
    clips.sort((a, b) => a.index - b.index);

    // STEP 8: Done!
    jobMeta.clips = clips;
    jobMeta.status = 'done';
    jobMeta.completedAt = new Date().toISOString();
    fs.writeFileSync(metaPath, JSON.stringify(jobMeta, null, 2));

    // Cleanup audio
    if (fs.existsSync(audioPath)) fs.unlinkSync(audioPath);

    // Auto-schedule clips if enabled
    try {
      const schedulerSettings = schedulerService.getSettings();
      if (schedulerSettings.autoPublish) {
        console.log(`[Process] Auto-scheduling active. Enqueueing ${clips.length} clips...`);
        await schedulerService.scheduleClips(clips, jobId, jobMeta.originalName);
      }
    } catch (schedErr) {
      console.error('[Process] Failed to auto-schedule clips:', schedErr.message);
    }

    emitProgress(jobId, {
      step: 'done',
      message: `✅ ${clips.length} clipes gerados com sucesso!`,
      percent: 100,
      clips
    });

  } catch (err) {
    throw err;
  }
}

// GET /api/process/status/:jobId — Get job status
router.get('/status/:jobId', (req, res) => {
  const metaPath = path.join(__dirname, '../../uploads', `${req.params.jobId}.json`);
  if (!fs.existsSync(metaPath)) {
    return res.status(404).json({ error: 'Job não encontrado' });
  }
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
  res.json({
    jobId: meta.jobId,
    status: meta.status,
    clips: meta.clips || [],
    error: meta.error
  });
});

module.exports = router;
