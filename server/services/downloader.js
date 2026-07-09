const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

// Usa o yt-dlp do sistema (instalado via apt no Docker)
// Em desenvolvimento local no Windows, tenta o binário local
const YT_DLP_BIN = process.env.YT_DLP_PATH || 'yt-dlp';

/**
 * Executa yt-dlp como subprocess e retorna stdout como string
 */
function runYtDlp(args) {
  return new Promise((resolve, reject) => {
    const proc = spawn(YT_DLP_BIN, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (d) => { stdout += d.toString(); });
    proc.stderr.on('data', (d) => { stderr += d.toString(); });

    proc.on('close', (code) => {
      if (code === 0) {
        resolve(stdout);
      } else {
        reject(new Error(`yt-dlp saiu com código ${code}: ${stderr.slice(0, 500)}`));
      }
    });

    proc.on('error', (err) => {
      reject(new Error(`Não foi possível iniciar yt-dlp ("${YT_DLP_BIN}"): ${err.message}. Verifique se o yt-dlp está instalado.`));
    });
  });
}

/**
 * Get metadata/info from a YouTube URL without downloading
 */
async function getVideoInfo(url) {
  const raw = await runYtDlp([
    url,
    '--dump-single-json',
    '--no-warnings',
    '--no-call-home',
    '--no-check-certificates',
    '--prefer-free-formats',
    '--youtube-skip-dash-manifest',
  ]);

  const info = JSON.parse(raw);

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
    // Resolve ffmpeg path para passar ao yt-dlp para merge de streams
    let ffmpegLocation = '';
    try {
      if (process.env.FFMPEG_PATH) {
        ffmpegLocation = process.env.FFMPEG_PATH;
      } else {
        const ffmpegInstaller = require('@ffmpeg-installer/ffmpeg');
        ffmpegLocation = ffmpegInstaller.path;
      }
      console.log(`[Downloader] Passing FFmpeg location to yt-dlp: ${ffmpegLocation}`);
    } catch (e) {
      console.warn('[Downloader] Bundled FFmpeg not found, yt-dlp will use system ffmpeg.');
    }

    const outputTemplate = outputPath + '.%(ext)s';

    const args = [
      url,
      '--output', outputTemplate,
      '--format', 'bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=1080]+bestaudio/best[height<=1080]/best',
      '--merge-output-format', 'mp4',
      '--no-warnings',
      '--no-call-home',
      '--no-check-certificates',
      '--no-playlist',
    ];

    if (ffmpegLocation) {
      args.push('--ffmpeg-location', ffmpegLocation);
    }

    console.log(`[Downloader] Iniciando download: ${url}`);
    const proc = spawn(YT_DLP_BIN, args, { stdio: ['ignore', 'pipe', 'pipe'] });

    let finalPath = outputPath + '.mp4';

    proc.stdout.on('data', (data) => {
      const line = data.toString();
      console.log(`[YT-DLP] ${line.trim()}`);

      // Parse download progress
      const progressMatch = line.match(/\[download\]\s+([\d.]+)%\s+of\s+[\d.]+\w+\s+at\s+([\d.]+\w\/s)\s+ETA\s+(\S+)/);
      if (progressMatch && onProgress) {
        onProgress({
          percent: parseFloat(progressMatch[1]),
          speed: progressMatch[2],
          eta: progressMatch[3]
        });
      }

      // Detect merged output filename
      const mergeMatch = line.match(/\[Merger\] Merging formats into "(.+)"/);
      if (mergeMatch) finalPath = mergeMatch[1].trim();
    });

    proc.stderr.on('data', (data) => {
      const line = data.toString().trim();
      if (line && !line.includes('WARNING')) {
        console.error(`[YT-DLP Error] ${line}`);
      }
    });

    proc.on('close', (code) => {
      if (code === 0) {
        // Find the actual downloaded file
        const dir = path.dirname(outputPath);
        const base = path.basename(outputPath);
        const files = fs.readdirSync(dir).filter(f => f.startsWith(base));

        let finalFile = files.find(f => f.endsWith('.mp4') && !/\.f\d+\.mp4$/.test(f));
        if (!finalFile) finalFile = files.find(f => f.endsWith('.mp4'));
        if (!finalFile) finalFile = files[0];

        if (finalFile) finalPath = path.join(dir, finalFile);

        console.log(`[YT-DLP] Download completo: ${finalPath}`);
        resolve(finalPath);
      } else {
        reject(new Error(`yt-dlp saiu com código ${code}. O vídeo pode ser privado, com restrição de idade ou indisponível.`));
      }
    });

    proc.on('error', (err) => {
      reject(new Error(`Não foi possível iniciar yt-dlp: ${err.message}. Certifique-se de que o yt-dlp está instalado.`));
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
