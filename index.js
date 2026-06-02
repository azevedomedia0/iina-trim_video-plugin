const { console: log, core, event, mpv, overlay, utils, menu, input } = iina;

let trimOpen = false;
let wasPlaying = false;
let overlayReady = false;
let pendingInit = null;
let setupDone = false;

// ── Bootstrap ──────────────────────────────────────────────────────────────
// Guard against double-setup and against iina.window-loaded never firing
// (e.g. when the plugin is installed while a window is already open).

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

  // Overlay signals when its JS is ready to receive messages.
  // Any init data queued before this point is flushed now.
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
}

// ── Key bindings ───────────────────────────────────────────────────────────

function setupKeyBindings() {
  input.onKeyDown('ESC', () => {
    if (trimOpen) { closeTrim(); return true; }
  });
  input.onKeyDown('ENTER', () => {
    if (trimOpen) { overlay.postMessage('triggerSave', {}); return true; }
  });
}

// ── Toggle ─────────────────────────────────────────────────────────────────

function toggleTrim() {
  if (trimOpen) { closeTrim(); return; }

  let duration = 0;
  try { duration = mpv.getNumber('duration') || 0; } catch (_) {}
  if (duration <= 0) { core.osd('No video loaded'); return; }

  let currentPos = 0;
  try { currentPos = mpv.getNumber('time-pos') || 0; } catch (_) {}

  wasPlaying = !mpv.getFlag('pause');
  mpv.set('pause', true);

  trimOpen = true;
  overlay.show();
  overlay.setClickable(true);

  const initData = { duration, currentPos };
  if (overlayReady) {
    overlay.postMessage('init', initData);
  } else {
    // Overlay webview hasn't finished loading yet; queue until ready.
    pendingInit = initData;
  }
}

function closeTrim() {
  trimOpen = false;
  overlay.setClickable(false);
  overlay.hide();
  if (wasPlaying) {
    try { mpv.set('pause', false); } catch (_) {}
  }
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
