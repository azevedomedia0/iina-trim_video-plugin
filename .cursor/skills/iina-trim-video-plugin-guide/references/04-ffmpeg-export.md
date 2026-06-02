# ffmpeg Export Flow

> `handleSave(startSec, endSec)` — async save flow triggered by the overlay's `save` message; uses `osascript` for the file picker and `ffmpeg -c copy` for fast keyframe-snapped trimming.

**Source**: `index.js:97-135` (`handleSave`), `index.js:105` (`utils.fileInPath` check)

<overview>
## Overview

When the user confirms a trim, the overlay sends `save` with `{ start, end }` in seconds. The host's `handleSave` function:

1. Validates that a video file is loaded (`mpv.getString('path')`)
2. Checks that `ffmpeg` is available in `$PATH`
3. Shows a native macOS save dialog via `osascript`
4. Runs `ffmpeg -ss <start> -i <input> -t <duration> -c copy -y <output>`
5. Shows an OSD confirmation or error message
6. Closes the overlay on success

The `ffmpeg -c copy` flag avoids re-encoding — the trade-off is that the cut snaps to the nearest keyframe rather than the exact handle position. This is a documented known limitation.
</overview>

<key_concepts>
## Key Concepts

### Full `handleSave` implementation (`index.js:97-135`)

```js
async function handleSave(startSec, endSec) {
  // 1. Validate video is loaded
  const inputPath = mpv.getString('path');
  if (!inputPath) { core.osd('No file loaded'); return; }

  // 2. Check ffmpeg availability
  if (!utils.fileInPath('ffmpeg')) {
    core.osd('ffmpeg not found — run: brew install ffmpeg');
    return;
  }

  // 3. Build a default output filename
  const baseName = inputPath.split('/').pop().replace(/\.[^.]+$/, '');
  const defaultName = baseName + '_trim.mp4';

  // 4. Show native macOS save dialog
  const { status, stdout } = await utils.exec('osascript', [
    '-e',
    `POSIX path of (choose file name with prompt "Save trimmed video as:" default name "${defaultName}")`
  ]);
  if (status !== 0) return;   // user cancelled dialog
  const savePath = stdout.trim();

  // 5. Run ffmpeg
  const { status: s } = await utils.exec('ffmpeg', [
    '-ss', String(startSec),
    '-i',  inputPath,
    '-t',  String(endSec - startSec),
    '-c',  'copy',
    '-y',  // overwrite output without asking
    savePath
  ]);

  // 6. Report result
  if (s === 0) {
    closeTrim();
    core.osd('Saved: ' + savePath.split('/').pop());
  } else {
    core.osd('Trim failed (exit ' + s + ')');
  }
}
```

### ffmpeg argument breakdown

| Arg | Value | Purpose |
|-----|-------|---------|
| `-ss` | `startSec` | Seek to start (placed before `-i` for fast input seek) |
| `-i` | `inputPath` | Input file path from mpv |
| `-t` | `endSec - startSec` | Duration of clip (not end time) |
| `-c copy` | — | Stream copy — no re-encode, keyframe-snapped cuts |
| `-y` | — | Overwrite output without prompting |

**Why `-ss` before `-i`**: Placing `-ss` before `-i` uses fast input seeking (keyframe-aligned). Placing it after would use slow output seeking (frame-accurate but slow). Both produce keyframe-snapped output with `-c copy`; the fast form is preferred.

### osascript save dialog

```js
await utils.exec('osascript', [
  '-e',
  `POSIX path of (choose file name with prompt "..." default name "${defaultName}")`
]);
```

`choose file name` returns an HFS path (`Macintosh HD:Users:...`). The `POSIX path of` wrapper converts it to a Unix path (`/Users/...`). The `status` is non-zero if the user clicks Cancel — check `status !== 0` to detect cancellation.

### `utils.exec` return shape

```js
const { status, stdout, stderr } = await utils.exec('ffmpeg', [...args]);
// status: number  — exit code (0 = success)
// stdout: string  — trimmed stdout
// stderr: string  — trimmed stderr (ffmpeg progress goes here)
```

Always check `status` before using `stdout`. Never assume `status === 0`.
</key_concepts>

<common_patterns>
## Common Patterns

### Adding a format option (e.g., MP4 vs MOV)

