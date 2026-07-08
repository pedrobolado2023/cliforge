/* ============================================================
   ClipForge AI — Frontend Application Logic
   ============================================================ */

const socket = io();

// State
const state = {
  jobId: null,
  file: null,
  selectedClips: parseInt(localStorage.getItem('cf_clips') || '5'),
  subtitleStyle: localStorage.getItem('cf_style') || 'default',
  language: localStorage.getItem('cf_lang') || 'pt',
  clipDuration: parseInt(localStorage.getItem('cf_duration') || '60'),
  generateThumbnails: localStorage.getItem('cf_thumbnails') !== 'false',
  currentClipIndex: null,
  clips: [],
  timerInterval: null,
  startTime: null
};

// ============================================================
// PARTICLES
// ============================================================
function initParticles() {
  const container = document.getElementById('particles');
  const count = 30;

  for (let i = 0; i < count; i++) {
    const p = document.createElement('div');
    p.classList.add('particle');
    p.style.left = `${Math.random() * 100}%`;
    p.style.width = p.style.height = `${Math.random() * 3 + 1}px`;
    p.style.animationDuration = `${Math.random() * 15 + 10}s`;
    p.style.animationDelay = `${Math.random() * 10}s`;
    p.style.background = Math.random() > 0.5 ? '#7c3aed' : '#06b6d4';
    container.appendChild(p);
  }
}

// ============================================================
// UPLOAD LOGIC
// ============================================================
function initUpload() {
  const dropzone = document.getElementById('dropzone');
  const fileInput = document.getElementById('file-input');
  const browseBtn = document.getElementById('browse-btn');
  const removeFile = document.getElementById('remove-file');

  browseBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    fileInput.click();
  });

  dropzone.addEventListener('click', () => fileInput.click());

  fileInput.addEventListener('change', (e) => {
    if (e.target.files[0]) handleFileSelect(e.target.files[0]);
  });

  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('drag-over');
  });

  dropzone.addEventListener('dragleave', () => {
    dropzone.classList.remove('drag-over');
  });

  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith('video/')) {
      handleFileSelect(file);
    } else {
      showToast('❌ Arquivo inválido. Selecione um vídeo.', 'error');
    }
  });

  removeFile.addEventListener('click', () => {
    state.file = null;
    document.getElementById('file-info').style.display = 'none';
    document.getElementById('options-card').style.display = 'none';
    dropzone.style.display = 'block';
    fileInput.value = '';
  });
}

function handleFileSelect(file) {
  state.file = file;

  document.getElementById('dropzone').style.display = 'none';
  document.getElementById('file-info').style.display = 'flex';
  document.getElementById('options-card').style.display = 'block';
  document.getElementById('file-name').textContent = file.name;
  document.getElementById('file-size').textContent = formatFileSize(file.size);

  showToast(`✅ ${file.name} selecionado!`, 'success');
}

// ============================================================
// OPTIONS LOGIC
// ============================================================
function initOptions() {
  // Clip duration slider
  const slider = document.getElementById('clip-duration');
  const durationDisplay = document.getElementById('duration-display');

  slider.value = state.clipDuration;
  updateDurationDisplay(state.clipDuration);

  slider.addEventListener('input', (e) => {
    const val = parseInt(e.target.value);
    state.clipDuration = val;
    localStorage.setItem('cf_duration', val);
    updateDurationDisplay(val);
  });

  // Clips count
  document.querySelectorAll('.clips-btn').forEach(btn => {
    if (parseInt(btn.dataset.value) === state.selectedClips) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }

    btn.addEventListener('click', () => {
      document.querySelectorAll('.clips-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.selectedClips = parseInt(btn.dataset.value);
      localStorage.setItem('cf_clips', state.selectedClips);
    });
  });

  // Subtitle style
  document.querySelectorAll('.style-option').forEach(opt => {
    if (opt.dataset.style === state.subtitleStyle) {
      opt.classList.add('active');
    } else {
      opt.classList.remove('active');
    }

    opt.addEventListener('click', () => {
      document.querySelectorAll('.style-option').forEach(o => o.classList.remove('active'));
      opt.classList.add('active');
      state.subtitleStyle = opt.dataset.style;
      localStorage.setItem('cf_style', state.subtitleStyle);
    });
  });

  // Language select
  const langSelect = document.getElementById('language');
  langSelect.value = state.language;
  langSelect.addEventListener('change', (e) => {
    state.language = e.target.value;
    localStorage.setItem('cf_lang', state.language);
  });

  // Generate thumbnails checkbox
  const thumbCheckbox = document.getElementById('generate-thumbnails');
  if (thumbCheckbox) {
    thumbCheckbox.checked = state.generateThumbnails;
    thumbCheckbox.addEventListener('change', (e) => {
      state.generateThumbnails = e.target.checked;
      localStorage.setItem('cf_thumbnails', state.generateThumbnails);
    });
  }

  // Start button
  document.getElementById('start-btn').addEventListener('click', startProcessing);
}

