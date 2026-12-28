const dropzone = document.getElementById('dropzone');
const fileInput = document.getElementById('fileInput');
const previewWrap = document.getElementById('previewWrap');
const canvas = document.getElementById('previewCanvas');
const ctx = canvas.getContext('2d');
const video = document.getElementById('sourceVideo');

const changeVideoBtn = document.getElementById('changeVideoBtn');
const exportBtn = document.getElementById('exportBtn');

// Player Controls
const playPauseBtn = document.getElementById('playPauseBtn');
const muteBtn = document.getElementById('muteBtn');
const volumeRange = document.getElementById('volumeRange');
const timelineRange = document.getElementById('timelineRange');
const currentTimeEl = document.getElementById('currentTime');
const totalDurationEl = document.getElementById('totalDuration');

// Export Overlay & Cancel
const exportOverlay = document.getElementById('exportOverlay');
const exportProgressBar = document.getElementById('exportProgressBar');
const exportPercent = document.getElementById('exportPercent');
const exportStatusText = document.getElementById('exportStatusText');
const cancelExportBtn = document.getElementById('cancelExportBtn');

const ratioGrid = document.getElementById('ratioGrid');
const modeGroup = document.getElementById('modeGroup');
const blurRange = document.getElementById('blurRange');
const blurValue = document.getElementById('blurValue');
const blurPanel = document.getElementById('blurPanel');

const cropPanel = document.getElementById('cropPanel');
const zoomRange = document.getElementById('zoomRange');
const zoomValue = document.getElementById('zoomValue');
const resetCropBtn = document.getElementById('resetCropBtn');

// Smart Podcast Elements
const smartPanel = document.getElementById('smartPanel');
const smartStatus = document.getElementById('smartStatus');
const scanSpeakersBtn = document.getElementById('scanSpeakersBtn');
const smartLayoutGroup = document.getElementById('smartLayoutGroup');
const splitHighlightChk = document.getElementById('splitHighlightChk');
const smartStyleGroup = document.getElementById('smartStyleGroup');
const smartZoomRange = document.getElementById('smartZoomRange');
const smartZoomValue = document.getElementById('smartZoomValue');
const smartOverrideGroup = document.getElementById('smartOverrideGroup');

// Enhance Elements
const enhanceGroup = document.getElementById('enhanceGroup');

// Export Settings Elements
const resGroup = document.getElementById('resGroup');
const qualityGroup = document.getElementById('qualityGroup');

const infoPanel = document.getElementById('infoPanel');
const infoName = document.getElementById('infoName');
const infoRes = document.getElementById('infoRes');
const infoDur = document.getElementById('infoDur');

// About / Creator Modal Elements
const openAboutBtn = document.getElementById('openAboutBtn');
const closeAboutBtn = document.getElementById('closeAboutBtn');
const aboutModal = document.getElementById('aboutModal');
const creatorPhoto = document.getElementById('creatorPhoto');
const creatorFallback = document.getElementById('creatorFallback');

let currentFile = null;
let targetRatio = 9 / 16;
let framingMode = 'blur'; // 'blur' | 'crop' | 'smart'
let blurPx = 20;

let enhanceMode = 'off'; // 'off' | 'natural' | 'crisp'

let exportHeight = 1080;       // 720 | 1080 | 1440 (2K)
let exportBitrate = 6_000_000;

// Manual Crop state
let panX = 0;
let panY = 0;
let zoom = 1;
let isDragging = false;
let dragStartX = 0;
let dragStartY = 0;
let dragStartPanX = 0;
let dragStartPanY = 0;

// Smart Podcast state
let smartLayout = 'single'; // 'single' | 'split' | 'group'
let smartStyle = 'smooth';  // 'smooth' | 'cut'
let smartZoom = 1.35;
let highlightSplitActive = true;
let smartOverride = 'auto'; // 'auto' | 'left' | 'right'

let faceLandmarker = null;
let detectedSpeakers = []; // [{ id, x, y, w, h, audioChannel, audioCluster }]
let smartTimeline = [];    // [{ time, speakerIndex, speakerId, confidence, camX, camY, camZoom, segmentId }]
let audioAnalysisInfo = { hasAudio: false, isStereo: false, mode: 'visual' };

let isScrubbing = false;
let wasPlayingBeforeScrub = false;
let animationId = null;
let needsRender = true;
let isExporting = false;
let isExportCancelled = false;
let isScanning = false;

// Lightweight blur canvas for 60fps preview
const smallBlurCanvas = document.createElement('canvas');
const smallBlurCtx = smallBlurCanvas.getContext('2d');

function formatTime(sec) {
  if (!isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function getExportLabel() {
  return exportHeight >= 1440 ? '2K' : `${exportHeight}p`;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function getEnhanceFilter(forExport = false) {
  if (enhanceMode === 'natural') {
    return forExport
      ? 'contrast(1.03) saturate(1.04) brightness(1.01) url(#sharpen-natural)'
      : 'contrast(1.03) saturate(1.04) brightness(1.01)';
  }
  if (enhanceMode === 'crisp') {
    return forExport
      ? 'contrast(1.045) saturate(1.06) brightness(1.015) url(#sharpen-crisp)'
      : 'contrast(1.045) saturate(1.06) brightness(1.015)';
  }
  return 'none';
}

// --- About Modal ---
if (openAboutBtn && aboutModal) {
  openAboutBtn.addEventListener('click', () => aboutModal.classList.remove('hidden'));
}
if (closeAboutBtn && aboutModal) {
  closeAboutBtn.addEventListener('click', () => aboutModal.classList.add('hidden'));
}
if (aboutModal) {
  aboutModal.addEventListener('click', (e) => {
    if (e.target === aboutModal) aboutModal.classList.add('hidden');
  });
}

// Creator photo fallback
if (creatorPhoto) {
  const candidatePaths = [
    '/profile.jpg', '/public/profile.jpg', './profile.jpg',
    '/profile.jpeg', '/profile.png', '/public/profile.jpeg', '/public/profile.png'
  ];
  let pathIndex = 0;
  creatorPhoto.addEventListener('error', () => {
    pathIndex++;
    if (pathIndex < candidatePaths.length) {
      creatorPhoto.src = candidatePaths[pathIndex];
    } else {
      creatorPhoto.style.display = 'none';
      if (creatorFallback) creatorFallback.style.display = 'flex';
    }
  });
}

// --- File Upload Handling ---
dropzone.addEventListener('click', () => fileInput.click());
changeVideoBtn.addEventListener('click', () => {
  if (isExporting || isScanning) return;
  fileInput.click();
});

dropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropzone.classList.add('dragover');
});
dropzone.addEventListener('dragleave', () => {
  dropzone.classList.remove('dragover');
});
dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropzone.classList.remove('dragover');
  if (e.dataTransfer.files.length) loadVideoFile(e.dataTransfer.files[0]);
});

fileInput.addEventListener('change', (e) => {
  if (e.target.files.length) {
    loadVideoFile(e.target.files[0]);
    fileInput.value = '';
  }
});

function renderSinglePreviewFrame() {
  if (!video.videoWidth || !video.videoHeight) return;
  const baseSize = 540;
  let cw, ch;
  if (targetRatio < 1) {
    ch = baseSize;
    cw = Math.round(baseSize * targetRatio);
  } else {
    cw = baseSize;
    ch = Math.round(baseSize / targetRatio);
  }
  if (canvas.width !== cw) canvas.width = cw;
  if (canvas.height !== ch) canvas.height = ch;
  renderFrameToContext(ctx, video, cw, ch, video.currentTime, null, false);
}

function loadVideoFile(file) {
  if (!file.type.startsWith('video/') && !file.name.match(/\.(mp4|mov|webm|mkv)$/i)) {
    alert('Please select a valid video file.');
    return;
  }
  currentFile = file;
  detectedSpeakers = [];
  smartTimeline = [];
  audioAnalysisInfo = { hasAudio: false, isStereo: false, mode: 'visual' };

  // Pause & clean old source
  video.pause();
  video.removeAttribute('src');
  video.load();

  const url = URL.createObjectURL(file);
  video.src = url;
  video.preload = 'auto';
  video.load();

  const onReady = async () => {
    video.removeEventListener('loadeddata', onReady);
    video.removeEventListener('canplay', onReady);

    dropzone.classList.add('hidden');
    previewWrap.classList.remove('hidden');
    changeVideoBtn.classList.remove('hidden');
    infoPanel.classList.remove('hidden');
    exportBtn.disabled = false;

    infoName.textContent = file.name;
    infoRes.textContent = `${video.videoWidth} × ${video.videoHeight}`;
    infoDur.textContent = `${video.duration.toFixed(1)} s`;

    timelineRange.max = video.duration || 0;
    timelineRange.value = 0;
    currentTimeEl.textContent = '0:00';
    totalDurationEl.textContent = formatTime(video.duration);
    smartStatus.textContent = 'Click "Scan & Detect Speakers" to analyze video.';

    resetCrop();
    video.volume = Number(volumeRange.value);
    video.muted = false;
    video.currentTime = 0;

    // Wait for seeked to 0 so first frame and audio are locked at 0
    await seekVideoTo(0);
    updatePlayPauseUI();
    updateVolumeUI();
    renderSinglePreviewFrame();

    // Keep paused initially for guaranteed A/V sync; user clicks Play
    startPreviewLoop();
  };

  video.addEventListener('loadeddata', onReady, { once: true });
  video.addEventListener('canplay', onReady, { once: true });
}

