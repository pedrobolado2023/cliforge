const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const youtubeService = require('./youtube');
const instagramService = require('./instagram');

const DATA_PATH = path.join(__dirname, '../../uploads/scheduler.json');

const DEFAULT_SETTINGS = {
  autoPublish: false,
  postsPerDay: 2,
  startHour: 9, // 09:00 AM
  platforms: ['youtube', 'tiktok'] // 'youtube', 'instagram' and/or 'tiktok'
};

/**
 * Initialize settings and queue files
 */
function initData() {
  if (!fs.existsSync(DATA_PATH)) {
    const initialData = {
      settings: DEFAULT_SETTINGS,
      queue: []
    };
    fs.writeFileSync(DATA_PATH, JSON.stringify(initialData, null, 2));
  }
}

/**
 * Get scheduler settings
 */
function getSettings() {
  initData();
  const data = JSON.parse(fs.readFileSync(DATA_PATH, 'utf-8'));
  return data.settings || DEFAULT_SETTINGS;
}

/**
 * Save scheduler settings
 */
function saveSettings(settings) {
  initData();
  const data = JSON.parse(fs.readFileSync(DATA_PATH, 'utf-8'));
  data.settings = { ...data.settings, ...settings };
  fs.writeFileSync(DATA_PATH, JSON.stringify(data, null, 2));
  return data.settings;
}

/**
 * Get all items in the queue
 */
function getQueue() {
  initData();
  const data = JSON.parse(fs.readFileSync(DATA_PATH, 'utf-8'));
  return data.queue || [];
}

/**
 * Save queue
 */
function saveQueue(queue) {
  initData();
  const data = JSON.parse(fs.readFileSync(DATA_PATH, 'utf-8'));
  data.queue = queue;
  fs.writeFileSync(DATA_PATH, JSON.stringify(data, null, 2));
}

/**
 * Schedule a list of clips to the queue
 * Spreads them out based on postsPerDay setting
 */
async function scheduleClips(clips, jobId, originalName) {
  const settings = getSettings();
  const queue = getQueue();

  // Find the last scheduled time in the queue that is pending
  const pendingItems = queue.filter(item => item.status === 'pending');
  let lastScheduledTime = new Date();

  if (pendingItems.length > 0) {
    // Get the maximum scheduled time among pending items
    const times = pendingItems.map(item => new Date(item.scheduledFor).getTime());
    lastScheduledTime = new Date(Math.max(...times));
  } else {
    // Start scheduling from now, adjusted to the start hour
    lastScheduledTime = new Date();
    lastScheduledTime.setHours(settings.startHour, 0, 0, 0);
    // If the scheduled hour is in the past for today, start tomorrow
    if (lastScheduledTime.getTime() < Date.now()) {
      lastScheduledTime.setDate(lastScheduledTime.getDate() + 1);
    }
  }

  const hoursInterval = 24 / settings.postsPerDay;
  const newItems = [];

  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];
    
    // Add interval spacing to the last scheduled time
    const itemTime = new Date(lastScheduledTime.getTime() + (i + 1) * hoursInterval * 60 * 60 * 1000);

    const queueItem = {
      id: uuidv4(),
      jobId,
      originalName,
      clipIndex: clip.index,
      title: clip.metadata.title,
      description: clip.metadata.description,
      hashtags: clip.metadata.hashtags,
      videoPath: clip.videoPath,
      platforms: settings.platforms,
      scheduledFor: itemTime.toISOString(),
      status: 'pending',
      error: null,
      publishedAt: null,
      publishResult: null
    };

    queue.push(queueItem);
    newItems.push(queueItem);
  }

  saveQueue(queue);
  console.log(`[Scheduler] Queued ${clips.length} clips for job ${jobId}.`);
  emitQueueUpdate();
  return newItems;
}

/**
 * Run a single pending queue item immediately
 */