function updateDurationDisplay(seconds) {
  let label = '';
  if (seconds < 60) label = `${seconds} segundos`;
  else if (seconds === 60) label = '1 minuto';
  else label = `${Math.floor(seconds / 60)} minutos${seconds % 60 > 0 ? ' ' + (seconds % 60) + 's' : ''}`;
  document.getElementById('duration-display').textContent = label;
}

// ============================================================
// PROCESSING TIMER FUNCTIONS
// ============================================================
function startTimer() {
  stopTimer(); // Ensure any previous timer is cleared
  state.startTime = Date.now();
  
  const timerElement = document.getElementById('elapsed-timer');
  if (timerElement) timerElement.textContent = '00:00';
  
  state.timerInterval = setInterval(() => {
    const elapsedMs = Date.now() - state.startTime;
    const totalSeconds = Math.floor(elapsedMs / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    
    const formattedMinutes = String(minutes).padStart(2, '0');
    const formattedSeconds = String(seconds).padStart(2, '0');
    
    if (timerElement) {
      timerElement.textContent = `${formattedMinutes}:${formattedSeconds}`;
    }
  }, 1000);
}

function stopTimer() {
  if (state.timerInterval) {
    clearInterval(state.timerInterval);
    state.timerInterval = null;
  }
}

// ============================================================
// PROCESSING PIPELINE
// ============================================================
async function startProcessing() {
  // Accept either: a local file selected OR a jobId from URL download
  const hasFile = !!state.file;
  const hasDownloadedJob = !!state.jobId;

  if (!hasFile && !hasDownloadedJob) {
    showToast('❌ Selecione um vídeo ou cole um link do YouTube primeiro!', 'error');
    return;
  }

  const startBtn = document.getElementById('start-btn');
  startBtn.disabled = true;
  startBtn.querySelector('span').textContent = '⏳ Iniciando...';

  try {
    // === CASE 1: File upload (state.file set, no jobId yet) ===
    if (hasFile && !hasDownloadedJob) {
      showToast('📤 Enviando vídeo...', 'info');
      document.getElementById('upload-progress').style.display = 'block';

      const formData = new FormData();
      formData.append('video', state.file);

      const uploadResult = await uploadWithProgress(
        '/api/upload',
        formData,
        (percent) => {
          document.getElementById('progress-bar').style.width = `${percent}%`;
          document.getElementById('progress-percent').textContent = `${percent}%`;
          document.getElementById('progress-label').textContent =
            percent < 100 ? `Enviando vídeo...` : 'Upload completo!';
        }
      );

      state.jobId = uploadResult.jobId;
      showToast(`✅ Upload completo! Iniciando IA...`, 'success');
    } else {
      // === CASE 2: URL Download (jobId already set by download flow) ===
      showToast('🚀 Iniciando processamento com IA...', 'info');
    }

    // Show processing section (common for both cases)
    document.getElementById('upload-section').style.display = 'none';
    document.getElementById('processing-section').style.display = 'block';
    document.getElementById('processing-section').scrollIntoView({ behavior: 'smooth' });

    startTimer();

    // Join socket room for real-time updates
    socket.emit('join-job', state.jobId);

    // Start AI processing pipeline
    await fetch('/api/process/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jobId: state.jobId,
        clipDuration: state.clipDuration,
        maxClips: state.selectedClips,
        subtitleStyle: state.subtitleStyle,
        language: state.language,
        generateThumbnails: state.generateThumbnails
      })
    });

  } catch (err) {
    console.error(err);
    showToast(`❌ Erro: ${err.message}`, 'error');
    startBtn.disabled = false;
    startBtn.querySelector('span').textContent = '🚀 Iniciar Processamento com IA';
  }

}