// --- Player Controls Logic ---
function updatePlayPauseUI() {
  if (video.ended) {
    playPauseBtn.textContent = '↻';
    playPauseBtn.title = 'Replay';
  } else {
    playPauseBtn.textContent = video.paused ? '▶' : '⏸';
    playPauseBtn.title = 'Play/Pause (Space)';
  }
}

function updateVolumeUI() {
  if (video.muted || video.volume === 0) {
    muteBtn.textContent = '🔇';
  } else if (video.volume < 0.5) {
    muteBtn.textContent = '🔉';
  } else {
    muteBtn.textContent = '🔊';
  }
  volumeRange.value = video.muted ? 0 : video.volume;
}

async function togglePlayPause() {
  if (!currentFile) return;
  if (video.ended) {
    // Replay from 0 with sync
    video.pause();
    video.currentTime = 0;
    await seekVideoTo(0);
    renderSinglePreviewFrame();
    try {
      await video.play();
    } catch (e) {}
    updatePlayPauseUI();
    needsRender = true;
    return;
  }
  if (video.paused) {
    try {
      await video.play();
    } catch (e) {
      console.warn('Play blocked:', e);
    }
  } else {
    video.pause();
  }
  updatePlayPauseUI();
  needsRender = true;
}

playPauseBtn.addEventListener('click', togglePlayPause);

video.addEventListener('play', () => {
  updatePlayPauseUI();
  needsRender = true;
});

video.addEventListener('pause', () => {
  updatePlayPauseUI();
  needsRender = true;
});

video.addEventListener('ended', () => {
  updatePlayPauseUI();
  needsRender = true;
});

video.addEventListener('seeked', () => {
  renderSinglePreviewFrame();
  needsRender = true;
});

video.addEventListener('loadeddata', () => {
  needsRender = true;
});

muteBtn.addEventListener('click', () => {
  video.muted = !video.muted;
  if (!video.muted && video.volume === 0) {
    video.volume = 0.5;
  }
  updateVolumeUI();
});

volumeRange.addEventListener('input', () => {
  const val = Number(volumeRange.value);
  video.volume = val;
  video.muted = val === 0;
  updateVolumeUI();
});

timelineRange.addEventListener('pointerdown', () => {
  isScrubbing = true;
  wasPlayingBeforeScrub = !video.paused;
  if (wasPlayingBeforeScrub) video.pause();
});

timelineRange.addEventListener('input', () => {
  isScrubbing = true;
  const t = Number(timelineRange.value);
  video.currentTime = t;
  currentTimeEl.textContent = formatTime(t);
  needsRender = true;
});

timelineRange.addEventListener('change', async () => {
  const t = Number(timelineRange.value);
  await seekVideoTo(t);
  renderSinglePreviewFrame();
  isScrubbing = false;
  if (wasPlayingBeforeScrub) {
    wasPlayingBeforeScrub = false;
    try {
      await video.play();
    } catch (e) {}
  }
  needsRender = true;
});

timelineRange.addEventListener('pointerup', () => {
  isScrubbing = false;
});

video.addEventListener('timeupdate', () => {
  if (!isScrubbing) {
    timelineRange.value = video.currentTime;
    currentTimeEl.textContent = formatTime(video.currentTime);
  }
});

// --- Keyboard Shortcuts ---
window.addEventListener('keydown', async (e) => {
  if (!currentFile || isExporting || isScanning) return;
  const tag = (e.target.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

  if (e.code === 'Space') {
    e.preventDefault();
    await togglePlayPause();
  } else if (e.code === 'ArrowLeft') {
    e.preventDefault();
    const t = Math.max(0, video.currentTime - 2);
    video.currentTime = t;
    await seekVideoTo(t);
    renderSinglePreviewFrame();
  } else if (e.code === 'ArrowRight') {
    e.preventDefault();
    const t = Math.min(video.duration || 0, video.currentTime + 2);
    video.currentTime = t;
    await seekVideoTo(t);
    renderSinglePreviewFrame();
  }
});

// --- Aspect Ratio & Mode Controls ---
ratioGrid.addEventListener('click', (e) => {
  const btn = e.target.closest('.ratio-btn');
  if (!btn) return;
  ratioGrid.querySelectorAll('.ratio-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  targetRatio = Number(btn.dataset.w) / Number(btn.dataset.h);
  renderSinglePreviewFrame();
  needsRender = true;
});

modeGroup.addEventListener('click', (e) => {
  const btn = e.target.closest('.mode-btn');
  if (!btn) return;
  modeGroup.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  framingMode = btn.dataset.mode;

  blurPanel.classList.toggle('hidden', framingMode !== 'blur');
  cropPanel.classList.toggle('hidden', framingMode !== 'crop');
  smartPanel.classList.toggle('hidden', framingMode !== 'smart');
  renderSinglePreviewFrame();
  needsRender = true;
});

blurRange.addEventListener('input', () => {
  blurPx = Number(blurRange.value);
  blurValue.textContent = blurPx;
  needsRender = true;
});

zoomRange.addEventListener('input', () => {
  zoom = Number(zoomRange.value);
  zoomValue.textContent = zoom.toFixed(2);
  needsRender = true;
});

resetCropBtn.addEventListener('click', () => {
  resetCrop();
  needsRender = true;
});

function resetCrop() {
  panX = 0;
  panY = 0;
  zoom = 1;
  zoomRange.value = 1;
  zoomValue.textContent = '1.00';
  needsRender = true;
}

// --- Enhance Controls ---
enhanceGroup.addEventListener('click', (e) => {
  const btn = e.target.closest('.mode-btn');
  if (!btn) return;
  enhanceGroup.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  enhanceMode = btn.dataset.enhance;
  needsRender = true;
});

// --- Export Settings Controls ---
resGroup.addEventListener('click', (e) => {
  const btn = e.target.closest('.mode-btn');
  if (!btn) return;
  resGroup.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  exportHeight = Number(btn.dataset.res);
});

qualityGroup.addEventListener('click', (e) => {
  const btn = e.target.closest('.mode-btn');
  if (!btn) return;
  qualityGroup.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  exportBitrate = Number(btn.dataset.bitrate);
});

// --- Smart Podcast Controls ---
smartLayoutGroup.addEventListener('click', (e) => {
  const btn = e.target.closest('.mode-btn');
  if (!btn) return;
  smartLayoutGroup.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  smartLayout = btn.dataset.layout;
  needsRender = true;
});

splitHighlightChk.addEventListener('change', () => {
  highlightSplitActive = splitHighlightChk.checked;
  needsRender = true;
});

smartStyleGroup.addEventListener('click', (e) => {
  const btn = e.target.closest('.mode-btn');
  if (!btn) return;
  smartStyleGroup.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  smartStyle = btn.dataset.style;
  needsRender = true;
});

smartZoomRange.addEventListener('input', () => {
  smartZoom = Number(smartZoomRange.value);
  smartZoomValue.textContent = smartZoom.toFixed(2);
  needsRender = true;
});

if (smartOverrideGroup) {
  smartOverrideGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('.mode-btn');
    if (!btn) return;
    smartOverrideGroup.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    smartOverride = btn.dataset.override;
    needsRender = true;
  });
}

// --- Drag to Pan ---
canvas.addEventListener('pointerdown', (e) => {
  if (framingMode !== 'crop') return;
  isDragging = true;
  canvas.classList.add('dragging');
  canvas.setPointerCapture(e.pointerId);
  dragStartX = e.clientX;
  dragStartY = e.clientY;
  dragStartPanX = panX;
  dragStartPanY = panY;
});

canvas.addEventListener('pointermove', (e) => {
  if (!isDragging || framingMode !== 'crop') return;
  const dx = e.clientX - dragStartX;
  const dy = e.clientY - dragStartY;

  const rect = canvas.getBoundingClientRect();
  const sensitivityX = rect.width / 2 || 1;
  const sensitivityY = rect.height / 2 || 1;

  panX = clamp(dragStartPanX + (dx / sensitivityX), -1, 1);
  panY = clamp(dragStartPanY + (dy / sensitivityY), -1, 1);
  needsRender = true;
});

canvas.addEventListener('pointerup', (e) => {
  if (!isDragging) return;
  isDragging = false;
  canvas.classList.remove('dragging');
  if (canvas.hasPointerCapture(e.pointerId)) {
    canvas.releasePointerCapture(e.pointerId);
  }
});

canvas.addEventListener('pointercancel', () => {
  isDragging = false;
  canvas.classList.remove('dragging');
});

// --- MediaPipe Face Landmarker ---
async function ensureFaceLandmarker() {
  if (faceLandmarker) return faceLandmarker;
  smartStatus.textContent = 'Loading AI model (MediaPipe)...';

  const { FilesetResolver, FaceLandmarker } = await import('@mediapipe/tasks-vision');
  const vision = await FilesetResolver.forVisionTasks(
    'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
  );

  try {
    faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath:
          'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
        delegate: 'GPU'
      },
      runningMode: 'VIDEO',
      numFaces: 4,
      outputFaceBlendshapes: true
    });
  } catch (gpuErr) {
    console.warn('GPU delegate failed, falling back to CPU:', gpuErr);
    faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath:
          'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
        delegate: 'CPU'
      },
      runningMode: 'VIDEO',
      numFaces: 4,
      outputFaceBlendshapes: true
    });
  }

  return faceLandmarker;
}

