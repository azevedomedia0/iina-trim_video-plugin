const { console: log, core, event, mpv, overlay, utils, menu, input } = iina;

let trimOpen = false;
let overlayReady = false;
let pendingInit = null;
let setupDone = false;
let timeObserver = null;
let thumbDir = null;
let trimDuration = 0;

// ── Bootstrap ──────────────────────────────────────────────────────────────

function doSetup() {
  if (setupDone) return;
  setupDone = true;
  setupOverlay();
  setupMenu();
  setupKeyBindings();
}

event.on('iina.window-loaded', doSetup);
try { if (core.window.loaded) doSetup(); } catch (_) {}

// ── Menu ───────────────────────────────────────────────────────────────────

function setupMenu() {
  const item = menu.item('Trim Video…', toggleTrim, { keyBinding: 'Shift+Meta+t' });
  menu.addItem(item);
}

// ── Overlay ────────────────────────────────────────────────────────────────

function setupOverlay() {
  overlay.loadFile('overlay.html');

  overlay.onMessage('ready', () => {
    overlayReady = true;
    if (pendingInit) {
      overlay.postMessage('init', pendingInit);
      pendingInit = null;
    }
  });

  overlay.onMessage('save', async ({ start, end }) => {
    await handleSave(start, end);
  });

  overlay.onMessage('cancel', () => {
    closeTrim();
  });

  overlay.onMessage('seek', ({ pos }) => {
    try { mpv.set('time-pos', pos); } catch (_) {}
  });

  overlay.onMessage('loop', ({ start, end, seekTo }) => {
    setTrimLoop(start, end);
    if (seekTo != null) {
      try { mpv.set('time-pos', seekTo); } catch (_) {}
    }
  });
}

// ── Key bindings ───────────────────────────────────────────────────────────

function setupKeyBindings() {
  input.onKeyDown('ESC', () => {
    if (trimOpen) { closeTrim(); return true; }
  });
  input.onKeyDown('ENTER', () => {
    if (trimOpen) { overlay.postMessage('triggerSave', {}); return true; }
  });
  input.onKeyDown('Shift+LEFT', () => {
    if (!trimOpen || trimDuration <= 0) return false;
    let pos = 0;
    try { pos = mpv.getNumber('time-pos') || 0; } catch (_) {}
    overlay.postMessage('setStart', { frac: pos / trimDuration });
    return true;
  });
  input.onKeyDown('Shift+RIGHT', () => {
    if (!trimOpen || trimDuration <= 0) return false;
    let pos = 0;
    try { pos = mpv.getNumber('time-pos') || 0; } catch (_) {}
    overlay.postMessage('setEnd', { frac: pos / trimDuration });
    return true;
  });
}

// ── Time observer ──────────────────────────────────────────────────────────

function startTimeObserver() {
  stopTimeObserver();
  timeObserver = event.on('mpv.time-pos.changed', () => {
    if (!trimOpen) return;
    let pos = 0;
    try { pos = mpv.getNumber('time-pos') || 0; } catch (_) {}
    overlay.postMessage('time', { pos });
  });
}

function stopTimeObserver() {
  if (timeObserver) {
    try { event.off(timeObserver); } catch (_) {}
    timeObserver = null;
  }
}

// ── A-B loop helpers ───────────────────────────────────────────────────────

function setTrimLoop(startSec, endSec) {
  try {
    mpv.set('ab-loop-a', startSec);
    mpv.set('ab-loop-b', endSec);
  } catch (_) {}
}

function clearTrimLoop() {
  try {
    mpv.set('ab-loop-a', 'no');
    mpv.set('ab-loop-b', 'no');
  } catch (_) {}
}

// ── Thumbnail generation ───────────────────────────────────────────────────