// Upload with XHR for progress tracking
function uploadWithProgress(url, formData, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);

    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable) {
        const percent = Math.round((e.loaded / e.total) * 100);
        onProgress(percent);
      }
    });

    xhr.addEventListener('load', () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(JSON.parse(xhr.responseText));
      } else {
        reject(new Error(JSON.parse(xhr.responseText).error || 'Upload failed'));
      }
    });

    xhr.addEventListener('error', () => reject(new Error('Network error')));
    xhr.send(formData);
  });
}

// ============================================================
// SOCKET.IO PROGRESS HANDLER
// ============================================================
socket.on('progress', (data) => {
  console.log('[Progress]', data);

  document.getElementById('processing-message').textContent = data.message;
  document.getElementById('ai-progress-bar').style.width = `${data.percent}%`;
  document.getElementById('ai-progress-percent').textContent = `${data.percent}%`;

  const totalProgressPercentEl = document.getElementById('total-progress-percent');
  if (totalProgressPercentEl) {
    totalProgressPercentEl.textContent = `${data.percent}%`;
  }

  // Update step indicators
  const allSteps = document.querySelectorAll('.step');

  allSteps.forEach(step => {
    const stepName = step.dataset.step;
    if (stepName === data.step) {
      step.classList.add('active');
      step.classList.remove('done');
      step.querySelector('.step-status').textContent = '⚡';
    } else if (isStepBefore(stepName, data.step)) {
      step.classList.remove('active');
      step.classList.add('done');
      step.querySelector('.step-status').textContent = '✅';
    }
  });

  // Handle completion
  if (data.step === 'done' && data.clips) {
    stopTimer();
    state.clips = data.clips;
    setTimeout(() => {
      document.getElementById('processing-section').style.display = 'none';
      renderClips(data.clips);
      document.getElementById('clips-section').scrollIntoView({ behavior: 'smooth' });
    }, 1500);
  }

  // Handle error
  if (data.error) {
    stopTimer();
    showToast(`❌ ${data.message}`, 'error');
    setTimeout(() => {
      document.getElementById('processing-section').style.display = 'none';
      document.getElementById('upload-section').style.display = 'block';
    }, 3000);
  }
});

const STEP_ORDER = ['analyzing', 'extracting_audio', 'transcribing', 'analyzing_moments', 'cutting', 'done'];

function isStepBefore(step, current) {
  return STEP_ORDER.indexOf(step) < STEP_ORDER.indexOf(current);
}

// ============================================================
// CLIPS RENDERING
// ============================================================
function renderClips(clips) {
  const grid = document.getElementById('clips-grid');
  const header = document.getElementById('clips-header');
  const countText = document.getElementById('clips-count-text');

  header.style.display = 'block';
  countText.textContent = `${clips.length} clips prontos para publicar`;

  grid.innerHTML = '';

  clips.forEach((clip, idx) => {
    const card = createClipCard(clip, idx);
    grid.appendChild(card);
  });

  showToast(`🎉 ${clips.length} clips gerados!`, 'success');
}