function calcMouthOpenRatio(landmarks) {
  const upper = landmarks[13];
  const lower = landmarks[14];
  const top = landmarks[10];
  const chin = landmarks[152];
  if (!upper || !lower || !top || !chin) return 0;
  const mouthDist = Math.hypot(upper.x - lower.x, upper.y - lower.y);
  const faceHeight = Math.hypot(top.x - chin.x, top.y - chin.y) || 1;
  return mouthDist / faceHeight;
}

function getFaceMetrics(landmarks) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of landmarks) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    x: (minX + maxX) / 2,
    y: (minY + maxY) / 2,
    w: maxX - minX,
    h: maxY - minY
  };
}

function getBlendshapeScore(blendshapesForFace, names) {
  if (!blendshapesForFace) return null;
  const cats = blendshapesForFace.categories || blendshapesForFace.classification || [];
  for (const name of names) {
    const cat = cats.find(c => (c.categoryName || c.displayName || '').toLowerCase() === name.toLowerCase());
    if (cat) return cat.score;
  }
  return null;
}

function seekVideoTo(t) {
  return new Promise((resolve) => {
    if (!isFinite(t)) { resolve(); return; }
    const target = clamp(t, 0, Math.max(0, (video.duration || 0) - 0.001));
    if (Math.abs(video.currentTime - target) < 0.01 && video.readyState >= 2) {
      requestAnimationFrame(() => resolve());
      return;
    }
    const onSeeked = () => {
      video.removeEventListener('seeked', onSeeked);
      requestAnimationFrame(() => resolve());
    };
    video.addEventListener('seeked', onSeeked);
    video.currentTime = target;
  });
}

function nextTick() {
  return new Promise(r => setTimeout(r, 0));
}

// --- Audio Analysis & Speaker Diarization (16kHz downsampled) ---
async function analyzeAudioTrack(file, duration, sampleTimes) {
  try {
    const sampleRate = 16000;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    let audioCtx;
    try {
      audioCtx = new AudioCtx({ sampleRate });
    } catch {
      audioCtx = new AudioCtx();
    }

    const arrayBuffer = await file.arrayBuffer();
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
    const actualRate = audioBuffer.sampleRate;
    const numCh = audioBuffer.numberOfChannels;
    await audioCtx.close();

    if (numCh < 1 || audioBuffer.length === 0) return null;

    const chL = audioBuffer.getChannelData(0);
    const chR = numCh >= 2 ? audioBuffer.getChannelData(1) : chL;
    const len = audioBuffer.length;

    const samples = [];
    let maxAbsPan = 0;
    let voicedCount = 0;

    // First pass: RMS, pan, ZCR, pitch/centroid
    for (let i = 0; i < sampleTimes.length; i++) {
      const t = sampleTimes[i];
      const center = Math.floor(t * actualRate);
      const halfWin = Math.floor(0.28 * actualRate);
      const start = Math.max(0, center - halfWin);
      const end = Math.min(len, center + halfWin);

      let sumL = 0, sumR = 0, zc = 0, prev = 0, count = 0;
      let monoSum = 0;

      if (end <= start) {
        samples.push({ rms: 0, pan: 0, zcr: 0, centroid: 0, pitch: 0, vad: false });
        continue;
      }

      const stride = Math.max(1, Math.floor((end - start) / 3000));
      for (let j = start; j < end; j += stride) {
        const l = chL[j];
        const r = chR[j];
        sumL += l * l;
        sumR += r * r;
        const m = (l + r) * 0.5;
        monoSum += m * m;
        if ((m >= 0 && prev < 0) || (m < 0 && prev >= 0)) zc++;
        prev = m;
        count++;
      }

      const rmsL = Math.sqrt(sumL / Math.max(1, count));
      const rmsR = Math.sqrt(sumR / Math.max(1, count));
      const rms = Math.sqrt(monoSum / Math.max(1, count));
      const pan = (rmsL + rmsR > 1e-6) ? (rmsR - rmsL) / (rmsR + rmsL) : 0;
      const zcr = zc / Math.max(1, count);

      // Short FFT / spectral features on 512 samples
      let centroid = 0;
      let pitch = 0;
      const fftSize = 512;
      const fftStart = Math.max(0, center - fftSize / 2);
      if (fftStart + fftSize < len && rms > 0.003) {
        const buf = new Float32Array(fftSize);
        for (let k = 0; k < fftSize; k++) {
          buf[k] = (chL[fftStart + k] + chR[fftStart + k]) * 0.5;
        }
        // Simple autocorrelation pitch (80Hz - 350Hz)
        const minLag = Math.floor(actualRate / 350);
        const maxLag = Math.floor(actualRate / 80);
        let bestLag = 0, bestCorr = 0;
        for (let lag = minLag; lag <= maxLag; lag += 2) {
          let corr = 0;
          for (let k = 0; k < fftSize - lag; k += 2) {
            corr += buf[k] * buf[k + lag];
          }
          if (corr > bestCorr) {
            bestCorr = corr;
            bestLag = lag;
          }
        }
        if (bestLag > 0 && bestCorr > 0) {
          pitch = actualRate / bestLag; // Hz
        }

        // Spectral centroid via simple DFT bins (downsampled 32 bins)
        const bins = 32;
        let num = 0, den = 0;
        for (let b = 1; b < bins; b++) {
          let re = 0, im = 0;
          const freqBin = b * (actualRate / (2 * fftSize));
          const omega = 2 * Math.PI * (b / fftSize);
          for (let k = 0; k < fftSize; k += 4) {
            re += buf[k] * Math.cos(omega * k);
            im -= buf[k] * Math.sin(omega * k);
          }
          const mag = Math.hypot(re, im);
          num += freqBin * mag;
          den += mag;
        }
        centroid = den > 0 ? num / den : 0;
      }

      samples.push({ rms, pan, zcr, centroid, pitch, vad: false });

      if (rms > 0.008) {
        voicedCount++;
        if (Math.abs(pan) > maxAbsPan) maxAbsPan = Math.abs(pan);
      }
    }

    // Noise floor (20th percentile RMS)
    const rmsList = samples.map(s => s.rms).sort((a, b) => a - b);
    const p20 = rmsList[Math.floor(rmsList.length * 0.2)] || 0.002;
    const vadThresh = Math.max(0.004, p20 * 2.4);

    for (const s of samples) {
      s.vad = s.rms > vadThresh;
    }

    const isStereo = numCh >= 2 && maxAbsPan > 0.06 && voicedCount > 3;

    // Normalize features for mono clustering
    const voicedSamples = samples.filter(s => s.vad);
    let pitchMean = 0, pitchStd = 1, centMean = 0, centStd = 1;
    if (voicedSamples.length > 2) {
      const pitches = voicedSamples.map(s => s.pitch > 60 && s.pitch < 400 ? s.pitch : 150);
      pitchMean = pitches.reduce((a, b) => a + b, 0) / pitches.length;
      pitchStd = Math.sqrt(pitches.reduce((a, b) => a + (b - pitchMean) ** 2, 0) / pitches.length) || 30;

      const cents = voicedSamples.map(s => s.centroid > 100 ? s.centroid : 800);
      centMean = cents.reduce((a, b) => a + b, 0) / cents.length;
      centStd = Math.sqrt(cents.reduce((a, b) => a + (b - centMean) ** 2, 0) / cents.length) || 200;
    }

    for (const s of samples) {
      s.pitchNorm = ((s.pitch > 60 && s.pitch < 400 ? s.pitch : pitchMean) - pitchMean) / pitchStd;
      s.centNorm = ((s.centroid > 100 ? s.centroid : centMean) - centMean) / centStd;
    }

    // If mono, run 2-means clustering on voiced samples (pitchNorm + centNorm + zcr)
    let clusterCenters = null;
    if (!isStereo && voicedSamples.length >= 4) {
      const feat = s => [s.pitchNorm, s.centNorm * 0.6, (s.zcr - 0.08) * 3];
      const f0 = feat(voicedSamples[0]);
      // Init with extremes along pitch+centroid
      let maxDist = -1, second = voicedSamples[0], first = voicedSamples[0];
      for (const s of voicedSamples) {
        const f = feat(s);
        const d = Math.abs(f[0]) + Math.abs(f[1]);
        if (d > maxDist) {
          maxDist = d;
          first = s;
        }
      }
      maxDist = -1;
      for (const s of voicedSamples) {
        const a = feat(s), b = feat(first);
        const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
        if (d > maxDist) {
          maxDist = d;
          second = s;
        }
      }
      let c0 = feat(first);
      let c1 = feat(second);

      for (let iter = 0; iter < 8; iter++) {
        const g0 = [], g1 = [];
        for (const s of voicedSamples) {
          const f = feat(s);
          const d0 = Math.hypot(f[0] - c0[0], f[1] - c0[1], f[2] - c0[2]);
          const d1 = Math.hypot(f[0] - c1[0], f[1] - c1[1], f[2] - c1[2]);
          if (d0 <= d1) g0.push(f); else g1.push(f);
        }
        if (g0.length > 0) c0 = [0, 1, 2].map(k => g0.reduce((a, b) => a + b[k], 0) / g0.length);
        if (g1.length > 0) c1 = [0, 1, 2].map(k => g1.reduce((a, b) => a + b[k], 0) / g1.length);
      }
      clusterCenters = [c0, c1];

      for (const s of samples) {
        if (!s.vad) {
          s.audioClusterScores = [0, 0];
          continue;
        }
        const f = feat(s);
        const d0 = Math.hypot(f[0] - c0[0], f[1] - c0[1], f[2] - c0[2]);
        const d1 = Math.hypot(f[0] - c1[0], f[1] - c1[1], f[2] - c1[2]);
        const w0 = 1 / (d0 + 0.15);
        const w1 = 1 / (d1 + 0.15);
        const sum = w0 + w1;
        s.audioClusterScores = [w0 / sum, w1 / sum];
      }
    }

    return {
      hasAudio: true,
      numChannels: numCh,
      isStereo,
      samples
    };
  } catch (err) {
    console.warn('Audio analysis skipped/failed:', err);
    return null;
  }
}

