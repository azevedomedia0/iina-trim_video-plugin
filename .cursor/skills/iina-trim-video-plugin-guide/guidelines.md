# IINA Trim Plugin Guidelines

> Architecture, configuration, dependencies, and import reference.
> For coding patterns with code examples, see [established-patterns.md](established-patterns.md).

<architecture_details>
## Architecture

The plugin has two isolated runtime contexts. See SKILL.md Architecture Overview for the full diagram.

**Host context** (`index.js`, JavaScriptCore):
- Entry point loaded by IINA's plugin runtime.
- Accesses mpv state, launches shell commands, manages overlay lifecycle.
- All IINA APIs injected as a single `iina` global; destructure at module top.

**Overlay context** (`overlay.html`, WebKit WebView):
- A self-contained HTML/CSS/JS file with no external dependencies.
- Cannot call mpv or native APIs directly — every action round-trips via `iina.postMessage`.
- Uses plain `var` declarations in a script tag (not a module).

**Message bus**: Named string messages with plain-object payloads. Full message table in [established-patterns.md](established-patterns.md) → Pattern 4.

**Overlay ↔ host ready sequence**:
1. Host calls `overlay.loadFile('overlay.html')` + `overlay.show()` + `overlay.setClickable(true)`.
2. Host launches async thumbnail generation (best-effort; `thumbs[]` may be empty array).
3. Overlay script runs → sends `iina.postMessage('ready', {})`.
4. Host flushes `pendingInit` → sends `overlay.postMessage('init', { duration, currentPos, thumbs })`.
5. Overlay initializes its state and renders.

**A-B loop**: mpv's `ab-loop-a` / `ab-loop-b` are set in real-time whenever the overlay sends a `loop` message. This gives live playback preview of the trimmed region while dragging handles.
</architecture_details>

<configuration>
## Configuration Reference

### `Info.json` — Plugin Manifest

```json
{
  "name": "Trim Video",
  "identifier": "com.azevedomedia.iina-trim",
  "version": "0.1.0",
  "entry": "index.js",
  "permissions": [
    "show-osd",
    "show-alert",
    "video-overlay",
    "shell-execute",
    "file-system"
  ],
  "githubURLTemplate": "https://github.com/azevedomedia0/iina-trim_video-plugin/releases/download/v{{version}}/iina-trim.iinaplgz"
}
```

**Permission → API mapping:**

| Permission | Required For |
|------------|-------------|
| `video-overlay` | `overlay.show()`, `overlay.hide()`, `overlay.setClickable()`, `overlay.postMessage()` |
| `shell-execute` | `utils.exec()` (ffmpeg, osascript) |
| `file-system` | `mpv.getString('path')` file path access |
| `show-osd` | `core.osd()` |
| `show-alert` | `core.alert()` (if used) |

Adding a new API call that requires a permission not in this list → add it to `Info.json` first.

### `jsconfig.json` — IDE Type Support

```json
{
  "compilerOptions": {
    "checkJs": true,
    "typeAcquisition": { "enable": true }
  }
}
```

`iina-plugin-definition` (devDep) provides type definitions for the `iina` global. This is purely for IDE autocompletion — not loaded at runtime.

### `docs/.vitepress/config.ts` — Docs Site

Base path switches between environments:
```ts
base: process.env.NODE_ENV === 'production' ? '/iina-trim_video-plugin/' : '/'
```
Change the production base if the GitHub repo is renamed.
</configuration>

<dependencies>
## Dependency Patterns

| Dependency | Where | Purpose |
|------------|-------|---------|
| `iina-plugin-definition` | `package.json` devDep | TypeScript/JSDoc types for `iina` global; IDE only |
| `ffmpeg` | System (required) | Video trimming + thumbnail generation |
| `osascript` | System (macOS built-in) | Native save dialog (`choose file name`) |
| `vitepress ^0.22.3` | `docs/package.json` | Docs site generator |
| `@mussi/vitepress-theme` | `docs/package.json` | VitePress theme |
| `vue ^3.2.31` | `docs/package.json` | VitePress peer dependency |

**Runtime dependencies**: None. The plugin ships plain JS/HTML with no npm packages loaded at runtime.