async function generateThumbnails(inputPath, duration) {
  if (!utils.fileInPath('ffmpeg')) return [];
  if (duration <= 0) return [];

  const MAX_THUMBS = 20;
  const thumbW = 120;
  const interval = Math.max(1, Math.floor(duration / MAX_THUMBS));
  thumbDir = `/tmp/iina-trim-${Date.now()}`;

  try {
    await utils.exec('mkdir', ['-p', thumbDir]);
  } catch (_) {
    thumbDir = null;
    return [];
  }

  try {
    await utils.exec('ffmpeg', [
      '-ss', '0',
      '-i', inputPath,
      '-vf', `fps=1/${interval},scale=${thumbW}:-1`,
      '-frames:v', String(MAX_THUMBS),
      '-vsync', 'vfr',
      `${thumbDir}/thumb_%03d.jpg`
    ]);
  } catch (_) {
    // thumbnail generation is best-effort
  }

  let files = [];
  try {
    const { stdout } = await utils.exec('ls', [thumbDir]);
    files = stdout.trim().split('\n').filter(f => f.endsWith('.jpg')).sort();
  } catch (_) {}

  return files.map(f => `${thumbDir}/${f}`);
}

async function cleanupThumbnails() {
  if (!thumbDir) return;
  try {
    await utils.exec('rm', ['-rf', thumbDir]);
  } catch (_) {}
  thumbDir = null;
}

// ── Toggle ─────────────────────────────────────────────────────────────────

function toggleTrim() {
  if (trimOpen) { closeTrim(); return; }

  let duration = 0;
  try { duration = mpv.getNumber('duration') || 0; } catch (_) {}
  if (duration <= 0) { core.osd('No video loaded'); return; }
  trimDuration = duration;

  let fps = 30;
  try { fps = mpv.getNumber('container-fps') || fps; } catch (_) {}
  try { fps = mpv.getNumber('estimated-vf-fps') || fps; } catch (_) {}
  if (fps <= 0) fps = 30;

  const frameDuration = 1 / fps;
  let defaultStart = duration > 1 ? 1 : 0;
  const defaultEnd = Math.max(0, duration - frameDuration);
  if (defaultEnd < defaultStart) defaultStart = 0;
  if (defaultEnd - defaultStart < 1) defaultStart = 0;

  // Start looping over the default trim range.
  setTrimLoop(defaultStart, defaultEnd);

  trimOpen = true;
  overlay.setClickable(true);
  overlay.show();
  startTimeObserver();

  const initData = { duration, start: defaultStart, end: defaultEnd, frameDuration };
  if (overlayReady) {
    overlay.postMessage('init', initData);
  } else {
    pendingInit = initData;
  }

  // Generate thumbnails in the background and send when ready
  const inputPath = mpv.getString('path');
  if (inputPath) {
    generateThumbnails(inputPath, duration).then(thumbs => {
      if (trimOpen) overlay.postMessage('thumbs', { thumbs });
    }).catch(() => {});
  }
}

function closeTrim() {
  trimOpen = false;
  trimDuration = 0;
  overlay.setClickable(false);
  overlay.hide();
  stopTimeObserver();
  clearTrimLoop();
  cleanupThumbnails();
}

// ── Save ───────────────────────────────────────────────────────────────────

async function handleSave(startSec, endSec) {
  const inputPath = mpv.getString('path');
  if (!inputPath) { core.osd('No file loaded'); return; }

  if (!utils.fileInPath('ffmpeg')) {
    core.osd('ffmpeg not found — run: brew install ffmpeg');
    return;
  }

  const filename = inputPath.split('/').pop();
  const dot = filename.lastIndexOf('.');
  const base = dot >= 0 ? filename.slice(0, dot) : filename;
  const ext  = dot >= 0 ? filename.slice(dot + 1) : 'mp4';
  const defaultName = base + '_trimmed.' + ext;

  let savePath;
  try {
    const { status, stdout } = await utils.exec('osascript', [
      '-e',
      `POSIX path of (choose file name with prompt "Save trimmed video as:" default name "${defaultName}")`
    ]);
    if (status !== 0) return;
    savePath = stdout.trim();
  } catch (_) {
    return;
  }

  if (!savePath) return;

  core.osd('Trimming…');

  try {
    const { status } = await utils.exec('ffmpeg', [
      '-ss', String(startSec),
      '-i', inputPath,
      '-t', String(endSec - startSec),
      '-c', 'copy',
      '-y',
      savePath
    ]);

    if (status === 0) {
      closeTrim();
      core.osd('Saved: ' + savePath.split('/').pop());
    } else {
      core.osd('Trim failed (exit ' + status + ')');
    }
  } catch (e) {
    core.osd('Trim failed: ' + String(e));
  }
}