```js
// Let the user choose extension via osascript, or add a separate menu item:
const ext = '.mov';
const defaultName = baseName + '_trim' + ext;

// Change ffmpeg args to match (codec flags may be needed for MOV):
await utils.exec('ffmpeg', [
  '-ss', String(startSec),
  '-i',  inputPath,
  '-t',  String(endSec - startSec),
  '-c',  'copy',
  '-y',
  savePath
]);
```

### Re-encoding for frame-accurate cuts (remove `-c copy`)

```js
await utils.exec('ffmpeg', [
  '-ss', String(startSec),
  '-i',  inputPath,
  '-to', String(endSec),    // use -to when not stream-copying
  '-y',
  savePath
]);
```

Without `-c copy`, ffmpeg re-encodes to the default codec (usually h264). Add `-c:v libx264 -crf 18` to control quality. This is slow but frame-accurate.

### Checking if a system tool is available

```js
if (!utils.fileInPath('HandBrakeCLI')) {
  core.osd('HandBrakeCLI not found');
  return;
}
```
</common_patterns>

<thumbnail_generation>
## Thumbnail Generation

Thumbnails are generated asynchronously before `toggleTrim()` sends `init` to the overlay. They provide a visual preview strip inside the timeline track.

### `generateThumbnails` pattern (`index.js:118-145`)

```js
const MAX_THUMBS = 10;
const thumbW     = 80;  // px — thumbnail width for ffmpeg scale filter

async function generateThumbnails(inputPath, duration) {
  if (!utils.fileInPath('ffmpeg')) return [];
  const interval = Math.max(1, Math.floor(duration / MAX_THUMBS));
  thumbDir = `/tmp/iina-trim-${Date.now()}`;
  const { status } = await utils.exec('ffmpeg', [
    '-ss', '0',
    '-i', inputPath,
    '-vf', `fps=1/${interval},scale=${thumbW}:-1`,
    '-frames:v', String(MAX_THUMBS),
    '-vsync', 'vfr',
    `${thumbDir}/thumb_%03d.jpg`
  ]);
  if (status !== 0) return [];
  // build sorted list of absolute paths: thumbDir/thumb_001.jpg, etc.
  const { stdout } = await utils.exec('ls', [thumbDir]);
  return stdout.trim().split('\n')
    .filter(f => f.endsWith('.jpg'))
    .sort()
    .map(f => `${thumbDir}/${f}`);
}
```

The returned array is passed directly as `thumbs` in the `init` payload. The overlay renders them as `<img>` elements at 50% opacity with `pointer-events: none` inside the track.

### Cleanup

`closeTrim()` always deletes the thumbnail directory to prevent `/tmp` accumulation:

```js
function cleanupThumbnails() {
  if (thumbDir) {
    utils.exec('rm', ['-rf', thumbDir]).catch(() => {});
    thumbDir = null;
  }
}
```

Call `cleanupThumbnails()` at the end of `closeTrim()`, not just on successful save.

### Key constraints

- Generation is **best-effort** — if ffmpeg fails or isn't installed, an empty `thumbs: []` is sent and the timeline renders without the preview strip.
- `thumbDir` is module-level state in `index.js`. Only one directory exists at a time.
- `-vsync vfr` prevents duplicate frames when `fps=1/N` produces fewer than `MAX_THUMBS`.
- `-ss 0` placed before `-i` uses fast input seeking (same pattern as export).
</thumbnail_generation>

<gotchas>
## Gotchas

- **`mpv.getString('path')` can throw or return `null`** if no file is loaded — always check the return value before passing to ffmpeg.
- **osascript `status !== 0` means Cancel** — don't treat this as an error; just `return` silently.
- **`stdout.trim()` is required** — `osascript` appends a trailing newline to the POSIX path; `trim()` removes it. Without it, ffmpeg receives a path with a newline and fails.
- **`-c copy` snaps to keyframes** — cuts will not be frame-accurate. This is expected and documented. Don't file it as a bug.
- **ffmpeg writes progress to `stderr`, not `stdout`** — `stderr` from `utils.exec` will contain the ffmpeg encode log. Only `status` reliably indicates success/failure.
- **`-y` overwrites without prompting** — the save dialog already chose the path, so overwrite is intentional. Remove `-y` only if you want ffmpeg to fail on existing files.
- **`handleSave` is `async`** — the overlay's `save` handler calls it without `await`. This is fine (fire-and-forget) but means errors don't propagate to the caller; they surface only via `core.osd`.
</gotchas>
