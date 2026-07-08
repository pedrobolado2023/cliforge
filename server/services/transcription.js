const Groq = require('groq-sdk');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

// Max file size for Whisper API: 25MB
const WHISPER_MAX_SIZE_MB = 24;
const WHISPER_MAX_BYTES = WHISPER_MAX_SIZE_MB * 1024 * 1024;

/**
 * Transcribe audio file using Groq Whisper API
 * Handles files larger than 25MB by splitting into chunks
 * @param {string} audioPath - Path to audio file
 * @param {string} language - Language code (pt, en, es, etc.)
 * @returns {Object} Transcription with segments and timestamps
 */
async function transcribe(audioPath, language = 'pt') {
  console.log(`[Transcription] Starting transcription for: ${audioPath}`);

  const fileSize = fs.statSync(audioPath).size;
  console.log(`[Transcription] File size: ${(fileSize / 1024 / 1024).toFixed(1)}MB`);

  let fullTranscription;

  if (fileSize <= WHISPER_MAX_BYTES) {
    // Single file transcription
    fullTranscription = await transcribeFile(audioPath, language);
  } else {
    // Split into chunks and transcribe
    fullTranscription = await transcribeInChunks(audioPath, language);
  }

  console.log(`[Transcription] Done! ${fullTranscription.segments.length} segments found.`);
  return fullTranscription;
}

/**
 * Transcribe a single audio file (under 25MB)
 */
async function transcribeFile(audioPath, language) {
  const response = await groq.audio.transcriptions.create({
    file: fs.createReadStream(audioPath),
    model: 'whisper-large-v3',
    language: language,
    response_format: 'verbose_json',
    timestamp_granularities: ['segment', 'word']
  });

  return {
    text: response.text,
    language: response.language,
    duration: response.duration,
    segments: response.segments || [],
    words: response.words || []
  };
}

/**
 * Split audio into chunks and transcribe each one
 */
async function transcribeInChunks(audioPath, language) {
  const chunkDir = path.join(path.dirname(audioPath), 'chunks');
  if (!fs.existsSync(chunkDir)) fs.mkdirSync(chunkDir, { recursive: true });

  // Get audio duration
  const { execSync } = require('child_process');
  const ffprobePath = process.env.FFPROBE_PATH || 'ffprobe';
  const durationCmd = `"${ffprobePath}" -v quiet -print_format json -show_format "${audioPath}"`;
  const probeData = JSON.parse(execSync(durationCmd).toString());
  const totalDuration = parseFloat(probeData.format.duration);

  // Split into ~10 min chunks (keeping well under 25MB for compressed audio)
  const chunkSeconds = 600; // 10 minutes
  const chunks = Math.ceil(totalDuration / chunkSeconds);

  const allSegments = [];
  const allWords = [];
  let fullText = '';
  let globalOffset = 0;

  const ffmpegPath = process.env.FFMPEG_PATH || 'ffmpeg';

  for (let i = 0; i < chunks; i++) {
    const startTime = i * chunkSeconds;
    const chunkPath = path.join(chunkDir, `chunk_${i}.mp3`);

    // Extract chunk
    execSync(`"${ffmpegPath}" -y -i "${audioPath}" -ss ${startTime} -t ${chunkSeconds} -acodec libmp3lame -ar 16000 -ac 1 -ab 64k "${chunkPath}"`);

    console.log(`[Transcription] Processing chunk ${i + 1}/${chunks}...`);

    const chunkResult = await transcribeFile(chunkPath, language);

    // Adjust timestamps with offset
    const adjustedSegments = (chunkResult.segments || []).map(seg => ({
      ...seg,
      start: seg.start + globalOffset,
      end: seg.end + globalOffset
    }));

    const adjustedWords = (chunkResult.words || []).map(word => ({
      ...word,
      start: word.start + globalOffset,
      end: word.end + globalOffset
    }));

    allSegments.push(...adjustedSegments);
    allWords.push(...adjustedWords);
    fullText += (fullText ? ' ' : '') + chunkResult.text;

    globalOffset += chunkSeconds;

    // Cleanup chunk
    fs.unlinkSync(chunkPath);
  }

  // Cleanup chunk directory
  fs.rmdirSync(chunkDir);

  return {
    text: fullText,
    language,
    duration: totalDuration,
    segments: allSegments,
    words: allWords
  };
}

module.exports = { transcribe };