function createClipCard(clip, idx) {
  const card = document.createElement('div');
  card.classList.add('clip-card');
  card.dataset.clipIndex = idx;

  const hashtags = (clip.metadata?.hashtags || []).slice(0, 3);
  const hashtagHtml = hashtags.map(h => `<span class="clip-hashtag">#${h}</span>`).join('');

  const thumbHtml = clip.thumbnailPath 
    ? `<img class="clip-img-preview" src="${clip.thumbnailPath}" alt="${clip.topic}" style="width: 100%; height: 100%; object-fit: cover; position: absolute; top:0; left:0; transition: opacity 0.3s; z-index: 1;">`
    : '';

  card.innerHTML = `
    <div class="clip-thumbnail" style="position: relative; overflow: hidden; background: #000;">
      <video class="clip-video-preview" src="${clip.videoPath}" muted preload="metadata" style="width: 100%; height: 100%; object-fit: cover; position: relative; z-index: 0;"></video>
      ${thumbHtml}
      <div class="clip-score-badge" style="z-index: 2;">⭐ ${clip.score}/100</div>
      <div class="clip-duration-badge" style="z-index: 2;">${formatSeconds(clip.duration)}</div>
      <div class="clip-play-overlay" style="z-index: 2;">
        <div class="play-btn">▶</div>
      </div>
      ${clip.published ? '<div class="published-badge" style="z-index: 2;">✓ Publicado</div>' : ''}
    </div>
    <div class="clip-body">
      <div class="clip-topic">${clip.topic || 'Momento do vídeo'}</div>
      <div class="clip-title">${clip.metadata?.title || 'Clip gerado por IA'}</div>
      <div class="clip-hashtags">${hashtagHtml}</div>
      <div class="clip-actions">
        <button class="clip-action-btn preview" onclick="openModal(${idx})">👁 Preview</button>
        <button class="clip-action-btn yt" onclick="publishToYouTube(${idx})">▶ YT</button>
        <button class="clip-action-btn ig" onclick="publishToInstagram(${idx})">📸 Reels</button>
        <button class="clip-action-btn tt" onclick="publishToTikTok(${idx})">🎵 TikTok</button>
      </div>
    </div>
  `;

  // Hover to preview video
  const video = card.querySelector('.clip-video-preview');
  const img = card.querySelector('.clip-img-preview');
  card.addEventListener('mouseenter', () => {
    if (img) img.style.opacity = '0';
    video.play();
  });
  card.addEventListener('mouseleave', () => {
    if (img) img.style.opacity = '1';
    video.pause();
    video.currentTime = 0;
  });

  return card;
}

// ============================================================
// MODAL
// ============================================================
function openModal(clipIdx) {
  const clip = state.clips[clipIdx];
  if (!clip) return;

  state.currentClipIndex = clipIdx + 1; // 1-indexed for API

  document.getElementById('modal-title').textContent = `Clip ${clipIdx + 1} — ${clip.topic}`;
  document.getElementById('modal-video').src = clip.videoPath;
  document.getElementById('modal-meta-title').value = clip.metadata?.title || '';
  document.getElementById('modal-meta-desc').value = clip.metadata?.description || '';
  document.getElementById('modal-meta-hook').value = clip.metadata?.hook || '';

  // Hashtags
  const hashtagEditor = document.getElementById('modal-meta-hashtags');
  hashtagEditor.innerHTML = (clip.metadata?.hashtags || []).map(h =>
    `<span class="hashtag-chip">#${h}</span>`
  ).join('');

  document.getElementById('modal-overlay').style.display = 'flex';
  document.getElementById('modal-video').play();
}

function closeModal() {
  document.getElementById('modal-overlay').style.display = 'none';
  const video = document.getElementById('modal-video');
  video.pause();
  video.src = '';
}

document.getElementById('modal-close').addEventListener('click', closeModal);
document.getElementById('modal-overlay').addEventListener('click', (e) => {
  if (e.target === document.getElementById('modal-overlay')) closeModal();
});

document.getElementById('modal-save-meta').addEventListener('click', async () => {
  const clip = state.clips[state.currentClipIndex - 1];
  if (!clip) return;

  try {
    await fetch(`/api/clips/${state.jobId}/${state.currentClipIndex}/metadata`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: document.getElementById('modal-meta-title').value,
        description: document.getElementById('modal-meta-desc').value
      })
    });
    showToast('💾 Metadados salvos!', 'success');
  } catch (err) {
    showToast(`❌ ${err.message}`, 'error');
  }
});

document.getElementById('modal-publish-youtube').addEventListener('click', () => {
  publishToYouTube(state.currentClipIndex - 1);
});

document.getElementById('modal-publish-instagram').addEventListener('click', () => {
  publishToInstagram(state.currentClipIndex - 1);
});

document.getElementById('modal-publish-tiktok').addEventListener('click', () => {
  publishToTikTok(state.currentClipIndex - 1);
});

// ============================================================
// PUBLISHING
// ============================================================
async function publishToYouTube(clipIdx) {
  if (!state.jobId) {
    showToast('❌ Nenhum job ativo', 'error');
    return;
  }

  showToast('📤 Publicando no YouTube...', 'info');

  try {
    const response = await fetch('/api/publish/youtube', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId: state.jobId, clipIndex: clipIdx + 1 })
    });

    const data = await response.json();
    if (data.success) {
      showToast(`✅ Publicado no YouTube! <a href="${data.url}" target="_blank">Ver vídeo</a>`, 'success');
    } else {
      showToast(`❌ ${data.error}`, 'error');
    }
  } catch (err) {
    showToast(`❌ ${err.message}`, 'error');
  }
}

