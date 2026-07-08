const ytDlp = require('yt-dlp-exec');
const path = require('path');
const fs = require('fs');

/**
 * Get metadata/info from a YouTube URL without downloading
 */
async function getVideoInfo(url) {
  const info = await ytDlp(url, {
    dumpSingleJson: true,
    noWarnings: true,
    noCallHome: true,
    noCheckCertificates: true,
    preferFreeFormats: true,
    youtubeSkipDashManifest: true,
  });

  return {
    title: info.title,
    description: info.description,
    duration: info.duration,         // seconds
    thumbnail: info.thumbnail,
    uploader: info.uploader,
    viewCount: info.view_count,
    likeCount: info.like_count,
    uploadDate: info.upload_date,
    webpage_url: info.webpage_url,
    id: info.id,
    formats: info.formats ? info.formats.length : 0
  };
}

/**
 * Download a YouTube video to a local file
 * @param {string} url - YouTube URL
 * @param {string} outputPath - Full output file path (without extension)
 * @param {Function} onProgress - Progress callback (percent, speed, eta)
 * @returns {string} Final file path
 */
async function downloadVideo(url, outputPath, onProgress = null) {
  return new Promise((resolve, reject) => {
    // Resolve ffmpeg path to pass to yt-dlp so it can merge video and audio
    let ffmpegPath = '';
    try {
      if (process.env.FFMPEG_PATH) {
        ffmpegPath = process.env.FFMPEG_PATH;
      } else {
        const ffmpegInstaller = require('@ffmpeg-installer/ffmpeg');
        ffmpegPath = ffmpegInstaller.path;
      }
      console.log(`[Downloader] Passing FFmpeg location to yt-dlp: ${ffmpegPath}`);
    } catch (e) {
      console.warn('[Downloader] Bundled FFmpeg not found, letting yt-dlp resolve it automatically.');
    }

    // yt-dlp format: best quality up to 1080p, prefer mp4
    const outputTemplate = outputPath + '.%(ext)s';

    const options = {
      output: outputTemplate,
      format: 'bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=1080]+bestaudio/best[height<=1080]/best',
      mergeOutputFormat: 'mp4',
      noWarnings: true,
      noCallHome: true,
      noCheckCertificates: true,
      addMetadata: false,
      noPlaylist: true,         // Only download single video, not playlist
      limitRate: '50M',         // Max 50MB/s to not overload the system
    };

    if (ffmpegPath) {
      options.ffmpegLocation = ffmpegPath;
    }

    const subprocess = ytDlp.exec(url, options);

    let finalPath = outputPath + '.mp4';

    subprocess.stdout.on('data', (data) => {
      const line = data.toString();
      console.log(`[YT-DLP] ${line.trim()}`);

      // Parse download progress
      const progressMatch = line.match(/\[download\]\s+([\d.]+)%\s+of\s+[\d.]+\w+\s+at\s+([\d.]+\w\/s)\s+ETA\s+(\S+)/);
      if (progressMatch && onProgress) {
        const percent = parseFloat(progressMatch[1]);
        const speed = progressMatch[2];
        const eta = progressMatch[3];
        onProgress({ percent, speed, eta });
      }

      // Detect output filename
      const destMatch = line.match(/\[download\] Destination: (.+)/);
      if (destMatch) {
        finalPath = destMatch[1].trim();
      }

      // Detect merged output filename
      const mergeMatch = line.match(/\[Merger\] Merging formats into "(.+)"/);
      if (mergeMatch) {
        finalPath = mergeMatch[1].trim();
      }
    });

    subprocess.stderr.on('data', (data) => {
      const line = data.toString().trim();
      if (line && !line.includes('WARNING')) {
        console.error(`[YT-DLP Error] ${line}`);
      }
    });

    subprocess.on('close', (code) => {
      if (code === 0) {
        // Find the actual file downloaded
        const dir = path.dirname(outputPath);
        const base = path.basename(outputPath);
        const files = fs.readdirSync(dir).filter(f => f.startsWith(base));

        // Robust file selection:
        // 1. Look for merged/standard .mp4 (without format suffix like .f140 or .f399)
        // 2. Look for any .mp4
        // 3. Fallback to first file
        let finalFile = files.find(f => f.endsWith('.mp4') && !/\.f\d+\.mp4$/.test(f));
        if (!finalFile) finalFile = files.find(f => f.endsWith('.mp4'));
        if (!finalFile) finalFile = files[0];

        if (finalFile) {
          finalPath = path.join(dir, finalFile);
        }

        console.log(`[YT-DLP] Download complete selected file: ${finalPath}`);
        resolve(finalPath);
      } else {
        reject(new Error(`yt-dlp exited with code ${code}. Video may be private, age-restricted or unavailable.`));
      }
    });

    subprocess.on('error', (err) => {
      reject(new Error(`yt-dlp error: ${err.message}`));
    });
  });
}

/**
 * Validate if a URL is a supported video URL
 */
function isSupportedUrl(url) {
  const supported = [
    /youtube\.com\/watch/,
    /youtu\.be\//,
    /youtube\.com\/shorts\//,
    /youtube\.com\/live\//,
    /vimeo\.com\//,
    /instagram\.com\//,
    /tiktok\.com\//,
    /twitter\.com\//,
    /x\.com\//,
  ];
  return supported.some(pattern => pattern.test(url));
}

module.exports = { downloadVideo, getVideoInfo, isSupportedUrl };