// --- Deep Scan: Audio + Face Fusion Diarization ---
scanSpeakersBtn.addEventListener('click', scanSpeakers);

async function scanSpeakers() {
  if (!currentFile || isExporting || isScanning) return;

  try {
    isScanning = true;
    scanSpeakersBtn.disabled = true;
    exportBtn.disabled = true;
    const wasPlaying = !video.paused;
    video.pause();

    const landmarker = await ensureFaceLandmarker();
    const duration = video.duration || 1;

    const scanCanvas = document.createElement('canvas');
    const sWidth = 400;
    const sHeight = Math.round(sWidth * (video.videoHeight / video.videoWidth || 1));
    scanCanvas.width = sWidth;
    scanCanvas.height = sHeight;
    const sCtx = scanCanvas.getContext('2d');

    // Uniform timeline grid (~4 Hz, capped at 400 samples)
    const maxSamples = 400;
    const dt = Math.max(0.25, duration / maxSamples);
    const sampleTimes = [];
    for (let t = 0; t < duration - 0.02; t += dt) {
      sampleTimes.push(Math.min(t, duration - 0.02));
    }
    if (sampleTimes.length === 0) sampleTimes.push(0);

    smartStatus.textContent = 'Analyzing audio voice & stereo pan...';
    await nextTick();

    const audioData = await analyzeAudioTrack(currentFile, duration, sampleTimes);

    smartStatus.textContent = 'Detecting faces & lip movement...';
    await nextTick();

    // Visual pass
    const rawFrames = []; // per sample: array of { x, y, w, h, openScore, smileScore }
    for (let i = 0; i < sampleTimes.length; i++) {
      const t = sampleTimes[i];
      await seekVideoTo(t);

      sCtx.drawImage(video, 0, 0, sWidth, sHeight);
      const result = landmarker.detectForVideo(scanCanvas, Math.round(t * 1000));

      const dets = [];
      if (result.faceLandmarks && result.faceLandmarks.length > 0) {
        result.faceLandmarks.forEach((lm, idx) => {
          const box = getFaceMetrics(lm);
          const jawOpen = getBlendshapeScore(result.faceBlendshapes?.[idx], ['jawOpen', 'jaw_open']);
          const mouthRatio = calcMouthOpenRatio(lm);
          const smile = getBlendshapeScore(result.faceBlendshapes?.[idx], ['mouthSmileLeft', 'mouthSmile', 'mouthSmileRight']) || 0;

          let openScore;
          if (jawOpen !== null && jawOpen !== undefined) {
            openScore = jawOpen;
          } else {
            openScore = Math.max(0, (mouthRatio - 0.025) * 11);
          }

          dets.push({
            x: box.x,
            y: box.y,
            w: box.w,
            h: box.h,
            openScore,
            smileScore: smile
          });
        });
      }
      rawFrames.push(dets);

      const pct = Math.min(100, Math.round(((i + 1) / sampleTimes.length) * 85));
      smartStatus.textContent = `Scanning speakers... ${pct}%`;
      if (i % 4 === 0) await nextTick();
    }

    // Cluster faces into stable speaker IDs
    const allFaces = [];
    rawFrames.forEach((dets, idx) => {
      dets.forEach(d => allFaces.push({ ...d, sampleIdx: idx }));
    });

    if (allFaces.length === 0) {
      detectedSpeakers = [{ id: 0, x: 0.5, y: 0.42, w: 0.24, h: 0.34 }];
      smartTimeline = sampleTimes.map((t, i) => ({
        time: t,
        speakerIndex: 0,
        speakerId: 0,
        confidence: 0.5,
        camX: 0.5,
        camY: 0.48,
        camZoom: clamp(smartZoom, 1.05, 1.6),
        segmentId: 0
      }));
      video.currentTime = 0;
      await seekVideoTo(0);
      renderSinglePreviewFrame();
      smartStatus.textContent = 'No clear face detected. Using center focus.';
      return;
    }

    allFaces.sort((a, b) => a.x - b.x);
    const clusters = [];
    const CLUSTER_DIST_X = 0.13;

    for (const f of allFaces) {
      let found = null;
      for (const c of clusters) {
        const dx = Math.abs(c.meanX - f.x);
        const dy = Math.abs(c.meanY - f.y);
        if (dx < CLUSTER_DIST_X && dy < 0.22) {
          found = c;
          break;
        }
      }
      if (!found) {
        found = { faces: [] };
        clusters.push(found);
      }
      found.faces.push(f);
    }

    // Filter tiny noise clusters
    const maxCount = Math.max(...clusters.map(c => c.faces.length));
    const validClusters = clusters.filter(c => c.faces.length >= Math.max(2, maxCount * 0.07));

    const median = (arr) => {
      const s = [...arr].sort((a, b) => a - b);
      const mid = Math.floor(s.length / 2);
      return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
    };

    const speakers = validClusters.map((c, idx) => {
      c.meanX = median(c.faces.map(f => f.x));
      c.meanY = median(c.faces.map(f => f.y));
      return {
        id: idx,
        x: median(c.faces.map(f => f.x)),
        y: median(c.faces.map(f => f.y)),
        w: median(c.faces.map(f => f.w)),
        h: median(c.faces.map(f => f.h))
      };
    });

    speakers.sort((a, b) => a.x - b.x);
    speakers.forEach((sp, idx) => { sp.id = idx; });
    detectedSpeakers = speakers;

    const N = sampleTimes.length;
    const S = detectedSpeakers.length;

    // Visual openness matrix [N][S]
    const visMatrix = Array.from({ length: N }, () => new Array(S).fill(null));
    rawFrames.forEach((dets, i) => {
      dets.forEach(det => {
        let bestK = 0, bestDist = Infinity;
        for (let k = 0; k < S; k++) {
          const dx = Math.abs(det.x - detectedSpeakers[k].x);
          const dy = Math.abs(det.y - detectedSpeakers[k].y);
          const d = dx + dy * 0.4;
          if (d < bestDist) { bestDist = d; bestK = k; }
        }
        if (bestDist < 0.28) {
          if (visMatrix[i][bestK] === null || det.openScore > visMatrix[i][bestK]) {
            visMatrix[i][bestK] = det.openScore;
          }
        }
      });
    });

    // Interpolate missing visual values
    for (let k = 0; k < S; k++) {
      let lastVal = null, lastIdx = -1;
      for (let i = 0; i < N; i++) {
        if (visMatrix[i][k] !== null) {
          if (lastVal !== null && i - lastIdx > 1) {
            for (let j = lastIdx + 1; j < i; j++) {
              const r = (j - lastIdx) / (i - lastIdx);
              visMatrix[j][k] = lerp(lastVal, visMatrix[i][k], r);
            }
          }
          lastVal = visMatrix[i][k];
          lastIdx = i;
        }
      }
      if (lastVal !== null && lastIdx < N - 1) {
        for (let j = lastIdx + 1; j < N; j++) visMatrix[j][k] = lastVal;
      }
      for (let i = 0; i < N; i++) {
        if (visMatrix[i][k] === null) visMatrix[i][k] = 0;
      }
    }

    // Visual speaking activity (motion + peak - smile suppression)
    const W = 2;
    const visualActivity = Array.from({ length: N }, () => new Array(S).fill(0));
    for (let i = 0; i < N; i++) {
      const from = Math.max(0, i - W), to = Math.min(N - 1, i + W);
      for (let k = 0; k < S; k++) {
        const vals = [];
        for (let j = from; j <= to; j++) vals.push(visMatrix[j][k]);
        const maxOpen = Math.max(...vals);
        const meanOpen = vals.reduce((a, b) => a + b, 0) / vals.length;
        let motion = 0;
        for (let j = 1; j < vals.length; j++) motion += Math.abs(vals[j] - vals[j - 1]);
        motion /= Math.max(1, vals.length - 1);

        if (maxOpen < 0.055) {
          visualActivity[i][k] = 0;
        } else {
          visualActivity[i][k] = motion * 3.0 + maxOpen * 0.8 + meanOpen * 0.3;
        }
      }
    }

    // Match audio channels/clusters to visual faces
    let audioMode = 'visual';
    const hasStereo = !!(audioData && audioData.hasAudio && audioData.isStereo);
    const hasClusters = !!(audioData && audioData.hasAudio && !audioData.isStereo && audioData.samples.some(s => s.audioClusterScores));

    // Per-sample audio active scores per visual speaker [N][S]
    const audioSpeakerScore = Array.from({ length: N }, () => new Array(S).fill(0));
    const vadArr = new Array(N).fill(false);

    if (audioData && audioData.hasAudio) {
      audioMode = hasStereo ? 'stereo' : (hasClusters ? 'mono-cluster' : 'mono-vad');

      if (hasStereo && S >= 2) {
        // Correlate each face with Left vs Right pan
        const panArr = audioData.samples.map(s => s.vad ? s.pan : 0);
        const leftAudio = panArr.map(p => p < 0 ? Math.min(1, Math.abs(p) * 2.5) : 0);
        const rightAudio = panArr.map(p => p > 0 ? Math.min(1, Math.abs(p) * 2.5) : 0);

        const corr = (a, b) => {
          const ma = a.reduce((x, y) => x + y, 0) / a.length;
          const mb = b.reduce((x, y) => x + y, 0) / b.length;
          let num = 0, da = 0, db = 0;
          for (let i = 0; i < a.length; i++) {
            num += (a[i] - ma) * (b[i] - mb);
            da += (a[i] - ma) ** 2;
            db += (b[i] - mb) ** 2;
          }
          return (da > 0 && db > 0) ? num / Math.sqrt(da * db) : 0;
        };

        const faceScoresL = [];
        const faceScoresR = [];
        for (let k = 0; k < S; k++) {
          const act = [];
          for (let i = 0; i < N; i++) {
            const from = Math.max(0, i - 1), to = Math.min(N - 1, i + 1);
            let m = 0;
            for (let j = from; j <= to; j++) m = Math.max(m, visualActivity[j][k]);
            act.push(m);
          }
          faceScoresL.push(corr(act, leftAudio));
          faceScoresR.push(corr(act, rightAudio));
        }

        // Greedy assignment of left/right to best face
        let leftFace = 0, rightFace = Math.min(S - 1, 1);
        if (S === 2) {
          if (faceScoresL[1] + faceScoresR[0] > faceScoresL[0] + faceScoresR[1]) {
            leftFace = 1; rightFace = 0;
          }
        } else {
          // >2 faces: pick best match
          leftFace = faceScoresL.indexOf(Math.max(...faceScoresL));
          rightFace = faceScoresR.indexOf(Math.max(...faceScoresR));
          if (rightFace === leftFace && S >= 2) {
            rightFace = leftFace === 0 ? 1 : 0;
          }
        }

        detectedSpeakers[leftFace].audioChannel = 'left';
        detectedSpeakers[rightFace].audioChannel = 'right';

        for (let i = 0; i < N; i++) {
          const a = audioData.samples[i];
          vadArr[i] = a.vad;
          if (!a.vad) continue;

          const absPan = Math.abs(a.pan);
          if (a.pan < -0.03) {
            audioSpeakerScore[i][leftFace] = 0.5 + Math.min(1.5, absPan * 4);
            audioSpeakerScore[i][rightFace] = Math.max(0, 0.25 - absPan);
          } else if (a.pan > 0.03) {
            audioSpeakerScore[i][rightFace] = 0.5 + Math.min(1.5, absPan * 4);
            audioSpeakerScore[i][leftFace] = Math.max(0, 0.25 - absPan);
          } else {
            // Center/mixed voice: moderate for both
            audioSpeakerScore[i][leftFace] = 0.35;
            audioSpeakerScore[i][rightFace] = 0.35;
          }
        }
      } else if (hasClusters && S >= 2) {
        // Mono clustering: map audio cluster 0/1 to faces via visual correlation
        const cl0 = audioData.samples.map(s => s.vad ? s.audioClusterScores[0] : 0);
        const cl1 = audioData.samples.map(s => s.vad ? s.audioClusterScores[1] : 0);

        const corr = (a, b) => {
          const ma = a.reduce((x, y) => x + y, 0) / a.length;
          const mb = b.reduce((x, y) => x + y, 0) / b.length;
          let num = 0, da = 0, db = 0;
          for (let i = 0; i < a.length; i++) {
            num += (a[i] - ma) * (b[i] - mb);
            da += (a[i] - ma) ** 2;
            db += (b[i] - mb) ** 2;
          }
          return (da > 0 && db > 0) ? num / Math.sqrt(da * db) : 0;
        };

        let faceForCluster0 = 0, faceForCluster1 = Math.min(1, S - 1);
        if (S === 2) {
          const act0 = visualActivity.map(row => row[0]);
          const act1 = visualActivity.map(row => row[1]);
          const c00 = corr(act0, cl0) + corr(act1, cl1);
          const c01 = corr(act0, cl1) + corr(act1, cl0);
          if (c01 > c00) {
            faceForCluster0 = 1;
            faceForCluster1 = 0;
          }
        }

        detectedSpeakers[faceForCluster0].audioCluster = 0;
        detectedSpeakers[faceForCluster1].audioCluster = 1;

        for (let i = 0; i < N; i++) {
          const a = audioData.samples[i];
          vadArr[i] = a.vad;
          if (!a.vad || !a.audioClusterScores) continue;
          const s0 = a.audioClusterScores[0];
          const s1 = a.audioClusterScores[1];
          audioSpeakerScore[i][faceForCluster0] = s0 * 1.6;
          audioSpeakerScore[i][faceForCluster1] = s1 * 1.6;
        }
      } else {
        // Mono VAD without clusters: use loudness + visual
        for (let i = 0; i < N; i++) {
          const a = audioData.samples[i];
          vadArr[i] = a.vad;
        }
      }
    } else {
      // No audio decoded: visual only
      audioMode = 'visual';
    }

    // Decide Active Speaker per sample with Sticky Confirmation Window
    const combined = Array.from({ length: N }, () => new Array(S).fill(0));
    for (let i = 0; i < N; i++) {
      for (let k = 0; k < S; k++) {
        const vis = visualActivity[i][k];
        const aud = audioSpeakerScore[i][k];
        if (audioMode === 'stereo' || audioMode === 'mono-cluster') {
          combined[i][k] = aud * 1.8 + vis * 0.9;
        } else if (audioMode === 'mono-vad') {
          combined[i][k] = (vadArr[i] ? vis * 2.0 + 0.2 : 0);
        } else {
          combined[i][k] = vis;
        }
      }
    }

    // Find initial active speaker
    let activeSpeaker = 0;
    let bestInit = -1;
    const initEnd = Math.min(N, 8);
    for (let i = 0; i < initEnd; i++) {
      for (let k = 0; k < S; k++) {
        if (combined[i][k] > bestInit) {
          bestInit = combined[i][k];
          activeSpeaker = k;
        }
      }
    }

    const chosen = new Array(N).fill(activeSpeaker);
    let pendingSpeaker = -1;
    let pendingCount = 0;
    let lastSwitchIdx = -10;
    const REQUIRED_HOLD = 3; // ~0.75s at 4Hz
    const MIN_DWELL = 3;     // ~0.75s minimum stay

    for (let i = 0; i < N; i++) {
      const isVad = vadArr[i];
      const hasAnyVisual = S > 0 && visualActivity[i].some(v => v > 0.08);
      const isSpeechOrVisualActive = isVad || hasAnyVisual || audioMode === 'visual';

      if (!isSpeechOrVisualActive) {
        // Silence: hold current speaker
        chosen[i] = activeSpeaker;
        pendingSpeaker = -1;
        pendingCount = 0;
        continue;
      }

      const curScore = combined[i][activeSpeaker] || 0;

      // Find best alternative speaker
      let bestOther = activeSpeaker;
      let bestOtherScore = -1;
      for (let k = 0; k < S; k++) {
        if (k === activeSpeaker) continue;
        if (combined[i][k] > bestOtherScore) {
          bestOtherScore = combined[i][k];
          bestOther = k;
        }
      }

      // Check silence protection from current speaker
      let curStillSpeaking = false;
      if (audioMode === 'stereo' && hasStereo) {
        const pan = audioData.samples[i].pan;
        const ch = detectedSpeakers[activeSpeaker].audioChannel;
        if (vadArr[i] && ((ch === 'left' && pan < -0.05) || (ch === 'right' && pan > 0.05))) {
          curStillSpeaking = true;
        }
      }
      if (audioMode === 'mono-cluster' && hasClusters && vadArr[i]) {
        const cl = detectedSpeakers[activeSpeaker].audioCluster;
        const sc = audioData.samples[i].audioClusterScores?.[cl] ?? 0;
        if (sc > 0.55) curStillSpeaking = true;
      }

      let shouldSwitch = false;
      if (S > 1 && bestOther !== activeSpeaker && !curStillSpeaking) {
        if (audioMode === 'stereo' || audioMode === 'mono-cluster') {
          const strongOtherAudio = audioSpeakerScore[i][bestOther] > 0.7;
          const curWeak = curScore < 0.35 || audioSpeakerScore[i][activeSpeaker] < 0.2;
          shouldSwitch = strongOtherAudio && (curWeak || bestOtherScore > curScore * 1.45 + 0.25);
        } else {
          shouldSwitch = bestOtherScore > 0.12 && (curScore < 0.06 || bestOtherScore > curScore * 1.8 + 0.1);
        }
      }

      if (shouldSwitch && (i - lastSwitchIdx) >= MIN_DWELL) {
        if (pendingSpeaker === bestOther) {
          pendingCount++;
        } else {
          pendingSpeaker = bestOther;
          pendingCount = 1;
        }
        if (pendingCount >= REQUIRED_HOLD) {
          activeSpeaker = bestOther;
          lastSwitchIdx = i;
          pendingSpeaker = -1;
          pendingCount = 0;
        }
      } else {
        pendingSpeaker = -1;
        pendingCount = 0;
      }

      chosen[i] = activeSpeaker;
    }

    // Post-process segments: merge very short segments (< 0.7s) into neighbors
    const minSegSteps = Math.max(2, Math.round(0.7 / dt));
    let segStart = 0;
    while (segStart < N) {
      let segEnd = segStart;
      while (segEnd < N && chosen[segEnd] === chosen[segStart]) segEnd++;
      if (segEnd - segStart < minSegSteps && segStart > 0) {
        const prevSpk = chosen[segStart - 1];
        for (let j = segStart; j < segEnd; j++) chosen[j] = prevSpk;
      }
      segStart = segEnd;
    }

    // Build Camera Target Path per speaker
    const getSpeakerFramingTarget = (sp) => {
      const faceH = clamp(sp.h || 0.34, 0.14, 0.55);
      const faceW = clamp(sp.w || 0.22, 0.1, 0.5);
      // Slight downward bias so head has top margin & shoulders/hands included
      const targetY = clamp(sp.y + faceH * 0.38, 0.26, 0.66);
      // Auto-fit zoom bounded by user smartZoom & face size
      const autoFitZ = clamp(1 / (Math.max(faceH, 0.22) * 2.15), 1.02, 1.75);
      const baseZoom = clamp(smartZoom * 0.82 + autoFitZ * 0.18, 1.0, 2.2);
      const maxSafeZoom = clamp(1 / (Math.max(faceH, 0.15) * 1.65), 1.05, 2.2);
      const targetZoom = clamp(Math.min(baseZoom, maxSafeZoom), 1.0, 2.2);
      return { x: clamp(sp.x, 0.08, 0.92), y: targetY, zoom: targetZoom };
    };

    const targets = chosen.map(spIdx => getSpeakerFramingTarget(detectedSpeakers[spIdx] || { x: 0.5, y: 0.42, w: 0.24, h: 0.34 }));

    // Precompute Smooth Pan path & segment IDs
    const camX = new Array(N).fill(0.5);
    const camY = new Array(N).fill(0.45);
    const camZoomArr = new Array(N).fill(1.35);
    const segmentIds = new Array(N).fill(0);

    let segId = 0;
    let curCX = targets[0].x;
    let curCY = targets[0].y;
    let curCZ = targets[0].zoom;

    for (let i = 0; i < N; i++) {
      if (i > 0 && chosen[i] !== chosen[i - 1]) {
        segId++;
      }
      segmentIds[i] = segId;

      const tgt = targets[i];
      if (i === 0) {
        curCX = tgt.x;
        curCY = tgt.y;
        curCZ = tgt.zoom;
      } else if (smartStyle === 'cut') {
        if (chosen[i] !== chosen[i - 1]) {
          curCX = tgt.x;
          curCY = tgt.y;
          curCZ = tgt.zoom;
        } else {
          // Within same speaker, gentle stabilization
          const alpha = 0.18;
          curCX = lerp(curCX, tgt.x, alpha);
          curCY = lerp(curCY, tgt.y, alpha);
          curCZ = lerp(curCZ, tgt.zoom, alpha * 0.5);
        }
      } else {
        // Smooth Pan: time-constant ~0.65s
        const stepDt = sampleTimes[i] - sampleTimes[i - 1];
        const alpha = 1 - Math.exp(-Math.max(0.05, stepDt) / 0.65);
        curCX = lerp(curCX, tgt.x, alpha);
        curCY = lerp(curCY, tgt.y, alpha);
        curCZ = lerp(curCZ, tgt.zoom, alpha * 0.45);
      }
      camX[i] = curCX;
      camY[i] = curCY;
      camZoomArr[i] = curCZ;
    }

    smartTimeline = sampleTimes.map((t, i) => ({
      time: t,
      speakerIndex: chosen[i],
      speakerId: detectedSpeakers[chosen[i]]?.id ?? chosen[i],
      confidence: Math.min(1, (combined[i][chosen[i]] || 0) / 2),
      camX: camX[i],
      camY: camY[i],
      camZoom: camZoomArr[i],
      segmentId: segmentIds[i]
    }));

    audioAnalysisInfo = {
      hasAudio: !!(audioData && audioData.hasAudio),
      isStereo: hasStereo,
      mode: audioMode
    };

    const modeDesc =
      audioMode === 'stereo' ? 'Stereo Audio + Lip Sync' :
      audioMode === 'mono-cluster' ? 'Mono Voice Cluster + Lip Sync' :
      audioMode === 'mono-vad' ? 'Mono VAD + Lip Sync' : 'Visual Lip Sync';

    smartStatus.textContent = `✅ ${detectedSpeakers.length} speaker(s) locked • ${modeDesc}`;

    video.currentTime = 0;
    await seekVideoTo(0);
    renderSinglePreviewFrame();
    if (wasPlaying) {
      try { await video.play(); } catch (e) {}
    }

  } catch (err) {
    console.error('Scan failed:', err);
    smartStatus.textContent = 'Scan error: ' + (err.message || err);
  } finally {
    isScanning = false;
    scanSpeakersBtn.disabled = false;
    exportBtn.disabled = false;
  }
}

