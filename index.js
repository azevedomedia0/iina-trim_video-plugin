const { console: log, core, event, mpv, overlay, utils, menu } = iina;

let trimOpen = false;
let wasPlaying = false;

event.on('iina.window-loaded', () => {
  setupOverlay();
  setupMenu();
  setupKeyBindings();
});

function setupMenu() {
  const item = menu.item('Trim Video…', toggleTrim, { keyBinding: 'Shift+Meta+t' });
  menu.addItem(item);
}

function setupOverlay() {
  overlay.loadFile('overlay.html');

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

function setupKeyBindings() {
  iina.input.onKeyDown('ESC', () => {
    if (trimOpen) { closeTrim(); return true; }
  });
  iina.input.onKeyDown('ENTER', () => {
    if (trimOpen) { overlay.postMessage('triggerSave', {}); return true; }
  });
}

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
  overlay.postMessage('init', { duration, currentPos });
}

function closeTrim() {
  trimOpen = false;
  overlay.setClickable(false);
  overlay.hide();
  if (wasPlaying) {
    try { mpv.set('pause', false); } catch (_) {}
  }
}

async function handleSave(startSec, endSec) {
  const inputPath = mpv.getString('path');
  if (!inputPath) { core.osd('No file loaded'); return; }

  if (!utils.fileInPath('ffmpeg')) {
    core.osd('ffmpeg not found — install via: brew install ffmpeg');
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
      '-to', String(endSec),
      '-i', inputPath,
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
