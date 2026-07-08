const axios = require('axios');

const IG_API_BASE = 'https://graph.facebook.com/v19.0';

/**
 * Publish a Reel to Instagram using Graph API
 * @param {string} videoUrl - PUBLIC URL of the video (must be accessible by Instagram servers)
 * @param {string} caption - Caption with hashtags
 */
async function publishReel(videoUrl, caption) {
  const accessToken = process.env.INSTAGRAM_ACCESS_TOKEN;
  const userId = process.env.INSTAGRAM_USER_ID;

  if (!accessToken || !userId) {
    throw new Error('Instagram API não configurada. Configure INSTAGRAM_ACCESS_TOKEN e INSTAGRAM_USER_ID no .env');
  }

  console.log(`[Instagram] Creating Reel container...`);

  // Step 1: Create media container
  const containerResponse = await axios.post(`${IG_API_BASE}/${userId}/media`, {
    media_type: 'REELS',
    video_url: videoUrl,
    caption: caption,
    share_to_feed: true,
    access_token: accessToken
  });

  const containerId = containerResponse.data.id;
  console.log(`[Instagram] Container created: ${containerId}`);

  // Step 2: Wait for video processing (poll status)
  await waitForContainerReady(containerId, accessToken);

  // Step 3: Publish the container
  console.log(`[Instagram] Publishing Reel...`);
  const publishResponse = await axios.post(`${IG_API_BASE}/${userId}/media_publish`, {
    creation_id: containerId,
    access_token: accessToken
  });

  const mediaId = publishResponse.data.id;
  console.log(`[Instagram] ✅ Reel published! Media ID: ${mediaId}`);

  return { mediaId, containerId };
}

/**
 * Poll the Instagram container status until it's ready to publish
 */
async function waitForContainerReady(containerId, accessToken, maxWaitMs = 300000) {
  const pollInterval = 5000; // 5 seconds
  const maxAttempts = maxWaitMs / pollInterval;
  let attempts = 0;

  while (attempts < maxAttempts) {
    const statusResponse = await axios.get(`${IG_API_BASE}/${containerId}`, {
      params: {
        fields: 'status_code,status',
        access_token: accessToken
      }
    });

    const { status_code, status } = statusResponse.data;
    console.log(`[Instagram] Container status: ${status_code} — ${status}`);

    if (status_code === 'FINISHED') return;
    if (status_code === 'ERROR') throw new Error(`Instagram container error: ${status}`);

    // Wait before next poll
    await new Promise(resolve => setTimeout(resolve, pollInterval));
    attempts++;
  }

  throw new Error('Instagram: Timeout aguardando processamento do vídeo');
}

/**
 * Get Instagram user info
 */
async function getUserInfo() {
  const accessToken = process.env.INSTAGRAM_ACCESS_TOKEN;
  const userId = process.env.INSTAGRAM_USER_ID;

  const response = await axios.get(`${IG_API_BASE}/${userId}`, {
    params: {
      fields: 'id,name,username,followers_count',
      access_token: accessToken
    }
  });

  return response.data;
}

module.exports = { publishReel, getUserInfo };
