const ffmpeg = require('fluent-ffmpeg');
const path = require('path');
const fs = require('fs');

// Auto-configure FFmpeg paths:
// Priority: ENV var > system PATH > bundled npm package
try {
  if (process.env.FFMPEG_PATH) {
    ffmpeg.setFfmpegPath(process.env.FFMPEG_PATH);
    console.log(`[FFmpeg] Using custom path: ${process.env.FFMPEG_PATH}`);
  } else {
    const ffmpegInstaller = require('@ffmpeg-installer/ffmpeg');
    ffmpeg.setFfmpegPath(ffmpegInstaller.path);
    console.log(`[FFmpeg] Using bundled binary: ${ffmpegInstaller.path}`);
  }
} catch (e) {
  console.warn('[FFmpeg] No custom path set, falling back to system PATH');
}

try {
  if (process.env.FFPROBE_PATH) {
    ffmpeg.setFfprobePath(process.env.FFPROBE_PATH);
  } else {
    const ffprobeInstaller = require('@ffprobe-installer/ffprobe');
    ffmpeg.setFfprobePath(ffprobeInstaller.path);
    console.log(`[FFprobe] Using bundled binary: ${ffprobeInstaller.path}`);
  }
} catch (e) {
  console.warn('[FFprobe] No custom path set, falling back to system PATH');
}

/**
 * Get video metadata (duration, width, height, fps)
 */
function getVideoInfo(videoPath) {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(videoPath, (err, metadata) => {
      if (err) return reject(new Error(`FFprobe error: ${err.message}`));

      const videoStream = metadata.streams.find(s => s.codec_type === 'video');
      const audioStream = metadata.streams.find(s => s.codec_type === 'audio');

      resolve({
        duration: metadata.format.duration,
        width: videoStream ? videoStream.width : 0,
        height: videoStream ? videoStream.height : 0,
        fps: videoStream ? eval(videoStream.r_frame_rate) : 30,
        hasAudio: !!audioStream,
        codec: videoStream ? videoStream.codec_name : 'unknown',
        bitrate: metadata.format.bit_rate,
        size: metadata.format.size
      });
    });
  });
}

/**
 * Extract audio from video as MP3 (optimized for Whisper API)
 */
function extractAudio(videoPath, outputPath) {
  return new Promise((resolve, reject) => {
    ffmpeg(videoPath)
      .noVideo()
      .audioCodec('libmp3lame')
      .audioBitrate('64k')
      .audioFrequency(16000)
      .audioChannels(1)
      .output(outputPath)
      .on('end', resolve)
      .on('error', (err) => reject(new Error(`Audio extraction error: ${err.message}`)))
      .run();
  });
}

/**
 * Cut a segment from a video
 */
function cutSegment(videoPath, startTime, duration, outputPath) {
  return new Promise((resolve, reject) => {
    ffmpeg(videoPath)
      .seekInput(startTime)
      .duration(duration)
      .videoCodec('libx264')
      .audioCodec('aac')
      .outputOptions([
        '-preset fast',
        '-crf 23',
        '-movflags +faststart'
      ])
      .output(outputPath)
      .on('end', resolve)
      .on('error', (err) => reject(new Error(`Cut segment error: ${err.message}`)))
      .run();
  });
}

/**
 * Convert video to 9:16 format (1080x1920) for Shorts/Reels
 * Crops center of original video and pads with blurred background
 */