**ffmpeg usage pattern**:
```js
// index.js — handleSave()
if (!utils.fileInPath('ffmpeg')) {
  core.osd('ffmpeg not found — run: brew install ffmpeg');
  return;
}
const { status } = await utils.exec('ffmpeg', [
  '-ss', String(startSec),
  '-i', inputPath,
  '-t', String(endSec - startSec),
  '-c', 'copy',
  '-y',
  savePath
]);
```

`-c copy` avoids re-encoding (fast) but snaps cuts to the nearest keyframe. Remove `-c copy` to get frame-accurate cuts at the cost of re-encoding time.

**Thumbnail generation** uses a separate ffmpeg invocation with `-vf fps=1/${interval}` before the trim export. For thumbnail vs. export pattern details, see [established-patterns.md](established-patterns.md) → Pattern 11.
</dependencies>

<import_reference>
## Import Reference

```js
// ── index.js (plugin host) ───────────────────────────────────────────────
const { console: log, core, event, mpv, overlay, utils, menu, input } = iina;

// mpv — player state
mpv.getNumber('duration')       // → number (seconds)
mpv.getNumber('time-pos')       // → number (seconds)
mpv.getFlag('pause')            // → boolean
mpv.getString('path')           // → string (absolute file path)
mpv.set('pause', true)          // set property (boolean, number, or string)
mpv.set('time-pos', 30.5)
mpv.set('ab-loop-a', startSec)  // A-B loop start
mpv.set('ab-loop-b', endSec)    // A-B loop end
mpv.set('ab-loop-a', 'no')      // clear A-B loop

// overlay — WebView lifecycle
overlay.loadFile('overlay.html')
overlay.show()
overlay.hide()
overlay.setClickable(true)      // must be true for mouse events to reach overlay
overlay.postMessage('name', {}) // send to overlay (check overlayReady first)
overlay.onMessage('name', fn)   // receive from overlay

// core — player UI
core.osd('message')             // on-screen display (bottom-left)
core.window.loaded              // boolean — wrap in try/catch

// event — lifecycle
event.on('iina.window-loaded', callback)

// menu — plugin menu
const item = menu.item('Label', handler, { keyBinding: 'Shift+Meta+t' })
menu.addItem(item)

// input — keyboard
input.onKeyDown('ESC', () => { /* handler */; return true; })   // return true to consume
input.onKeyDown('Shift+LEFT', () => { /* handler */; return true; })

// utils — shell
utils.fileInPath('ffmpeg')                              // → boolean
await utils.exec('ffmpeg', ['-ss', '0', '-i', path])   // → { status, stdout, stderr }
await utils.exec('osascript', ['-e', 'applescript'])
await utils.exec('rm', ['-rf', thumbDir])

// ── overlay.html (WebView) ───────────────────────────────────────────────
iina.postMessage('name', { payload })         // send to host
iina.onMessage('name', function(data) { })    // receive from host
```
</import_reference>

<testing>
## Testing

There are no automated tests in this repository. Manual testing is the only verification path:

1. Install the plugin in IINA (`⇧⌘T` to trigger).
2. Open a video and verify the overlay appears with handles positioned at current time / end.
3. Drag both handles and verify timecodes update in the info row.
4. Use `ArrowLeft`/`ArrowRight` to nudge handles by frame; `Shift+Arrow` for 1-second nudges.
5. Use `Shift+Left`/`Shift+Right` to snap start/end handles to current playback position.
6. Click Save → verify osascript file picker opens → verify ffmpeg writes the output file.
7. Press Escape / Cancel → verify overlay closes and playback resumes.
8. Verify thumbnail strip appears in the timeline (requires ffmpeg in PATH).

**Natural seams for future unit tests** (if added):
- `handleSave(startSec, endSec)` in `index.js` — async, mockable via `utils.exec`
- `fmt(s)` in `overlay.html` — pure time-formatting (`HH:MM:SS.ms`)
- `clamp(v, lo, hi)` and `fracAt(x)` in `overlay.html` — pure math

**CI**: GitHub Actions (`deploy.yml`) only builds the VitePress docs and deploys to GitHub Pages. It does not run any plugin tests.
</testing>