async function publishToInstagram(clipIdx) {
  const videoUrl = prompt('Insira a URL pública do vídeo (necessário para Instagram):\nEx: https://seudominio.com/output/jobid/clip_1_subtitled.mp4');
  if (!videoUrl) return;

  showToast('📤 Publicando no Instagram...', 'info');

  try {
    const response = await fetch('/api/publish/instagram', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId: state.jobId, clipIndex: clipIdx + 1, videoUrl })
    });

    const data = await response.json();
    if (data.success) {
      showToast('✅ Reel publicado no Instagram!', 'success');
    } else {
      showToast(`❌ ${data.error}`, 'error');
    }
  } catch (err) {
    showToast(`❌ ${err.message}`, 'error');
  }
}

async function publishToTikTok(clipIdx) {
  if (!state.jobId) {
    showToast('❌ Nenhum job ativo', 'error');
    return;
  }

  showToast('📤 Publicando no TikTok Studio via cookies (pode levar até 1 minuto)...', 'info');

  try {
    const response = await fetch('/api/publish/tiktok', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId: state.jobId, clipIndex: clipIdx + 1 })
    });

    const data = await response.json();
    if (data.success) {
      showToast('✅ Clipe publicado com sucesso no TikTok!', 'success');
    } else {
      showToast(`❌ ${data.error}`, 'error');
    }
  } catch (err) {
    showToast(`❌ ${err.message}`, 'error');
  }
}

// ============================================================
// JOB HISTORY
// ============================================================
async function loadJobHistory() {
  try {
    const response = await fetch('/api/clips');
    const jobs = await response.json();

    const list = document.getElementById('jobs-list');

    if (jobs.length === 0) {
      list.innerHTML = '<div class="loading-jobs">Nenhum processamento encontrado.</div>';
      return;
    }

    list.innerHTML = jobs.map(job => `
      <div class="job-item" onclick="loadJob('${job.jobId}')">
        <div class="job-status-dot ${job.status}"></div>
        <div class="job-info">
          <div class="job-name">${job.originalName || 'Vídeo sem nome'}</div>
          <div class="job-meta">${formatDate(job.uploadedAt)} · ${job.status}</div>
        </div>
        ${job.clipCount > 0 ? `<div class="job-clips-count">${job.clipCount} clips</div>` : ''}
      </div>
    `).join('');
  } catch (err) {
    console.error('[History Error]', err);
  }
}

async function loadJob(jobId) {
  try {
    const response = await fetch(`/api/clips/${jobId}`);
    const data = await response.json();

    if (data.clips && data.clips.length > 0) {
      state.jobId = jobId;
      state.clips = data.clips;
      renderClips(data.clips);
      document.getElementById('clips-section').scrollIntoView({ behavior: 'smooth' });
    } else {
      showToast('⏳ Este job ainda não tem clips prontos.', 'info');
    }
  } catch (err) {
    showToast(`❌ ${err.message}`, 'error');
  }
}

// ============================================================
// UTILITIES
// ============================================================
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.classList.add('toast', type);
  toast.innerHTML = message;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(100%)';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

function formatFileSize(bytes) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function formatSeconds(seconds) {
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatDate(dateString) {
  if (!dateString) return '';
  return new Date(dateString).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  });
}

// ============================================================
// TAB SWITCHING
// ============================================================
function switchTab(tab) {
  document.getElementById('tab-upload').classList.toggle('active', tab === 'upload');
  document.getElementById('tab-url').classList.toggle('active', tab === 'url');
  document.getElementById('panel-upload').style.display = tab === 'upload' ? 'block' : 'none';
  document.getElementById('panel-url').style.display = tab === 'url' ? 'block' : 'none';

  // If switching to URL tab, focus the input
  if (tab === 'url') {
    setTimeout(() => document.getElementById('video-url-input')?.focus(), 100);
  }
}

