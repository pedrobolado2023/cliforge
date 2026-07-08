const fs = require('fs');
const path = require('path');
const ffmpegService = require('./ffmpeg');

/**
 * Create a thumbnail for a specific clip by extracting a keyframe from the output video (captures layout and subtitles)
 */
async function createClipThumbnail(topic, text, jobId, index, clipPath) {
  const outputDir = path.join(__dirname, '../../output', jobId);
  if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

  const filename = `clip_${index}_thumb.jpg`;
  const outputPath = path.join(outputDir, filename);

  try {
    console.log(`[Thumbnail] Extracting keyframe from vertical video for clip ${index}...`);
    // Extract frame at 2.0 seconds from the finished clip (this captures subtitles and crop style)
    await ffmpegService.generateThumbnail(clipPath, outputPath, 2.0);
    console.log(`[Thumbnail] Frame extracted successfully: ${outputPath}`);
    
    // Return the public web path of the generated thumbnail
    return `/output/${jobId}/${filename}`;
  } catch (err) {
    console.error(`[Thumbnail Service Error] Clip ${index}:`, err.message);
    return null;
  }
}

module.exports = { createClipThumbnail };
