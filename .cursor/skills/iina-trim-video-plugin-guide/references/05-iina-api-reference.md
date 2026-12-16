# IINA API Reference

> Complete cheat sheet for the `iina` global APIs available in `index.js`, permission declarations required in `Info.json`, and defensive mpv patterns.

**Source**: `index.js:1` (destructure), `Info.json` (permissions), `jsconfig.json` + `iina-plugin-definition` (types)

<overview>
## Overview

IINA injects a single global `iina` object into the JavaScriptCore plugin context. Destructure it once at the top of `index.js` — never call `iina.X.Y` at call sites. The `iina-plugin-definition` npm devDep provides TypeScript type definitions that enable `checkJs` inference in `jsconfig.json`.

```js
const { console: log, core, event, mpv, overlay, utils, menu, input } = iina;
```

`console` is renamed to `log` to avoid shadowing the built-in global.
</overview>

<key_concepts>
## API Cheat Sheet

### `mpv` — player state

```js
mpv.getNumber('duration')      // → number | throws if no video loaded
mpv.getNumber('time-pos')      // → number | throws if no video loaded
mpv.getFlag('pause')           // → boolean
mpv.getString('path')          // → string (absolute file path) | null
mpv.set('pause', true)         // set a boolean property
mpv.set('time-pos', 42.5)      // seek to position in seconds
```

**All mpv reads must be wrapped in try/catch** — they throw if no video is loaded:

```js
let duration = 0;
try { duration = mpv.getNumber('duration') || 0; } catch (_) {}
if (duration <= 0) { core.osd('No video loaded'); return; }
```

### `overlay` — WebView overlay lifecycle

```js
overlay.loadFile('overlay.html')      // load the overlay HTML (once, in setupOverlay)
overlay.show()                        // make overlay visible
overlay.hide()                        // hide overlay
overlay.setClickable(true)            // route mouse events to overlay elements
overlay.postMessage('name', payload)  // send message to overlay
overlay.onMessage('name', handler)    // register message handler from overlay
```

`setClickable(true)` must be called before `show()` for the overlay to receive mouse events.

### `core` — player UI

```js
core.osd('text')              // display OSD (on-screen display) message
core.window.loaded            // boolean — is a window currently open?
```

`core.window.loaded` may throw on older IINA versions — wrap in try/catch.

### `event` — lifecycle hooks

```js
event.on('iina.window-loaded', callback)   // fires when IINA opens a window
```

Pair with an eager `doSetup()` call in case the window is already open when the plugin loads.

### `menu` — plugin menu items

```js
const item = menu.item('Label', handlerFn, { keyBinding: 'Shift+Meta+t' })
menu.addItem(item)
```

Key binding format: modifier names joined with `+`. Common modifiers: `Shift`, `Meta` (Cmd), `Ctrl`, `Alt`.

### `input` — keyboard hooks

```js
input.onKeyDown('ESC', () => { closeTrim(); return true; })
// return true  → consume the event (prevent IINA's default action)
// return false → pass through to IINA
```

Key name strings match mpv key names (`ESC`, `ENTER`, `f`, `SPACE`, etc.). Modifier+arrow combinations use the format `'Shift+LEFT'` / `'Shift+RIGHT'`:

```js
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
```

Note: `trimDuration` is a cached module variable set when the trim UI opens (avoids a second `mpv.getNumber('duration')` call inside a hot key handler).

### `utils` — system utilities

```js
utils.fileInPath('ffmpeg')                     // → boolean (checks $PATH)
await utils.exec('ffmpeg', ['-ss', '0', ...])  // → { status, stdout, stderr }
await utils.exec('osascript', ['-e', '...'])   // macOS AppleScript bridge
```

`utils.exec` is async — always `await` it. `status` is the exit code; non-zero means failure.

## `Info.json` Permissions

Every IINA API that requires a permission must be declared in `Info.json` before the plugin is installed, or IINA will refuse the call.

```json
{
  "permissions": [
    "show-osd",        // core.osd()
    "show-alert",      // core.alert() if used
    "video-overlay",   // overlay.show/hide/setClickable/postMessage
    "file-system"      // utils.exec() and mpv.getString('path')
  ]
}
```

**Required for this plugin**: `show-osd`, `show-alert`, `video-overlay`, `file-system`. IINA 1.5.2 draws the OSC above plugin overlays.

## Type Support

`iina-plugin-definition` is a devDependency that provides `@types`-style declarations for the `iina` global. It is never loaded at runtime.

```json
// jsconfig.json
{
  "compilerOptions": {
    "checkJs": true,
    "module": "commonjs"
  }
}
```

With `checkJs: true`, VS Code and compatible editors infer types from the npm package and flag type errors in `index.js`. No build step needed.
</key_concepts>

<common_patterns>
## Common Patterns

### Adding a new mpv property read

```js
// Always: default → try/catch → guard
let fps = 30;
try { fps = mpv.getNumber('container-fps') || 30; } catch (_) {}
```

### Adding a new shell tool

```js
if (!utils.fileInPath('handbrake')) {
  core.osd('HandBrake CLI not found');
  return;
}
const { status, stdout } = await utils.exec('handbrake', [...args]);
if (status !== 0) { core.osd('Encode failed'); return; }
```

### Registering a new key binding that passes through

```js
input.onKeyDown('SPACE', () => {
  // do something but don't consume — IINA still handles play/pause
  return false;
});
```
</common_patterns>

<gotchas>
## Gotchas

- **`mpv.getString('path')` returns the raw file path** — may be a local path or a URL (e.g., streaming sources). Check for `http://` if you need to guard against non-local files before passing to ffmpeg.
- **`utils.exec` inherits the IINA process environment** — `$PATH` may differ from your shell. `utils.fileInPath` checks the same `$PATH` that `exec` uses, so they are consistent.
- **`input.onKeyDown` fires for all windows** — if the overlay is closed, key handlers still fire. Guard with `if (!trimOpen) return true/false` where appropriate.
- **`menu.addItem` must be called inside `doSetup`** — adding items before the window loads may fail silently.
- **Permissions in `Info.json` are validated at install time** — changing permissions in a dev install requires re-installing the plugin in IINA (`Preferences → Plugins → reload`).
- **`overlay.loadFile` path is relative to the plugin root** — `'overlay.html'` resolves correctly because `index.js` and `overlay.html` are in the same directory.
</gotchas>