function getSmartStateAtTime(timeSec) {
  const N = smartTimeline.length;

  // Override lock
  if (smartOverride !== 'auto' && detectedSpeakers.length > 0) {
    const idx = smartOverride === 'left' ? 0 : Math.min(detectedSpeakers.length - 1, 1);
    const sp = detectedSpeakers[idx];
    const faceH = clamp(sp.h || 0.34, 0.14, 0.55);
    const targetY = clamp(sp.y + faceH * 0.38, 0.26, 0.66);
    const z = clamp(smartZoom, 1.0, 2.2);
    return {
      x: clamp(sp.x, 0.08, 0.92),
      y: targetY,
      zoom: z,
      speakerIndex: idx,
      segmentId: idx
    };
  }

  if (N === 0) {
    const sp = detectedSpeakers[0] || { x: 0.5, y: 0.42, h: 0.34 };
    const faceH = clamp(sp.h || 0.34, 0.14, 0.55);
    return {
      x: sp.x ?? 0.5,
      y: clamp((sp.y ?? 0.42) + faceH * 0.38, 0.26, 0.66),
      zoom: clamp(smartZoom, 1.0, 2.2),
      speakerIndex: 0,
      segmentId: 0
    };
  }

  if (timeSec <= smartTimeline[0].time) {
    const f = smartTimeline[0];
    return { x: f.camX, y: f.camY, zoom: f.camZoom, speakerIndex: f.speakerIndex, segmentId: f.segmentId };
  }
  if (timeSec >= smartTimeline[N - 1].time) {
    const l = smartTimeline[N - 1];
    return { x: l.camX, y: l.camY, zoom: l.camZoom, speakerIndex: l.speakerIndex, segmentId: l.segmentId };
  }

  let lo = 0, hi = N - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (smartTimeline[mid].time <= timeSec) lo = mid;
    else hi = mid;
  }

  const cur = smartTimeline[lo];
  const next = smartTimeline[hi];
  const span = Math.max(0.001, next.time - cur.time);
  const ratio = clamp((timeSec - cur.time) / span, 0, 1);

  if (smartStyle === 'cut') {
    if (cur.speakerIndex !== next.speakerIndex) {
      // Hard cut exactly at segment boundary; hold previous until near next sample boundary
      return {
        x: cur.camX,
        y: cur.camY,
        zoom: cur.camZoom,
        speakerIndex: cur.speakerIndex,
        segmentId: cur.segmentId
      };
    }
    return {
      x: lerp(cur.camX, next.camX, ratio),
      y: lerp(cur.camY, next.camY, ratio),
      zoom: lerp(cur.camZoom, next.camZoom, ratio),
      speakerIndex: cur.speakerIndex,
      segmentId: cur.segmentId
    };
  }

  // Smooth pan interpolation
  return {
    x: lerp(cur.camX, next.camX, ratio),
    y: lerp(cur.camY, next.camY, ratio),
    zoom: lerp(cur.camZoom, next.camZoom, ratio),
    speakerIndex: cur.speakerIndex,
    segmentId: cur.segmentId
  };
}

