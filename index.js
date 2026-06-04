const { console: log, core, event, mpv, utils, menu, standaloneWindow, sidebar } = iina;

// ── State (owned entirely by the host, shared by both surfaces) ──────────────
let startSec = null;
let endSec = null;
let durationSec = 0;
let winReady = false;   // standalone window panel.html loaded
let sbReady = false;    // sidebar panel.html loaded
let winOpen = false;
let stateTimer = null;
let setupDone = false;

// ── Bootstrap ────────────────────────────────────────────────────────────────
function doSetup() {
  if (setupDone) return;
  setupDone = true;
  setupWindow();
  setupSidebar();
  setupMenu();
  refreshDuration();
  startStateTimer();
}
event.on('iina.window-loaded', doSetup);
try { if (core.window.loaded) doSetup(); } catch (_) {}

// Reset marks whenever a new file loads.
event.on('iina.file-loaded', () => {
  startSec = null;
  endSec = null;
  refreshDuration();
  pushState();
});

// ── Menu ─────────────────────────────────────────────────────────────────────
function setupMenu() {
  menu.addItem(menu.item('Trim Video…', toggleWindow, { keyBinding: 'Shift+Meta+t' }));
  menu.addItem(menu.item('Trim Video in Sidebar', showSidebar));
}

// ── Surfaces ─────────────────────────────────────────────────────────────────
function setupWindow() {
  standaloneWindow.loadFile('panel.html');
  standaloneWindow.setProperty({
    title: 'Trim Video',
    resizable: false,
    hudWindow: true,
    fullSizeContentView: true
  });
  standaloneWindow.setFrame(380, 225);
  wireSurface(standaloneWindow, () => { winReady = true; });
}

function setupSidebar() {
  sidebar.loadFile('panel.html');
  wireSurface(sidebar, () => { sbReady = true; });
}

// Register the identical set of message handlers on a surface. Both the window
// and the sidebar speak the same protocol, so either can drive the trim.
function wireSurface(surface, markReady) {
  surface.onMessage('ready', () => { markReady(); pushState(); });
  surface.onMessage('setStart', onSetStart);
  surface.onMessage('setEnd', onSetEnd);
  surface.onMessage('save', () => { handleSave(); });
  surface.onMessage('cancel', onCancel);
}

// ── Intent handlers (surface-agnostic) ───────────────────────────────────────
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
  winOpen = false;
  try { standaloneWindow.close(); } catch (_) {}
}

// ── Open helpers ─────────────────────────────────────────────────────────────
function toggleWindow() {
  if (winOpen) { winOpen = false; try { standaloneWindow.close(); } catch (_) {} return; }
  refreshDuration();
  if (durationSec <= 0) { core.osd('No video loaded'); return; }
  winOpen = true;
  standaloneWindow.open();
  pushState();
}

function showSidebar() {
  refreshDuration();
  try { sidebar.show(); } catch (_) {}
  pushState();
}

// ── Helpers ──────────────────────────────────────────────────────────────────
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
  const s = { current: currentPos(), start: startSec, end: endSec, duration: durationSec };
  if (winReady) { try { standaloneWindow.postMessage('state', s); } catch (_) {} }
  if (sbReady) { try { sidebar.postMessage('state', s); } catch (_) {} }
}

function startStateTimer() {
  stopStateTimer();
  stateTimer = setInterval(pushState, 200);
}

function stopStateTimer() {
  if (stateTimer) { clearInterval(stateTimer); stateTimer = null; }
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

  // Use IINA's NATIVE dialogs (presented by IINA itself) rather than shelling out
  // to osascript — an exec'd osascript cannot present a GUI from IINA's process.

  // 1) Choose the destination folder (native NSOpenPanel).
  let dir;
  try {
    dir = utils.chooseFile('Choose where to save the trimmed video', { chooseDir: true });
  } catch (e) {
    core.osd('Could not open the folder chooser');
    return;
  }
  if (!dir) return; // user cancelled

  // 2) Ask for the file name (native prompt). Blank/cancel keeps the default.
  let name = defaultName;
  try {
    const entered = utils.prompt('Save as (file name):');
    if (entered && entered.trim()) {
      name = entered.trim();
      if (name.indexOf('.') === -1) name += '.' + ext; // ensure an extension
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
      onCancel(); // reset marks + close the popup window (sidebar stays)
    } else {
      log.log('ffmpeg failed: ' + (stderr || '').slice(-500));
      core.osd('Trim failed (exit ' + status + ')');
    }
  } catch (e) {
    core.osd('Trim failed: ' + String(e));
  }
}
