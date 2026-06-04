const { console: log, core, event, mpv, utils, menu, sidebar } = iina;

// ── State ────────────────────────────────────────────────────────────────────
let startSec = null;
let endSec = null;
let durationSec = 0;
let sbReady = false;
let stateTimer = null;
let setupDone = false;

// ── Bootstrap ────────────────────────────────────────────────────────────────
function doSetup() {
  if (setupDone) return;
  setupDone = true;
  setupSidebar();
  setupMenu();
  refreshDuration();
  startStateTimer();
}
event.on('iina.window-loaded', doSetup);
try { if (core.window.loaded) doSetup(); } catch (_) {}

event.on('iina.file-loaded', () => {
  startSec = null;
  endSec = null;
  refreshDuration();
  pushState();
});

// ── Menu ─────────────────────────────────────────────────────────────────────
function setupMenu() {
  menu.addItem(menu.item('Trim Video', toggleSidebar, { keyBinding: 'Shift+Meta+t' }));
}

// ── Sidebar ──────────────────────────────────────────────────────────────────
function setupSidebar() {
  sidebar.loadFile('panel.html');
  sidebar.onMessage('ready', () => { sbReady = true; pushState(); });
  sidebar.onMessage('setStart', onSetStart);
  sidebar.onMessage('setEnd', onSetEnd);
  sidebar.onMessage('save', () => { handleSave(); });
  sidebar.onMessage('cancel', onCancel);
}

function toggleSidebar() {
  refreshDuration();
  try { sidebar.show(); } catch (_) {}
  pushState();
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
      duration: durationSec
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

// ── Save ──────────────────────────────────────────────────────────────────────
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
  const ext  = dot >= 0 ? filename.slice(dot + 1) : 'mp4';
  const defaultName = base + '_trimmed.' + ext;

  let dir;
  try {
    dir = utils.chooseFile('Choose where to save the trimmed video', { chooseDir: true });
  } catch (e) {
    core.osd('Could not open the folder chooser');
    return;
  }
  if (!dir) return;

  let name = defaultName;
  try {
    const entered = utils.prompt('Save as (file name):');
    if (entered && entered.trim()) {
      name = entered.trim();
      if (name.indexOf('.') === -1) name += '.' + ext;
    }
  } catch (_) {}

  const savePath = dir.replace(/\/+$/, '') + '/' + name;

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