// --- Preview Loop (draws latest video frame in sync with native audio) ---
function startPreviewLoop() {
  if (animationId) cancelAnimationFrame(animationId);

  function render() {
    if (video.videoWidth && video.videoHeight) {
      if (!video.paused || needsRender) {
        needsRender = false;
        const baseSize = 540;
        let cw, ch;
        if (targetRatio < 1) {
          ch = baseSize;
          cw = Math.round(baseSize * targetRatio);
        } else {
          cw = baseSize;
          ch = Math.round(baseSize / targetRatio);
        }

        if (canvas.width !== cw) canvas.width = cw;
        if (canvas.height !== ch) canvas.height = ch;

        renderFrameToContext(ctx, video, cw, ch, video.currentTime, null, false);
      }
    }
    animationId = requestAnimationFrame(render);
  }

  render();
}

function renderFrameToContext(targetCtx, source, cw, ch, timeSec = 0, blurOverride = null, forExport = false) {
  targetCtx.imageSmoothingEnabled = true;
  targetCtx.imageSmoothingQuality = 'high';
  targetCtx.clearRect(0, 0, cw, ch);

  const enhanceFilter = getEnhanceFilter(forExport);

  if (framingMode === 'blur') {
    const b = blurOverride !== null ? blurOverride : blurPx;
    // Fast downscale blur for both preview and export (smooth & lag-free)
    const smallW = forExport ? 180 : clamp(Math.round(140 - b * 1.6), 48, 128);
    const smallH = Math.max(48, Math.round(smallW * (ch / cw)));
    if (smallBlurCanvas.width !== smallW || smallBlurCanvas.height !== smallH) {
      smallBlurCanvas.width = smallW;
      smallBlurCanvas.height = smallH;
    }
    smallBlurCtx.imageSmoothingEnabled = true;
    smallBlurCtx.imageSmoothingQuality = 'high';
    smallBlurCtx.save();
    if (forExport) {
      smallBlurCtx.filter = `blur(${Math.max(1.5, b * 0.22)}px)`;
    }
    drawCoverToCtx(smallBlurCtx, source, smallW, smallH, 0, 0, 1, 'none');
    smallBlurCtx.restore();

    targetCtx.drawImage(smallBlurCanvas, 0, 0, cw, ch);

    targetCtx.fillStyle = 'rgba(0,0,0,0.15)';
    targetCtx.fillRect(0, 0, cw, ch);

    drawContainToCtx(targetCtx, source, cw, ch, enhanceFilter);
  } else if (framingMode === 'crop') {
    drawCoverToCtx(targetCtx, source, cw, ch, panX, panY, zoom, enhanceFilter);
  } else if (framingMode === 'smart') {
    drawSmartFrame(targetCtx, source, cw, ch, timeSec, enhanceFilter);
  }
}