function convertTo916(inputPath, outputPath) {
  return new Promise((resolve, reject) => {
    const targetW = 1080;
    const targetH = 1920;

    // Complex filter:
    // 1. Create blurred background from the video (scaled to fill 9:16)
    // 2. Scale original video to fit width
    // 3. Overlay centered on top of blurred background
    const filterComplex = [
      // Blurred background
      `[0:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH},boxblur=20:5[bg]`,
      // Foreground (fit width, maintain aspect ratio)
      `[0:v]scale=${targetW}:-2[fg]`,
      // Overlay fg centered on bg
      `[bg][fg]overlay=(W-w)/2:(H-h)/2[out]`
    ].join(';');

    ffmpeg(inputPath)
      .complexFilter(filterComplex)
      .map('[out]')
      .videoCodec('libx264')
      .audioCodec('aac')
      .outputOptions([
        '-map 0:a?',
        '-preset fast',
        '-crf 22',
        '-movflags +faststart',
        '-r 30' // Ensure 30fps
      ])
      .output(outputPath)
      .on('end', resolve)
      .on('error', (err) => reject(new Error(`Convert 9:16 error: ${err.message}`)))
      .run();
  });
}

/**
 * Burn subtitles into video using ASS subtitle file
 */
function burnSubtitles(inputPath, assPath, outputPath) {
  return new Promise((resolve, reject) => {
    // Normalize path for FFmpeg (use forward slashes, escape colons on Windows)
    const normalizedAssPath = assPath.replace(/\\/g, '/').replace(/:/g, '\\:');

    ffmpeg(inputPath)
      .videoCodec('libx264')
      .audioCodec('aac')
      .outputOptions([
        `-vf subtitles='${normalizedAssPath}'`,
        '-preset fast',
        '-crf 22',
        '-movflags +faststart'
      ])
      .output(outputPath)
      .on('end', resolve)
      .on('error', (err) => reject(new Error(`Burn subtitles error: ${err.message}`)))
      .run();
  });
}

/**
 * Generate thumbnail from video at specified time
 */
function generateThumbnail(videoPath, outputPath, timeSeconds = 1) {
  return new Promise((resolve, reject) => {
    ffmpeg(videoPath)
      .seekInput(timeSeconds)
      .frames(1)
      .outputOptions(['-vf scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2'])
      .output(outputPath)
      .on('end', resolve)
      .on('error', (err) => reject(new Error(`Thumbnail error: ${err.message}`)))
      .run();
  });
}

/**
 * Process a clip in a single pass: cut, scale, pad/blur to 9:16, and burn subtitles
 */
function processClipFull(videoPath, startTime, duration, assPath, outputPath) {
  return new Promise((resolve, reject) => {
    const targetW = 1080;
    const targetH = 1920;
    
    // Normalize path for FFmpeg subtitles filter (use forward slashes, escape colons on Windows)
    const normalizedAssPath = assPath.replace(/\\/g, '/').replace(/:/g, '\\:');

    // Complex filter unifies 9:16 background blur and subtitle burning
    const filterComplex = [
      // 1. Create blurred background scaled to cover the 1080x1920 area
      `[0:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH},boxblur=20:5[bg]`,
      // 2. Scale original video to fit width (maintaining aspect ratio)
      `[0:v]scale=${targetW}:-2[fg]`,
      // 3. Overlay original video centered on blurred background, then burn subtitles
      `[bg][fg]overlay=(W-w)/2:(H-h)/2,subtitles='${normalizedAssPath}'[out]`
    ].join(';');

    ffmpeg(videoPath)
      .seekInput(startTime)
      .duration(duration)
      .complexFilter(filterComplex)
      .map('[out]')
      .videoCodec('libx264')
      .audioCodec('aac')
      .outputOptions([
        '-map 0:a?',             // Keep audio if present
        '-preset veryfast',       // Ultra fast encoding preset
        '-crf 22',                // High quality standard crf
        '-movflags +faststart',   // Fast web rendering metadata flag
        '-r 30'                   // Standard 30fps
      ])
      .output(outputPath)
      .on('end', resolve)
      .on('error', (err) => reject(new Error(`Process clip full single-pass error: ${err.message}`)))
      .run();
  });
}

module.exports = {
  getVideoInfo,
  extractAudio,
  cutSegment,
  convertTo916,
  burnSubtitles,
  processClipFull,
  generateThumbnail
};
