const { console: log, core, event, mpv, overlay, utils, menu, input } = iina;

let trimOpen = false;
let overlayReady = false;
let pendingInit = null;
let setupDone = false;
let timeObserver = null;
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
    // One-time confirmation that the overlay's external script executed.
    // If this OSD never appears, the WebView is not running overlay.js at all.
    core.osd('Trim engine ready');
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

  overlay.onMessage('clearLoop', () => {
    clearTrimLoop();
  });
}

// ── Key bindings ───────────────────────────────────────────────────────────

function setupKeyBindings() {
  input.onKeyDown('ESC', () => {
    if (trimOpen) { closeTrim(); return true; }
    return false;
  });
  input.onKeyDown('ENTER', () => {
    if (trimOpen) { overlay.postMessage('triggerSave', {}); return true; }
    return false;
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
    try { event.off('mpv.time-pos.changed', timeObserver); } catch (_) {}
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

// ── Toggle ─────────────────────────────────────────────────────────────────

function toggleTrim() {
  if (trimOpen) { closeTrim(); return; }

  let duration = 0;
  try { duration = mpv.getNumber('duration') || 0; } catch (_) {}
  if (duration <= 0) { core.osd('No video loaded'); return; }
  trimDuration = duration;

  let currentPos = 0;
  try { currentPos = mpv.getNumber('time-pos') || 0; } catch (_) {}

  trimOpen = true;
  overlay.setClickable(true);
  overlay.show();
  startTimeObserver();

  const initData = { duration, currentPos };
  if (overlayReady) {
    overlay.postMessage('init', initData);
  } else {
    pendingInit = initData;
  }
}

function closeTrim() {
  trimOpen = false;
  trimDuration = 0;
  overlay.setClickable(false);
  overlay.hide();
  stopTimeObserver();
  clearTrimLoop();
}

// ── ffmpeg resolution ────────────────────────────────────────────────────────
// GUI-launched apps (IINA) do not inherit the shell PATH, so a Homebrew ffmpeg
// at /opt/homebrew/bin is usually invisible to `fileInPath('ffmpeg')`. Fall back
// to well-known absolute locations and pass the resolved path to `exec`.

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

// ── Save ───────────────────────────────────────────────────────────────────

async function handleSave(startSec, endSec) {
  if (!(endSec > startSec)) {
    core.osd('Set a valid start and end point');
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
    const { status, stderr } = await utils.exec(ffmpegPath, [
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
      log.log('ffmpeg failed: ' + (stderr || '').slice(-500));
      core.osd('Trim failed (exit ' + status + ')');
    }
  } catch (e) {
    core.osd('Trim failed: ' + String(e));
  }
}