function drawSmartFrame(targetCtx, source, cw, ch, timeSec, enhanceFilter = 'none') {
  const sw = source.videoWidth || source.displayWidth || source.width;
  const sh = source.videoHeight || source.displayHeight || source.height;

  const state = getSmartStateAtTime(timeSec);

  // Group mode: fit all detected faces naturally
  if (smartLayout === 'group') {
    if (detectedSpeakers.length >= 2) {
      let minX = 1, maxX = 0, minY = 1, maxY = 0;
      for (const sp of detectedSpeakers) {
        const hw = (sp.w || 0.22) * 0.6;
        const hh = (sp.h || 0.34) * 1.15;
        minX = Math.min(minX, sp.x - hw);
        maxX = Math.max(maxX, sp.x + hw);
        minY = Math.min(minY, sp.y - hh);
        maxY = Math.max(maxY, sp.y + hh);
      }
      minX = clamp(minX - 0.06, 0, 1);
      maxX = clamp(maxX + 0.06, 0, 1);
      minY = clamp(minY - 0.06, 0, 1);
      maxY = clamp(maxY + 0.06, 0, 1);

      const boxW = Math.max(0.25, maxX - minX);
      const boxH = Math.max(0.35, maxY - minY);
      const cx = (minX + maxX) / 2;
      const cy = clamp((minY + maxY) / 2 + 0.06, 0.2, 0.75);

      // Scale so box fits inside cw x ch
      const baseScale = Math.max(cw / sw, ch / sh);
      const fitScale = Math.min(cw / (sw * boxW), ch / (sh * boxH)) * 0.92;
      const scale = clamp(Math.max(fitScale, baseScale), baseScale, baseScale * 2.0);
      const nw = sw * scale;
      const nh = sh * scale;
      let ox = cw / 2 - cx * nw;
      let oy = ch / 2 - cy * nh;
      ox = Math.min(0, Math.max(cw - nw, ox));
      oy = Math.min(0, Math.max(ch - nh, oy));

      targetCtx.save();
      targetCtx.filter = enhanceFilter;
      targetCtx.drawImage(source, ox, oy, nw, nh);
      targetCtx.restore();
    } else {
      drawCoverToCtx(targetCtx, source, cw, ch, 0, 0, clamp(smartZoom, 1, 1.5), enhanceFilter);
    }
    return;
  }

  // Split 2: stable left speaker top, right speaker bottom
  if (smartLayout === 'split' && detectedSpeakers.length >= 2) {
    const spTop = detectedSpeakers[0];
    const spBottom = detectedSpeakers[1];
    const midY = Math.round(ch / 2);
    const gap = 3;
    const topH = midY - gap / 2;
    const bottomH = ch - midY - gap / 2;

    const activeIdx = state.speakerIndex;

    const drawSpeakerBox = (speaker, boxY, boxH, isActive) => {
      const faceH = clamp(speaker.h || 0.34, 0.14, 0.55);
      const targetX = clamp(speaker.x, 0.08, 0.92);
      const targetY = clamp(speaker.y + faceH * 0.42, 0.26, 0.68);

      const baseScale = Math.max(cw / sw, boxH / sh);
      const autoFit = clamp(1 / (Math.max(faceH, 0.2) * 2.3), 1.0, 1.7);
      const scale = baseScale * clamp(Math.max(1.1, smartZoom * 0.85 + autoFit * 0.15), 1.05, 2.1);
      const nw = sw * scale;
      const nh = sh * scale;

      let ox = cw / 2 - targetX * nw;
      let oy = boxY + boxH / 2 - targetY * nh;
      ox = Math.min(0, Math.max(cw - nw, ox));
      oy = Math.min(boxY, Math.max(boxY + boxH - nh, oy));

      targetCtx.save();
      targetCtx.beginPath();
      targetCtx.rect(0, boxY, cw, boxH);
      targetCtx.clip();
      targetCtx.filter = enhanceFilter;
      targetCtx.drawImage(source, ox, oy, nw, nh);
      targetCtx.restore();

      if (highlightSplitActive && isActive) {
        const border = Math.max(3, Math.round(cw * 0.006));
        targetCtx.save();
        targetCtx.strokeStyle = '#00e5a0';
        targetCtx.lineWidth = border;
        targetCtx.shadowColor = 'rgba(0, 229, 160, 0.7)';
        targetCtx.shadowBlur = border * 2;
        targetCtx.strokeRect(border / 2, boxY + border / 2, cw - border, boxH - border);
        targetCtx.restore();
      }
    };

    drawSpeakerBox(spTop, 0, topH, activeIdx === 0);
    drawSpeakerBox(spBottom, midY + gap / 2, bottomH, activeIdx === 1);

    targetCtx.fillStyle = 'rgba(0,0,0,0.75)';
    targetCtx.fillRect(0, midY - gap / 2, cw, gap);
    return;
  }

  // Single Active Speaker Focus
  const scale = Math.max(cw / sw, ch / sh) * clamp(state.zoom || smartZoom, 1.0, 2.2);
  const nw = sw * scale;
  const nh = sh * scale;

  const targetX = clamp(state.x, 0.05, 0.95);
  const targetY = clamp(state.y, 0.2, 0.78);

  let ox = cw / 2 - targetX * nw;
  let oy = ch / 2 - targetY * nh;

  ox = Math.min(0, Math.max(cw - nw, ox));
  oy = Math.min(0, Math.max(ch - nh, oy));

  targetCtx.save();
  targetCtx.filter = enhanceFilter;
  targetCtx.drawImage(source, ox, oy, nw, nh);
  targetCtx.restore();
}

function drawCoverToCtx(targetCtx, source, cw, ch, pX = 0, pY = 0, z = 1, filterStr = 'none') {
  const sw = source.videoWidth || source.displayWidth || source.width;
  const sh = source.videoHeight || source.displayHeight || source.height;

  const scale = Math.max(cw / sw, ch / sh) * z;
  const nw = sw * scale;
  const nh = sh * scale;

  const maxOffsetX = Math.max(0, (nw - cw) / 2);
  const maxOffsetY = Math.max(0, (nh - ch) / 2);

  const ox = (cw - nw) / 2 + pX * maxOffsetX;
  const oy = (ch - nh) / 2 + pY * maxOffsetY;

  targetCtx.save();
  if (filterStr && filterStr !== 'none') {
    targetCtx.filter = filterStr;
  }
  targetCtx.drawImage(source, ox, oy, nw, nh);
  targetCtx.restore();
}

function drawContainToCtx(targetCtx, source, cw, ch, filterStr = 'none') {
  const sw = source.videoWidth || source.displayWidth || source.width;
  const sh = source.videoHeight || source.displayHeight || source.height;
  const scale = Math.min(cw / sw, ch / sh);
  const nw = sw * scale;
  const nh = sh * scale;
  const ox = (cw - nw) / 2;
  const oy = (ch - nh) / 2;

  targetCtx.save();
  if (filterStr && filterStr !== 'none') {
    targetCtx.filter = filterStr;
  }
  targetCtx.drawImage(source, ox, oy, nw, nh);
  targetCtx.restore();
}

// --- MP4 EXPORT ENGINE (Sync-preserving Audio Copy / AAC Transcode) ---
exportBtn.addEventListener('click', exportVideo);

cancelExportBtn.addEventListener('click', () => {
  if (!isExporting) return;
  isExportCancelled = true;
  cancelExportBtn.disabled = true;
  cancelExportBtn.textContent = 'Cancelling...';
  if (exportStatusText) exportStatusText.textContent = 'Stopping export, please wait...';
});