// Allow pressing Enter in URL input to fetch info
document.addEventListener('DOMContentLoaded', () => {
  const urlInput = document.getElementById('video-url-input');
  if (urlInput) {
    urlInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') fetchUrlInfo();
    });
    // Auto-detect YouTube URLs pasted
    urlInput.addEventListener('paste', (e) => {
      setTimeout(() => {
        const val = urlInput.value.trim();
        if (val.includes('youtube.com') || val.includes('youtu.be')) {
          fetchUrlInfo();
        }
      }, 100);
    });
  }
});

// ============================================================
// FETCH VIDEO INFO FROM URL
// ============================================================
async function fetchUrlInfo() {
  const url = document.getElementById('video-url-input').value.trim();
  if (!url) {
    showToast('❌ Cole uma URL válida primeiro', 'error');
    return;
  }

  const infoBtn = document.getElementById('url-info-btn');
  infoBtn.disabled = true;
  infoBtn.textContent = '⏳ Verificando...';

  document.getElementById('url-preview').style.display = 'none';

  try {
    const response = await fetch('/api/download/info', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url })
    });

    const data = await response.json();

    if (!data.success) {
      showToast(`❌ ${data.error}`, 'error');
      return;
    }

    const info = data.info;

    // Show preview
    document.getElementById('url-thumb').src = info.thumbnail || '';
    document.getElementById('url-video-title').textContent = info.title;
    document.getElementById('url-video-meta').textContent =
      `${formatSeconds(info.duration)} · ${info.uploader || 'Desconhecido'} · ${info.viewCount ? info.viewCount.toLocaleString('pt-BR') + ' views' : ''}`;
    document.getElementById('url-preview').style.display = 'flex';

    showToast(`✅ "${info.title}" encontrado!`, 'success');
  } catch (err) {
    showToast(`❌ Erro: ${err.message}`, 'error');
  } finally {
    infoBtn.disabled = false;
    infoBtn.textContent = '🔍 Verificar';
  }
}

// ============================================================
// START URL DOWNLOAD
// ============================================================
async function startUrlDownload() {
  const url = document.getElementById('video-url-input').value.trim();
  if (!url) return;

  const dlBtn = document.getElementById('url-download-btn');
  dlBtn.disabled = true;
  dlBtn.textContent = '⏳ Iniciando...';

  document.getElementById('download-progress-card').style.display = 'block';
  document.getElementById('url-preview').style.display = 'none';

  try {
    const response = await fetch('/api/download/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url })
    });

    const data = await response.json();
    if (!data.success) {
      showToast(`❌ ${data.error}`, 'error');
      dlBtn.disabled = false;
      dlBtn.textContent = '⬇️ Baixar e Processar';
      return;
    }

    state.jobId = data.jobId;

    // Join Socket.IO room for download progress
    socket.emit('join-job', state.jobId);
    showToast('📥 Download iniciado! Aguarde...', 'info');

  } catch (err) {
    showToast(`❌ ${err.message}`, 'error');
    dlBtn.disabled = false;
    dlBtn.textContent = '⬇️ Baixar e Processar';
  }
}

// Socket.IO: Download progress handler
socket.on('download-progress', (data) => {
  console.log('[Download Progress]', data);

  const label = document.getElementById('dl-progress-label');
  const bar = document.getElementById('dl-progress-bar');
  const percent = document.getElementById('dl-progress-percent');

  if (label) label.textContent = data.message;
  if (bar) bar.style.width = `${data.percent}%`;
  if (percent) percent.textContent = `${data.percent}%`;

  if (data.status === 'done') {
    showToast(`✅ ${data.message}`, 'success');

    // Auto-show options card and jump to processing
    setTimeout(() => {
      // Set file info from URL download
      document.getElementById('file-info').style.display = 'flex';
      document.getElementById('file-name').textContent = data.videoTitle ? `${data.videoTitle}.mp4` : 'Video baixado.mp4';
      document.getElementById('file-size').textContent = data.fileSize ? formatFileSize(data.fileSize) : '';
      document.getElementById('options-card').style.display = 'block';
      document.getElementById('download-progress-card').style.display = 'none';
      document.getElementById('panel-url').style.display = 'none';
      document.getElementById('options-card').scrollIntoView({ behavior: 'smooth' });
      showToast('🎬 Configure os clips e clique em Iniciar!', 'info');
    }, 1500);
  }

  if (data.status === 'error') {
    showToast(`❌ ${data.message}`, 'error');
    const dlBtn = document.getElementById('url-download-btn');
    if (dlBtn) { dlBtn.disabled = false; dlBtn.textContent = '⬇️ Baixar e Processar'; }
    document.getElementById('url-preview').style.display = 'flex';
    document.getElementById('download-progress-card').style.display = 'none';
  }
});

