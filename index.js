const { console: log, core, event, mpv, utils, menu, standaloneWindow } = iina;

// ── State (owned entirely by the host) ───────────────────────────────────────
let trimOpen = false;
let panelReady = false;
let startSec = null;
let endSec = null;
let durationSec = 0;
let stateTimer = null;
let setupDone = false;

// ── Bootstrap ────────────────────────────────────────────────────────────────
function doSetup() {
  if (setupDone) return;
  setupDone = true;
  setupWindow();
  setupMenu();
}
event.on('iina.window-loaded', doSetup);
try { if (core.window.loaded) doSetup(); } catch (_) {}

// ── Menu ─────────────────────────────────────────────────────────────────────
function setupMenu() {
  menu.addItem(menu.item('Trim Video…', toggleTrim, { keyBinding: 'Shift+Meta+t' }));
}

// ── Standalone window (the trim panel) ───────────────────────────────────────
function setupWindow() {
  standaloneWindow.loadFile('panel.html');
  standaloneWindow.setProperty({
    title: 'Trim Video',
    resizable: false,
    hudWindow: true,
    fullSizeContentView: true
  });
  standaloneWindow.setFrame(380, 210);

  standaloneWindow.onMessage('ready', () => {
    panelReady = true;
    pushState();
  });

  standaloneWindow.onMessage('setStart', () => {
    if (!trimOpen) return;
    startSec = clampToDuration(currentPos());
    // Keep ordering sane: start cannot pass end.
    if (endSec != null && startSec >= endSec) startSec = Math.max(0, endSec - 0.1);
    pushState();
  });

  standaloneWindow.onMessage('setEnd', () => {
    if (!trimOpen) return;
    endSec = clampToDuration(currentPos());
    if (startSec != null && endSec <= startSec) endSec = Math.min(durationSec, startSec + 0.1);
    pushState();
  });

  standaloneWindow.onMessage('save', () => {
    handleSave();
  });

  standaloneWindow.onMessage('cancel', () => {
    closeTrim();
  });
}

// ── Helpers ──────────────────────────────────────────────────────────────────
function currentPos() {
  try { return mpv.getNumber('time-pos') || 0; } catch (_) { return 0; }
}

function clampToDuration(v) {
  if (durationSec <= 0) return Math.max(0, v);
  return Math.max(0, Math.min(durationSec, v));
}

function pushState() {
  if (!panelReady) return;
  standaloneWindow.postMessage('state', {
    current: currentPos(),
    start: startSec,
    end: endSec,
    duration: durationSec
  });
}

function startStateTimer() {
  stopStateTimer();
  // Live-update the playhead readout while the panel is open.
  stateTimer = setInterval(pushState, 200);
}

function stopStateTimer() {
  if (stateTimer) { clearInterval(stateTimer); stateTimer = null; }
}

// ── Open / close ─────────────────────────────────────────────────────────────
function toggleTrim() {
  if (trimOpen) { closeTrim(); return; }

  durationSec = 0;
  try { durationSec = mpv.getNumber('duration') || 0; } catch (_) {}
  if (durationSec <= 0) { core.osd('No video loaded'); return; }

  startSec = null;
  endSec = null;
  trimOpen = true;
  standaloneWindow.open();
  startStateTimer();
  pushState();
}

function closeTrim() {
  trimOpen = false;
  stopStateTimer();
  try { standaloneWindow.close(); } catch (_) {}
}

// ── ffmpeg resolution ────────────────────────────────────────────────────────
// GUI-launched apps (IINA) don't inherit the shell PATH, so a Homebrew ffmpeg at
// /opt/homebrew/bin is invisible to fileInPath('ffmpeg'). Fall back to known
// absolute locations and pass the resolved path to exec.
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

// ── Save ─────────────────────────────────────────────────────────────────────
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

  let savePath;
  try {
    const { status, stdout } = await utils.exec('osascript', [
      '-e',
      `POSIX path of (choose file name with prompt "Save trimmed video as:" default name "${defaultName}")`
    ]);
    if (status !== 0) return; // user cancelled the dialog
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
