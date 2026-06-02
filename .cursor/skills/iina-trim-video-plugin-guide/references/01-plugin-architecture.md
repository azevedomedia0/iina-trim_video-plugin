# Plugin Architecture

> Two isolated runtime contexts — JavaScriptCore host (`index.js`) and WebKit overlay (`overlay.html`) — connected by a named message bus.

**Source**: `index.js` (all host-side logic, 160 lines)

<overview>
## Overview

IINA plugins run in a sandboxed JavaScriptCore context. The plugin host (`index.js`) has full access to the `iina` global API — mpv state, shell execution, overlay management. The overlay (`overlay.html`) runs in a separate WebKit WebView with no direct access to any native API; every action must round-trip through `iina.postMessage` / `overlay.onMessage`.

```
┌─────────────────────────────────────────────────────────┐
│  index.js  (JavaScriptCore — IINA plugin host)          │
│                                                         │
│  owns: mpv state (time-pos, duration, pause)            │
│  owns: file path, ffmpeg exec, osascript dialog         │
│  owns: overlay lifecycle (show/hide/setClickable)       │
│  owns: menu items, key bindings                         │
└──────────────────────────┬──────────────────────────────┘
      overlay.postMessage  │  overlay.onMessage
      iina.postMessage     │  iina.onMessage
┌──────────────────────────▼──────────────────────────────┐
│  overlay.html  (WebKit WebView — sandboxed)             │
│                                                         │
│  owns: sf, ef, curFrac (fractions [0,1])                │
│  owns: timeline widget, drag state machine              │
│  cannot: call mpv, exec shell, read files               │
└─────────────────────────────────────────────────────────┘
```
</overview>

<key_concepts>
## Key Concepts

### Module-level state (`index.js`)

```js
let setupDone  = false;   // prevents double-init
let overlayReady = false; // tracks whether overlay WebView has loaded
let pendingInit = null;   // queued initData if toggleTrim fires before overlay ready
let trimOpen   = false;   // is the overlay currently shown?
let wasPlaying = false;   // pause state before trim opened (restored on close)
```

### Bootstrap sequence

```
IINA loads index.js
  └─ registers event.on('iina.window-loaded', doSetup)
  └─ eagerly calls doSetup() if core.window.loaded is already true
       └─ doSetup() (guarded by setupDone)
            ├─ setupOverlay()   → overlay.loadFile / overlay.onMessage registrations
            ├─ setupMenu()      → menu.item + menu.addItem
            └─ setupKeyBindings() → input.onKeyDown
```

### `setupOverlay()` details (`index.js:25-55`)

```js
function setupOverlay() {
  overlay.loadFile('overlay.html');

  overlay.onMessage('ready', () => {
    overlayReady = true;
    if (pendingInit) {
      overlay.postMessage('init', pendingInit);
      pendingInit = null;
    }
  });

  overlay.onMessage('save',   (d) => handleSave(d.start, d.end));
  overlay.onMessage('cancel', ()  => closeTrim());
  overlay.onMessage('seek',   (d) => {
    try { mpv.set('time-pos', d.pos); } catch (_) {}
  });
}
```

### `toggleTrim()` — open/close the overlay (`index.js:57-95`)

```js
function toggleTrim() {
  if (trimOpen) { closeTrim(); return; }

  let duration = 0;
  try { duration = mpv.getNumber('duration') || 0; } catch (_) {}
  if (duration <= 0) { core.osd('No video loaded'); return; }

  let currentPos = 0;
  try { currentPos = mpv.getNumber('time-pos') || 0; } catch (_) {}

  try { wasPlaying = !mpv.getFlag('pause'); } catch (_) { wasPlaying = false; }
  try { mpv.set('pause', true); } catch (_) {}

  trimOpen = true;
  overlay.setClickable(true);
  overlay.show();

  const initData = { duration, currentPos };
  if (overlayReady) {
    overlay.postMessage('init', initData);
  } else {
    pendingInit = initData;
  }
}
```

### `closeTrim()` — restore playback and hide overlay

```js
function closeTrim() {
  trimOpen = false;
  overlay.setClickable(false);
  overlay.hide();
  if (wasPlaying) {
    try { mpv.set('pause', false); } catch (_) {}
  }
}
```
</key_concepts>

<common_patterns>
## Common Patterns

### Adding a new host-side feature

1. Destructure any new IINA APIs at the top of `index.js` (never inline `iina.X`).
2. Add initialization inside `doSetup()` → delegate to a new `setupX()` function.
3. If the feature sends data to the overlay, always check `overlayReady` first.
4. If the feature needs a new permission, declare it in `Info.json`.

### Adding a key binding

```js
// inside setupKeyBindings()
input.onKeyDown('f', () => {
  doSomething();
  return true;  // return true to consume the event (prevent IINA default)
});
```

### Adding a menu item

```js
// inside setupMenu()
const item = menu.item('My Feature', myHandler, { keyBinding: 'Shift+Meta+f' });
menu.addItem(item);
```
</common_patterns>

<gotchas>
## Gotchas

- **`iina.window-loaded` may never fire** if a video is already open when the plugin loads. Always pair it with an eager `doSetup()` call guarded by `setupDone`.
- **`core.window.loaded` can throw** on older IINA versions — always wrap in `try/catch`.
- **`overlay.loadFile` is called once** in `setupOverlay()`, not on every `toggleTrim()`. The overlay HTML persists; only `show()`/`hide()` toggles visibility.
- **`overlayReady` is never reset to `false`** — once the overlay signals `ready`, it stays ready. If you need to reload the overlay WebView, you'd need to reset this flag.
- **`wasPlaying` must be captured before `mpv.set('pause', true)`** — capture the current pause state first, then pause.
</gotchas>