async function publishItem(itemId) {
  const queue = getQueue();
  const item = queue.find(i => i.id === itemId);
  if (!item) throw new Error('Item da fila não encontrado');
  if (item.status === 'published') throw new Error('Este clipe já foi publicado');

  item.status = 'publishing';
  saveQueue(queue);
  emitQueueUpdate();

  try {
    const result = await executePublish(item);
    item.status = 'published';
    item.publishedAt = new Date().toISOString();
    item.publishResult = result;
    item.error = null;
  } catch (err) {
    console.error(`[Scheduler Error] Failed to publish queue item ${itemId}:`, err.message);
    item.status = 'failed';
    item.error = err.message;
  }

  saveQueue(queue);
  emitQueueUpdate();
  return item;
}

/**
 * Execute the actual API calls for publishing
 */
async function executePublish(item) {
  const videoPath = path.join(__dirname, '../..', item.videoPath);
  if (!fs.existsSync(videoPath)) {
    throw new Error(`Vídeo não encontrado no caminho: ${videoPath}`);
  }

  const results = {};

  // 1. YouTube Shorts
  if (item.platforms.includes('youtube')) {
    console.log(`[Scheduler] Publishing to YouTube: ${item.title}`);
    const ytResult = await youtubeService.uploadShort(
      videoPath,
      item.title,
      item.description,
      item.hashtags
    );
    results.youtube = ytResult;
  }

  // 2. Instagram Reels
  if (item.platforms.includes('instagram')) {
    console.log(`[Scheduler] Publishing to Instagram: ${item.title}`);
    
    // Attempt to build a public URL for the video (fallback to localhost for dev, but warning is shown)
    // In production, the user would configure a custom domain or ngrok base URL in their .env
    const domain = process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 3000}`;
    const videoUrl = `${domain}${item.videoPath}`;

    const igResult = await instagramService.publishReel(
      videoUrl,
      item.title + '\n\n' + item.description + '\n\n' + item.hashtags.map(h => `#${h}`).join(' ')
    );
    results.instagram = igResult;
  }

  // 3. TikTok Studio (using cookies)
  if (item.platforms.includes('tiktok')) {
    console.log(`[Scheduler] Publishing to TikTok: ${item.title}`);
    const tiktokService = require('./tiktok');
    const ttResult = await tiktokService.publishVideo(
      videoPath,
      item.title,
      item.description,
      item.hashtags
    );
    results.tiktok = ttResult;
  }

  return results;
}

/**
 * Periodically check and run pending scheduled posts
 */
let schedulerInterval = null;

function startScheduler() {
  if (schedulerInterval) return;

  initData();
  console.log('[Scheduler] Background worker started. Checking queue every 1 minute.');

  schedulerInterval = setInterval(async () => {
    try {
      const settings = getSettings();
      if (!settings.autoPublish) return;

      const queue = getQueue();
      const now = new Date().toISOString();

      // Find all pending items scheduled for now or earlier
      const itemsToPublish = queue.filter(item => 
        item.status === 'pending' && item.scheduledFor <= now
      );

      if (itemsToPublish.length === 0) return;

      console.log(`[Scheduler] Found ${itemsToPublish.length} pending posts to publish!`);

      for (const item of itemsToPublish) {
        try {
          await publishItem(item.id);
        } catch (itemErr) {
          console.error(`[Scheduler Worker Error] Item ${item.id}:`, itemErr.message);
        }
      }
    } catch (err) {
      console.error('[Scheduler Worker Fatal Error]', err.message);
    }
  }, 60000); // Check every 60 seconds
}

/**
 * Remove an item from the queue
 */
function removeItem(itemId) {
  const queue = getQueue();
  const index = queue.findIndex(i => i.id === itemId);
  if (index === -1) throw new Error('Item da fila não encontrado');
  
  queue.splice(index, 1);
  saveQueue(queue);
  emitQueueUpdate();
}

/**
 * Helper: Emit queue updates via Socket.IO to keep UI in sync
 */
function emitQueueUpdate() {
  if (global.io) {
    global.io.emit('queue-update', { queue: getQueue() });
  }
}

module.exports = {
  getSettings,
  saveSettings,
  getQueue,
  scheduleClips,
  publishItem,
  removeItem,
  startScheduler
};
