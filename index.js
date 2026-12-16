const { console: log, core, event, mpv, utils, menu, sidebar, overlay } = iina;

// ── State ────────────────────────────────────────────────────────────────────
let startSec = null;
let endSec = null;
let durationSec = 0;
let sbReady = false;
let stateTimer = null;
let setupDone = false;

// Watermark state
let wmImagePath = null;
let wmX = 20;
let wmY = 20;
let wmW = 150;
let wmH = 150;
let wmOverlayW = 1920;
let wmOverlayH = 1080;
let overlayReady = false;
let inWatermarkMode = false;

// ── Bootstrap ────────────────────────────────────────────────────────────────
function doSetup() {
  if (setupDone) return;
  setupDone = true;
  setupSidebar();
  setupOverlay();
  setupMenu();
  refreshDuration();
  startStateTimer();
}
event.on('iina.window-loaded', doSetup);
try { if (core.window.loaded) doSetup(); } catch (_) {}

event.on('iina.file-loaded', () => {
  startSec = null;
  endSec = null;
  if (inWatermarkMode) {
    hideWatermarkOverlay();
    wmImagePath = null;
  }
  refreshDuration();
  pushState();
});

// ── Menu ─────────────────────────────────────────────────────────────────────
function setupMenu() {
  menu.addItem(menu.item('Trim Video', toggleSidebar, { keyBinding: 'Shift+Meta+t' }));
  menu.addItem(menu.item('Add Watermark Image', onAddWatermark));
}

// ── Sidebar ──────────────────────────────────────────────────────────────────
function setupSidebar() {
  sidebar.loadFile('panel.html');
  sidebar.onMessage('ready', () => { sbReady = true; pushState(); });
  sidebar.onMessage('setStart', onSetStart);
  sidebar.onMessage('setEnd', onSetEnd);
  sidebar.onMessage('save', () => { handleSave(); });
  sidebar.onMessage('cancel', onCancel);
  sidebar.onMessage('confirmWatermark', onWatermarkConfirm);
  sidebar.onMessage('cancelWatermark', onWatermarkCancel);
}

function toggleSidebar() {
  refreshDuration();
  try { sidebar.show(); } catch (_) {}
  pushState();
}

// ── Overlay ──────────────────────────────────────────────────────────────────
function setupOverlay() {
  overlay.loadFile('overlay.html');
  overlay.onMessage('ready', () => { overlayReady = true; });
  overlay.onMessage('update', (data) => {
    wmX = data.x;
    wmY = data.y;
    wmW = data.width;
    wmH = data.height;
    if (data.overlayWidth) wmOverlayW = data.overlayWidth;
    if (data.overlayHeight) wmOverlayH = data.overlayHeight;
  });
  overlay.onMessage('confirm', onWatermarkConfirm);
  overlay.onMessage('cancel', onWatermarkCancel);
}

// ── Intent handlers ───────────────────────────────────────────────────────────
function onSetStart() {
  refreshDuration();
  if (durationSec <= 0) { core.osd('No video loaded'); return; }
  startSec = clampToDuration(currentPos());
  if (endSec != null && startSec >= endSec) startSec = Math.max(0, endSec - 0.1);
  pushState();
}

function onSetEnd() {
  refreshDuration();
  if (durationSec <= 0) { core.osd('No video loaded'); return; }
  endSec = clampToDuration(currentPos());
  if (startSec != null && endSec <= startSec) endSec = Math.min(durationSec, startSec + 0.1);
  pushState();
}

function onCancel() {
  startSec = null;
  endSec = null;
  pushState();
  try { sidebar.hide(); } catch (_) {}
}

// ── Image helpers ────────────────────────────────────────────────────────────
async function getImageDimensions(path) {
  try {
    const { stdout } = await utils.exec('/usr/bin/sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', path]);
    const wMatch = (stdout || '').match(/pixelWidth:\s*(\d+)/);
    const hMatch = (stdout || '').match(/pixelHeight:\s*(\d+)/);
    const w = wMatch ? parseInt(wMatch[1], 10) : 0;
    const h = hMatch ? parseInt(hMatch[1], 10) : 0;
    if (w && h) return { width: w, height: h };
  } catch (e) {
    log.log('Failed to get image dimensions: ' + String(e));
  }
  return { width: 0, height: 0 };
}