// ============================================================
// TAB VIEW MANAGEMENT
// ============================================================
function showTabSection(tab) {
  // Update nav link active state
  document.querySelectorAll('.nav-link').forEach(link => {
    link.classList.remove('active');
  });
  
  const activeLink = document.getElementById(`nav-link-${tab}`);
  if (activeLink) activeLink.classList.add('active');

  // Hide all sections
  document.getElementById('upload-section').style.display = 'none';
  document.getElementById('scheduler-section').style.display = 'none';
  document.getElementById('clips-section').style.display = 'none';

  // Show target section
  if (tab === 'upload') {
    document.getElementById('upload-section').style.display = 'block';
  } else if (tab === 'scheduler') {
    document.getElementById('scheduler-section').style.display = 'block';
    loadSchedulerSettings();
    loadSchedulerQueue();
  } else if (tab === 'clips') {
    document.getElementById('clips-section').style.display = 'block';
    loadJobHistory();
  }
}

// ============================================================
// SCHEDULER FRONTEND LOGIC
// ============================================================
async function loadSchedulerSettings() {
  try {
    const response = await fetch('/api/scheduler/settings');
    const data = await response.json();
    if (!data.success) return;

    const settings = data.settings;
    document.getElementById('sched-auto-publish').checked = settings.autoPublish;
    document.getElementById('sched-posts-per-day').value = settings.postsPerDay;
    document.getElementById('sched-start-hour').value = settings.startHour;
    document.getElementById('sched-platform-yt').checked = settings.platforms.includes('youtube');
    document.getElementById('sched-platform-ig').checked = settings.platforms.includes('instagram');
    const ttPlatform = document.getElementById('sched-platform-tt');
    if (ttPlatform) ttPlatform.checked = settings.platforms.includes('tiktok');
  } catch (err) {
    console.error('[Scheduler Settings Load Error]', err);
  }
}

async function saveSchedulerSettings() {
  const autoPublish = document.getElementById('sched-auto-publish').checked;
  const postsPerDay = parseInt(document.getElementById('sched-posts-per-day').value) || 2;
  const startHour = parseInt(document.getElementById('sched-start-hour').value) || 9;
  
  const platforms = [];
  if (document.getElementById('sched-platform-yt').checked) platforms.push('youtube');
  if (document.getElementById('sched-platform-ig').checked) platforms.push('instagram');
  const ttPlatform = document.getElementById('sched-platform-tt');
  if (ttPlatform && ttPlatform.checked) platforms.push('tiktok');

  if (platforms.length === 0) {
    showToast('⚠️ Selecione ao menos uma plataforma de destino!', 'error');
    return;
  }

  try {
    const response = await fetch('/api/scheduler/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ autoPublish, postsPerDay, startHour, platforms })
    });

    const data = await response.json();
    if (data.success) {
      showToast('✅ Configurações do agendador salvas!', 'success');
    } else {
      showToast(`❌ ${data.error}`, 'error');
    }
  } catch (err) {
    showToast(`❌ ${err.message}`, 'error');
  }
}

async function loadSchedulerQueue() {
  const list = document.getElementById('scheduler-queue-list');
  try {
    const response = await fetch('/api/scheduler/queue');
    const data = await response.json();
    if (!data.success) return;

    renderQueueList(data.queue);
  } catch (err) {
    list.innerHTML = `<div class="loading-jobs" style="color:var(--text-muted);">Erro ao carregar fila: ${err.message}</div>`;
  }
}

