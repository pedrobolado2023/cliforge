const { google } = require('googleapis');
const fs = require('fs');
const path = require('path');

// Category IDs for YouTube
const CATEGORY_MAP = {
  'Film & Animation': '1',
  'Autos & Vehicles': '2',
  'Music': '10',
  'Pets & Animals': '15',
  'Sports': '17',
  'Gaming': '20',
  'People & Blogs': '22',
  'Comedy': '23',
  'Entertainment': '24',
  'News & Politics': '25',
  'Education': '27',
  'Science & Technology': '28'
};

function getOAuth2Client() {
  const oauth2Client = new google.auth.OAuth2(
    process.env.YOUTUBE_CLIENT_ID,
    process.env.YOUTUBE_CLIENT_SECRET,
    process.env.YOUTUBE_REDIRECT_URI
  );

  if (process.env.YOUTUBE_REFRESH_TOKEN) {
    oauth2Client.setCredentials({
      refresh_token: process.env.YOUTUBE_REFRESH_TOKEN
    });
  }

  return oauth2Client;
}

/**
 * Upload a video as YouTube Short
 */
async function uploadShort(videoPath, title, description, hashtags = [], category = 'Education') {
  if (!process.env.YOUTUBE_CLIENT_ID || !process.env.YOUTUBE_REFRESH_TOKEN) {
    throw new Error('YouTube API não configurada. Configure YOUTUBE_CLIENT_ID e YOUTUBE_REFRESH_TOKEN no .env');
  }

  const auth = getOAuth2Client();
  const youtube = google.youtube({ version: 'v3', auth });

  // Add #Shorts to description and title for YouTube algorithm
  const hashtagString = hashtags.map(h => `#${h}`).join(' ');
  const finalDescription = `${description}\n\n${hashtagString}\n\n#Shorts`;
  const finalTitle = title.length > 100 ? title.substring(0, 97) + '...' : title;

  const categoryId = CATEGORY_MAP[category] || '22';

  console.log(`[YouTube] Uploading: "${finalTitle}"`);

  const fileSize = fs.statSync(videoPath).size;

  const response = await youtube.videos.insert({
    part: ['snippet', 'status'],
    requestBody: {
      snippet: {
        title: finalTitle,
        description: finalDescription,
        categoryId,
        tags: hashtags.slice(0, 15), // YouTube allows max 500 chars of tags
        defaultLanguage: 'pt',
        defaultAudioLanguage: 'pt'
      },
      status: {
        privacyStatus: 'public',
        selfDeclaredMadeForKids: false
      }
    },
    media: {
      body: fs.createReadStream(videoPath)
    }
  }, {
    onUploadProgress: (evt) => {
      const progress = Math.round((evt.bytesRead / fileSize) * 100);
      if (progress % 20 === 0) {
        console.log(`[YouTube] Upload progress: ${progress}%`);
      }
    }
  });

  const videoId = response.data.id;
  const videoUrl = `https://www.youtube.com/shorts/${videoId}`;

  console.log(`[YouTube] ✅ Uploaded! URL: ${videoUrl}`);
  return { videoId, url: videoUrl };
}

/**
 * Generate OAuth URL for YouTube authorization (first-time setup)
 */
function getAuthUrl() {
  const auth = getOAuth2Client();
  return auth.generateAuthUrl({
    access_type: 'offline',
    scope: ['https://www.googleapis.com/auth/youtube.upload'],
    prompt: 'consent'
  });
}

/**
 * Exchange authorization code for refresh token
 */
async function getTokensFromCode(code) {
  const auth = getOAuth2Client();
  const { tokens } = await auth.getToken(code);
  return tokens;
}

module.exports = { uploadShort, getAuthUrl, getTokensFromCode };