async function getImageDataURL(path) {
  try {
    const mimeResult = await utils.exec('/usr/bin/file', ['-b', '--mime-type', path]);
    const mime = (mimeResult.stdout || 'image/png').trim();
    const b64Result = await utils.exec('/usr/bin/base64', ['-b', '0', '-i', path]);
    const b64 = (b64Result.stdout || '').trim();
    if (b64) return 'data:' + mime + ';base64,' + b64;
  } catch (e) {
    log.log('Failed to read image as data URL: ' + String(e));
  }
  return null;
}

// ── Watermark handlers ───────────────────────────────────────────────────────
async function onAddWatermark() {
  refreshDuration();
  if (durationSec <= 0) { core.osd('No video loaded'); return; }

  let path;
  try {
    path = utils.chooseFile('Choose a watermark image', {
      allowedFileTypes: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'tif', 'tiff', 'heic']
    });
  } catch (e) {
    core.osd('Could not open file chooser');
    return;
  }
  if (!path) return;

  const dims = await getImageDimensions(path);
  const dataURL = await getImageDataURL(path);

  wmImagePath = path;
  inWatermarkMode = true;
  // Sidebar actions stay clickable: IINA 1.5.2 paints the OSC above the video overlay.
  try { sidebar.show(); } catch (_) {}

  // Size the overlay to the image, scaled down if too large
  if (dims.width && dims.height) {
    const maxSize = 200;
    const ratio = Math.min(maxSize / dims.width, maxSize / dims.height, 1);
    wmW = Math.round(dims.width * ratio);
    wmH = Math.round(dims.height * ratio);
  } else {
    wmW = 150;
    wmH = 150;
  }
  wmX = 20;
  wmY = 20;

  // Show overlay
  try {
    overlay.setClickable(true);
    overlay.show();
  } catch (e) {
    core.osd('Could not show overlay');
    return;
  }

  // Wait for overlay ready then send image
  function sendWhenReady() {
    if (overlayReady) {
      try {
        overlay.postMessage('loadImage', {
          path: wmImagePath,
          dataURL: dataURL,
          x: wmX,
          y: wmY,
          width: wmW,
          height: wmH
        });
      } catch (_) {}
    } else {
      setTimeout(sendWhenReady, 100);
    }
  }
  sendWhenReady();

  pushState();
}

function hideWatermarkOverlay() {
  inWatermarkMode = false;
  try {
    overlay.setClickable(false);
    overlay.hide();
  } catch (_) {}
}

function onWatermarkCancel() {
  hideWatermarkOverlay();
  wmImagePath = null;
  pushState();
}