function renderQueueList(queue) {
  const list = document.getElementById('scheduler-queue-list');
  
  if (!queue || queue.length === 0) {
    list.innerHTML = '<div class="loading-jobs">Nenhum clipe agendado na fila.</div>';
    return;
  }

  // Sort queue: pending first, then by scheduled date
  const sortedQueue = queue.sort((a, b) => {
    if (a.status === 'pending' && b.status !== 'pending') return -1;
    if (a.status !== 'pending' && b.status === 'pending') return 1;
    return new Date(a.scheduledFor) - new Date(b.scheduledFor);
  });

  list.innerHTML = sortedQueue.map(item => {
    const scheduledTime = new Date(item.scheduledFor);
    const timeFormatted = scheduledTime.toLocaleString('pt-BR', {
      day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'
    });

    const hasYoutube = item.platforms.includes('youtube');
    const hasInstagram = item.platforms.includes('instagram');
    const hasTiktok = item.platforms.includes('tiktok');

    return `
      <div class="queue-item" id="queue-item-${item.id}">
        <div class="queue-item-info">
          <div class="queue-item-title" title="${item.title}">${item.title}</div>
          <div class="queue-item-meta">
            <span class="queue-status-badge ${item.status}">${formatStatusLabel(item.status)}</span>
            <span>📅 ${timeFormatted}</span>
            <span>📂 ${item.originalName || 'Vídeo original'}</span>
            ${hasYoutube ? '<span class="queue-platform-badge">YouTube</span>' : ''}
            ${hasInstagram ? '<span class="queue-platform-badge">Instagram</span>' : ''}
            ${hasTiktok ? '<span class="queue-platform-badge">TikTok</span>' : ''}
            ${item.error ? `<span style="color:var(--secondary); font-size:10px;" title="${item.error}">⚠️ Erro</span>` : ''}
          </div>
        </div>
        <div class="queue-item-actions">
          ${item.status !== 'published' ? `
            <button class="btn btn-primary" onclick="publishQueueItem('${item.id}')" style="padding: 6px 12px; font-size: 11px;" ${item.status === 'publishing' ? 'disabled' : ''}>
              🚀 Postar Agora
            </button>
          ` : ''}
          <button class="btn btn-secondary" onclick="removeQueueItem('${item.id}')" style="padding: 6px 12px; font-size: 11px; background: rgba(239, 68, 68, 0.1); border-color: rgba(239, 68, 68, 0.2); color:#ef4444;" ${item.status === 'publishing' ? 'disabled' : ''}>
            ✕ Remover
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function formatStatusLabel(status) {
  const labels = {
    pending: 'Agendado',
    publishing: 'Postando...',
    published: 'Postado',
    failed: 'Falhou'
  };
  return labels[status] || status;
}

async function publishQueueItem(itemId) {
  const itemEl = document.getElementById(`queue-item-${itemId}`);
  const btn = itemEl?.querySelector('button');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '⏳ Enviando...';
  }

  showToast('🚀 Iniciando publicação imediata do clipe da fila...', 'info');

  try {
    const response = await fetch(`/api/scheduler/queue/${itemId}/publish`, {
      method: 'POST'
    });
    const data = await response.json();

    if (data.success) {
      showToast('✅ Clipe publicado com sucesso a partir da fila!', 'success');
      loadSchedulerQueue();
    } else {
      showToast(`❌ ${data.error}`, 'error');
      loadSchedulerQueue();
    }
  } catch (err) {
    showToast(`❌ ${err.message}`, 'error');
    loadSchedulerQueue();
  }
}

async function removeQueueItem(itemId) {
  if (!confirm('Deseja realmente remover este clipe da fila de agendamento?')) return;

  try {
    const response = await fetch(`/api/scheduler/queue/${itemId}`, {
      method: 'DELETE'
    });
    const data = await response.json();

    if (data.success) {
      showToast('✅ Item removido da fila.', 'success');
      loadSchedulerQueue();
    } else {
      showToast(`❌ ${data.error}`, 'error');
    }
  } catch (err) {
    showToast(`❌ ${err.message}`, 'error');
  }
}

// Socket.IO Listener for Real-Time Queue Updates
socket.on('queue-update', (data) => {
  console.log('[Queue Update]', data);
  const queueSection = document.getElementById('scheduler-section');
  // Only render if the scheduler view is currently visible/open
  if (queueSection && queueSection.style.display !== 'none') {
    renderQueueList(data.queue);
  }
});

// ============================================================
// INIT
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
  initParticles();
  initUpload();
  initOptions();
  loadJobHistory();
  
  // Load scheduler configurations initially
  loadSchedulerSettings();

  console.log('%c⚡ ClipForge AI', 'font-size: 20px; font-weight: bold; color: #7c3aed;');
  console.log('%cPowered by Groq Whisper + LLaMA 3', 'color: #06b6d4;');
});