async function exportVideo() {
  if (!currentFile || isExporting || isScanning) return;

  isExportCancelled = false;
  let exportCanvas = null;

  try {
    isExporting = true;
    exportBtn.disabled = true;
    changeVideoBtn.disabled = true;
    video.pause();

    if (exportOverlay) exportOverlay.classList.remove('hidden');
    if (exportStatusText) exportStatusText.textContent = `Preparing ${getExportLabel()} export...`;
    cancelExportBtn.disabled = false;
    cancelExportBtn.textContent = 'Cancel Export';
    updateExportProgress(0);

    const MB = await import('mediabunny');
    const {
      Input, BlobSource, ALL_FORMATS, Output, Mp4OutputFormat, BufferTarget,
      CanvasSource, VideoSampleSink, EncodedPacketSink, EncodedAudioPacketSource,
      EncodedPacket, AudioSampleSink
    } = MB;

    const baseSize = exportHeight;
    let outW, outH;
    if (targetRatio < 1) {
      outH = baseSize;
      outW = Math.round((baseSize * targetRatio) / 2) * 2;
    } else {
      outW = baseSize;
      outH = Math.round((baseSize / targetRatio) / 2) * 2;
    }

    exportCanvas = document.createElement('canvas');
    exportCanvas.width = outW;
    exportCanvas.height = outH;
    exportCanvas.style.position = 'fixed';
    exportCanvas.style.left = '-9999px';
    exportCanvas.style.top = '-9999px';
    document.body.appendChild(exportCanvas);
    const exportCtx = exportCanvas.getContext('2d');

    const input = new Input({
      source: new BlobSource(currentFile),
      formats: ALL_FORMATS
    });

    const videoTrack = await input.getPrimaryVideoTrack();
    if (!videoTrack) throw new Error('No video track found.');
    const duration = await videoTrack.computeDuration();
    const audioTrack = await input.getPrimaryAudioTrack();

    if (isExportCancelled) throw new Error('EXPORT_CANCELLED');

    const output = new Output({
      format: new Mp4OutputFormat(),
      target: new BufferTarget()
    });

    const effectiveBitrate = Math.round(exportBitrate * Math.max(1, exportHeight / 1080));

    const canvasSource = new CanvasSource(exportCanvas, {
      codec: 'avc',
      bitrate: effectiveBitrate
    });
    output.addVideoTrack(canvasSource);

    // Decide audio handling: AAC/MP3 stream copy if compatible, else WebCodecs AAC/Opus transcode
    let audioMode = 'none';
    let audioSource = null;
    let audioDecoderConfig = null;
    let transcodeCodec = null; // 'aac' | 'opus'

    if (audioTrack) {
      const codecLower = (audioTrack.codec || '').toLowerCase();
      if (typeof audioTrack.getDecoderConfig === 'function') {
        try { audioDecoderConfig = await audioTrack.getDecoderConfig(); } catch {}
      }

      const isMp4CopyCompatible =
        (codecLower.includes('aac') || codecLower.includes('mp3')) &&
        audioDecoderConfig;

      if (isMp4CopyCompatible) {
        audioMode = 'copy';
        audioSource = new EncodedAudioPacketSource(audioTrack.codec);
        output.addAudioTrack(audioSource);
      } else if (typeof AudioEncoder !== 'undefined') {
        // Transcode to AAC (preferred) or Opus fallback
        const sampleRate = audioTrack.sampleRate || 48000;
        const channels = Math.min(2, Math.max(1, audioTrack.numberOfChannels || 2));

        const aacConfig = {
          codec: 'mp4a.40.2',
          sampleRate,
          numberOfChannels: channels,
          bitrate: 128000
        };
        let supported = false;
        try {
          const res = await AudioEncoder.isConfigSupported(aacConfig);
          supported = !!(res && res.supported);
        } catch {}

        if (supported) {
          audioMode = 'transcode-aac';
          transcodeCodec = 'aac';
          audioSource = new EncodedAudioPacketSource('aac');
          output.addAudioTrack(audioSource);
        } else {
          const opusConfig = {
            codec: 'opus',
            sampleRate: 48000,
            numberOfChannels: channels,
            bitrate: 128000
          };
          try {
            const res = await AudioEncoder.isConfigSupported(opusConfig);
            if (res && res.supported) {
              audioMode = 'transcode-opus';
              transcodeCodec = 'opus';
              audioSource = new EncodedAudioPacketSource('opus');
              output.addAudioTrack(audioSource);
            }
          } catch {}
        }
      }
    }

    await output.start();

    // Start audio pipeline
    let audioPromise = Promise.resolve();
    if (audioTrack && audioSource && audioMode === 'copy') {
      const audioSink = new EncodedPacketSink(audioTrack);
      let decoderConfig = audioDecoderConfig || {
        codec: audioTrack.codec,
        sampleRate: audioTrack.sampleRate || 48000,
        numberOfChannels: audioTrack.numberOfChannels || 2
      };

      audioPromise = (async () => {
        let first = true;
        for await (const packet of audioSink.packets()) {
          if (isExportCancelled) throw new Error('EXPORT_CANCELLED');
          // Preserve exact original packet timestamps for sync
          if (first) {
            await audioSource.add(packet, { decoderConfig });
            first = false;
          } else {
            await audioSource.add(packet);
          }
        }
        await audioSource.close();
      })();
    } else if (audioTrack && audioSource && (audioMode === 'transcode-aac' || audioMode === 'transcode-opus')) {
      audioPromise = (async () => {
        const sampleRate = audioTrack.sampleRate || 48000;
        const channels = Math.min(2, Math.max(1, audioTrack.numberOfChannels || 2));
        const encoderConfig = transcodeCodec === 'aac'
          ? { codec: 'mp4a.40.2', sampleRate, numberOfChannels: channels, bitrate: 128000 }
          : { codec: 'opus', sampleRate: 48000, numberOfChannels: channels, bitrate: 128000 };

        let writeChain = Promise.resolve();
        let latestDecoderConfig = null;
        let firstPacketSent = false;
        let encodeError = null;

        const encoder = new AudioEncoder({
          output: (chunk, meta) => {
            if (meta && meta.decoderConfig) {
              latestDecoderConfig = meta.decoderConfig;
            }
            const byteArr = new Uint8Array(chunk.byteLength);
            chunk.copyTo(byteArr);
            const ts = chunk.timestamp / 1e6;
            const dur = (chunk.duration || 0) / 1e6;

            writeChain = writeChain.then(async () => {
              if (isExportCancelled) throw new Error('EXPORT_CANCELLED');
              const pkt = new EncodedPacket(byteArr, 'key', ts, dur);
              if (!firstPacketSent && latestDecoderConfig) {
                await audioSource.add(pkt, { decoderConfig: latestDecoderConfig });
                firstPacketSent = true;
              } else {
                await audioSource.add(pkt);
              }
            }).catch(err => {
              if (err && err.message === 'EXPORT_CANCELLED') encodeError = err;
              else console.warn('Audio packet write error:', err);
            });
          },
          error: (e) => {
            encodeError = e;
          }
        });

        encoder.configure(encoderConfig);

        const audioSink = new AudioSampleSink(audioTrack);
        for await (const sample of audioSink.samples()) {
          if (isExportCancelled) {
            if (typeof sample.close === 'function') sample.close();
            throw new Error('EXPORT_CANCELLED');
          }
          if (encodeError) throw encodeError;

          const audioData = typeof sample.toAudioData === 'function' ? sample.toAudioData() : null;
          if (audioData) {
            encoder.encode(audioData);
            audioData.close();
          }
          if (typeof sample.close === 'function') sample.close();
        }

        await encoder.flush();
        encoder.close();
        await writeChain;
        await audioSource.close();
        if (encodeError) throw encodeError;
      })();
    }

    // Video frame loop
    const videoSink = new VideoSampleSink(videoTrack);
    const exportBlur = framingMode === 'blur' ? blurPx * (exportHeight / 720) : null;

    for await (const sample of videoSink.samples()) {
      if (isExportCancelled) {
        if (typeof sample.close === 'function') sample.close();
        throw new Error('EXPORT_CANCELLED');
      }

      const img = typeof sample.toVideoFrame === 'function'
        ? sample.toVideoFrame()
        : sample;

      renderFrameToContext(
        exportCtx,
        img,
        outW,
        outH,
        sample.timestamp,
        exportBlur,
        true
      );

      // Preserve exact source sample timestamp for perfect A/V sync
      await canvasSource.add(sample.timestamp, sample.duration);

      if (img && typeof img.close === 'function') img.close();
      if (typeof sample.close === 'function') sample.close();

      const progress = duration > 0 ? Math.min(1, sample.timestamp / duration) : 0;
      updateExportProgress(progress, sample.timestamp, duration);
    }

    if (isExportCancelled) throw new Error('EXPORT_CANCELLED');

    await audioPromise;
    await canvasSource.close();
    await output.finalize();

    updateExportProgress(1, duration, duration);

    const buffer = output.target.buffer;
    const blob = new Blob([buffer], { type: 'video/mp4' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = `vidframe-studio-${getExportLabel()}-${Date.now()}.mp4`;
    document.body.appendChild(a);
    a.click();
    a.remove();

    setTimeout(() => URL.revokeObjectURL(url), 10000);

  } catch (err) {
    if (err && err.message === 'EXPORT_CANCELLED') {
      console.log('Export cancelled by user.');
    } else {
      console.error('Export failed:', err);
      alert('Export error: ' + (err.message || err));
    }
  } finally {
    if (exportCanvas && exportCanvas.parentNode) {
      exportCanvas.parentNode.removeChild(exportCanvas);
    }
    if (exportOverlay) exportOverlay.classList.add('hidden');
    exportBtn.disabled = false;
    changeVideoBtn.disabled = false;
    cancelExportBtn.disabled = false;
    cancelExportBtn.textContent = 'Cancel Export';
    isExporting = false;
    isExportCancelled = false;
  }
}

function updateExportProgress(p, currentSec = null, totalSec = null) {
  const pct = Math.round(p * 100);
  if (exportProgressBar) exportProgressBar.style.width = `${pct}%`;
  if (exportPercent) exportPercent.textContent = `${pct}%`;
  if (exportStatusText && totalSec !== null) {
    const curStr = currentSec !== null ? formatTime(currentSec) : '0:00';
    exportStatusText.textContent = `Rendering ${getExportLabel()} • ${curStr} / ${formatTime(totalSec)}`;
  }
}