async function onWatermarkConfirm() {
  if (!wmImagePath) return;

  const inputPath = mpv.getString('path');
  if (!inputPath) { core.osd('No file loaded'); return; }

  const ffmpegPath = resolveFfmpeg();
  if (!ffmpegPath) {
    core.osd('ffmpeg not found — run: brew install ffmpeg');
    return;
  }

  // Get video dimensions
  let videoW = 1920;
  let videoH = 1080;
  try { videoW = mpv.getNumber('width') || 1920; } catch (_) {}
  try { videoH = mpv.getNumber('height') || 1080; } catch (_) {}

  // Scale overlay coords to video coords
  const xPct = wmX / Math.max(1, wmOverlayW);
  const yPct = wmY / Math.max(1, wmOverlayH);
  const wPct = wmW / Math.max(1, wmOverlayW);
  const hPct = wmH / Math.max(1, wmOverlayH);

  const videoX = Math.round(xPct * videoW);
  const videoY = Math.round(yPct * videoH);
  const videoWmW = Math.max(1, Math.round(wPct * videoW));
  const videoWmH = Math.max(1, Math.round(hPct * videoH));

  // Choose output
  const filename = inputPath.split('/').pop();
  const dot = filename.lastIndexOf('.');
  const base = dot >= 0 ? filename.slice(0, dot) : filename;
  const ext = dot >= 0 ? filename.slice(dot + 1) : 'mp4';
  const defaultName = base + '_watermarked.' + ext;

  const lastSlash = inputPath.lastIndexOf('/');
  const originalDir = lastSlash >= 0 ? inputPath.substring(0, lastSlash) : '';
  if (!originalDir) { core.osd('Could not determine original file location'); return; }

  let name = defaultName;
  try {
    const entered = utils.prompt('Save as (file name):');
    if (entered && entered.trim()) {
      name = entered.trim();
      if (name.indexOf('.') === -1) name += '.' + ext;
    }
  } catch (_) {}

  const savePath = originalDir + '/' + name;

  core.osd('Adding watermark…');

  try {
    const filter = '[1:v]scale=' + videoWmW + ':' + videoWmH + '[wm];[0:v][wm]overlay=' + videoX + ':' + videoY;
    const { status, stderr } = await utils.exec(ffmpegPath, [
      '-i', inputPath,
      '-i', wmImagePath,
      '-filter_complex', filter,
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '23',
      '-c:a', 'copy',
      '-movflags', '+faststart',
      '-y',
      savePath
    ]);

    if (status === 0) {
      core.osd('Saved: ' + savePath.split('/').pop());
      hideWatermarkOverlay();
      wmImagePath = null;
    } else {
      log.log('ffmpeg failed: ' + (stderr || '').slice(-500));
      core.osd('Watermark failed (exit ' + status + ')');
    }
  } catch (e) {
    core.osd('Watermark failed: ' + String(e));
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function currentPos() {
  try { return mpv.getNumber('time-pos') || 0; } catch (_) { return 0; }
}

function refreshDuration() {
  try { durationSec = mpv.getNumber('duration') || 0; } catch (_) { durationSec = 0; }
}

function clampToDuration(v) {
  if (durationSec <= 0) return Math.max(0, v);
  return Math.max(0, Math.min(durationSec, v));
}

function pushState() {
  if (!sbReady) return;
  try {
    sidebar.postMessage('state', {
      current: currentPos(),
      start: startSec,
      end: endSec,
      duration: durationSec,
      watermarkMode: inWatermarkMode
    });
  } catch (_) {}
}

function startStateTimer() {
  if (stateTimer) { clearInterval(stateTimer); }
  stateTimer = setInterval(pushState, 200);
}

// ── ffmpeg resolution ─────────────────────────────────────────────────────────
function resolveFfmpeg() {
  try { if (utils.fileInPath('ffmpeg')) return 'ffmpeg'; } catch (_) {}
  const candidates = [
    '/opt/homebrew/bin/ffmpeg',
    '/usr/local/bin/ffmpeg',
    '/opt/local/bin/ffmpeg',
    '/usr/bin/ffmpeg'
  ];
  for (const p of candidates) {
    try { if (utils.fileInPath(p)) return p; } catch (_) {}
  }
  return null;
}

// ── Save (trim) ──────────────────────────────────────────────────────────────
async function handleSave() {
  if (startSec == null || endSec == null || !(endSec > startSec)) {
    core.osd('Set a Start and End point first');
    return;
  }

  const inputPath = mpv.getString('path');
  if (!inputPath) { core.osd('No file loaded'); return; }

  const ffmpegPath = resolveFfmpeg();
  if (!ffmpegPath) {
    core.osd('ffmpeg not found — run: brew install ffmpeg');
    return;
  }

  const filename = inputPath.split('/').pop();
  const dot = filename.lastIndexOf('.');
  const base = dot >= 0 ? filename.slice(0, dot) : filename;
  const ext = dot >= 0 ? filename.slice(dot + 1) : 'mp4';
  const defaultName = base + '_trimmed.' + ext;

  const lastSlash = inputPath.lastIndexOf('/');
  const originalDir = lastSlash >= 0 ? inputPath.substring(0, lastSlash) : '';
  if (!originalDir) { core.osd('Could not determine original file location'); return; }

  let name = defaultName;
  try {
    const entered = utils.prompt('Save as (file name):');
    if (entered && entered.trim()) {
      name = entered.trim();
      if (name.indexOf('.') === -1) name += '.' + ext;
    }
  } catch (_) {}

  const savePath = originalDir + '/' + name;

  core.osd('Trimming…');

  try {
    const { status, stderr } = await utils.exec(ffmpegPath, [
      '-ss', String(startSec),
      '-i', inputPath,
      '-t', String(endSec - startSec),
      '-c', 'copy',
      '-y',
      savePath
    ]);

    if (status === 0) {
      core.osd('Saved: ' + savePath.split('/').pop());
      onCancel();
    } else {
      log.log('ffmpeg failed: ' + (stderr || '').slice(-500));
      core.osd('Trim failed (exit ' + status + ')');
    }
  } catch (e) {
    core.osd('Trim failed: ' + String(e));
  }
}
