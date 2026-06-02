# Established Patterns

> Proven patterns from iina-trim_video-plugin. These are mandatory conventions, not suggestions.

<pattern_index>
## Pattern Index

| # | Pattern | XML Tag | When to Use |
|---|---------|---------|-------------|
| 1 | IINA API Destructuring | `<iina_destructuring>` | Every `index.js` file — module top |
| 2 | Defensive mpv Calls | `<defensive_mpv>` | Any read of mpv properties |
| 3 | Overlay Ready Handshake | `<overlay_ready_handshake>` | Any `overlay.postMessage` that depends on overlay init |
| 4 | Bidirectional Message Protocol | `<message_protocol>` | Adding any new overlay↔host communication |
| 5 | Fraction-Based Timeline State | `<fraction_state>` | All overlay position/time state |
| 6 | Drag Capture Div | `<drag_capture>` | Any drag interaction in the overlay |
| 7 | Double-Setup Guard | `<double_setup_guard>` | One-time plugin initialization |
| 8 | Module-Level Duration Cache | `<duration_cache>` | Key-binding handlers that need fraction conversion |
| 9 | Host→Overlay→Host Round-Trip | `<round_trip_message>` | Messages where overlay must reply after updating state |
| 10 | Arrow Key Nudge | `<arrow_nudge>` | Frame-accurate handle adjustment via keyboard |
| 11 | Thumbnail Generation | `<thumbnail_gen>` | Best-effort ffmpeg thumbnail strip on trim open |
| 12 | MIN_SECS Enforcement | `<min_secs>` | Anywhere the trim selection length is validated |
| 13 | Deferred Async in Sync Toggle | `<deferred_async_toggle>` | Async side-effects (e.g. thumbnail send) inside a sync toggle function |
</pattern_index>

---

<iina_destructuring>
## 1. IINA API Destructuring

Destructure the injected `iina` global once at module top. Never call `iina.X.Y` at call sites.

### Pattern

```js
// index.js — line 1
const { console: log, core, event, mpv, overlay, utils, menu, input } = iina;
```

### Rules

- Rename `console` to `log` to avoid shadowing the built-in.
- All IINA APIs (`mpv`, `overlay`, `core`, `utils`, `menu`, `input`, `event`) accessed by their destructured names only.
- Add new APIs to the destructure line, not as `iina.newApi` at the call site.

### Anti-Pattern

```js
// BAD: inline iina.mpv calls scattered through the file
function getTime() {
  return iina.mpv.getNumber('time-pos');
}
```
</iina_destructuring>

---

<defensive_mpv>
## 2. Defensive mpv Calls

mpv property reads throw if no video is loaded. Always wrap in `try/catch` with a safe default initialized before the block.

### Pattern

```js
// index.js:66-71
let duration = 0;
try { duration = mpv.getNumber('duration') || 0; } catch (_) {}

let currentPos = 0;
try { currentPos = mpv.getNumber('time-pos') || 0; } catch (_) {}

// Guard business logic on the result
if (duration <= 0) { core.osd('No video loaded'); return; }
```

### Rules

- Initialize a safe default (`0`, `''`, `false`) before the `try`.
- Swallow errors with `catch (_) {}` — do not re-throw or log.
- Always guard downstream logic on the result (e.g., `if (duration <= 0) return`).

### Anti-Pattern

```js
// BAD: throws when no video is loaded
const duration = mpv.getNumber('duration');
```
</defensive_mpv>

---

<overlay_ready_handshake>
## 3. Overlay Ready Handshake

The overlay WebView may not have finished loading when `toggleTrim()` fires. Queue `initData` in `pendingInit` and flush it when the overlay sends `'ready'`.

### Pattern

```js
// index.js — setup phase (register once)
overlay.onMessage('ready', () => {
  overlayReady = true;
  if (pendingInit) {
    overlay.postMessage('init', pendingInit);
    pendingInit = null;
  }
});

// index.js — toggle phase (called on each open)
const initData = { duration, currentPos };
if (overlayReady) {
  overlay.postMessage('init', initData);
} else {
  pendingInit = initData;   // flushed above when 'ready' fires
}
```

```js
// overlay.html — last line of script block
iina.postMessage('ready', {});
```

### Rules

- The overlay ALWAYS sends `'ready'` after its script runs — rely on this.
- `pendingInit` holds at most one pending payload; overwrite on repeated quick toggles.
- Set `pendingInit = null` after flushing to prevent double-send.

### Anti-Pattern

```js
// BAD: assumes overlay is ready immediately
overlay.show();
overlay.postMessage('init', { duration, currentPos });  // races with WebView load
```
</overlay_ready_handshake>

---

<message_protocol>
## 4. Bidirectional Message Protocol

All overlay↔host communication uses named string messages with plain-object payloads.

### Complete Message Table

| Direction | Message | Payload | Trigger |
|-----------|---------|---------|---------|
| overlay → host | `ready` | `{}` | Overlay script loaded |
| overlay → host | `save` | `{ start: number, end: number }` | Save button / Enter key |
| overlay → host | `cancel` | `{}` | Cancel button / Escape |
| overlay → host | `seek` | `{ pos: number }` | Timeline click |
| overlay → host | `loop` | `{ start, end, seekTo }` | Handle dragged / nudged |
| host → overlay | `init` | `{ duration, currentPos, thumbs[] }` | Trim opened |
| host → overlay | `time` | `{ pos }` | 100ms playhead update interval |
| host → overlay | `setStart` | `{ frac }` | `Shift+Left` key binding |
| host → overlay | `setEnd` | `{ frac }` | `Shift+Right` key binding |
| host → overlay | `triggerSave` | `{}` | Host `Enter` key binding |

### Pattern

```js
// host → overlay (index.js)
overlay.postMessage('init', { duration, currentPos, thumbs });

// overlay → host (overlay.html)
iina.postMessage('save', { start: sf * dur, end: ef * dur });
iina.postMessage('seek', { pos: f * dur });

// host receives (index.js)
overlay.onMessage('save', (data) => handleSave(data.start, data.end));
overlay.onMessage('cancel', () => closeTrim());
overlay.onMessage('seek', (data) => { try { mpv.set('time-pos', data.pos); } catch(_){} });

// overlay receives (overlay.html)
iina.onMessage('init', function (data) { dur = data.duration || 0; /* … */ });
```

### Rules

- Message names are lowercase strings; payloads are plain objects (no class instances).
- Bundle related state into one message rather than sending multiple sequential messages.
- New messages must be added symmetrically: a sender and a receiver.

### Anti-Pattern

```js
// BAD: split state into multiple messages
overlay.postMessage('setDuration', { duration });
overlay.postMessage('setPosition', { currentPos });   // race between the two
```
</message_protocol>

---

<fraction_state>
## 5. Fraction-Based Timeline State

The overlay stores all positions as fractions `[0, 1]`. Conversion to absolute seconds happens only at `postMessage` call sites.

### Pattern

```js
// overlay.html — state
var sf = 0;        // start fraction [0, 1]
var ef = 1;        // end fraction [0, 1]
var curFrac = 0;   // playhead fraction [0, 1]

// Convert pixel x → fraction
function fracAt(x) {
  var b = trackRect();
  return clamp((x - b.left) / b.width, 0, 1);
}

// Convert to seconds ONLY on send
iina.postMessage('save', { start: sf * dur, end: ef * dur });
iina.postMessage('seek', { pos: f * dur });

// render() maps fractions to pixels — never stores seconds
function render() {
  hs.style.left = (sf * 100) + '%';
  he.style.left = (ef * 100) + '%';
  playhead.style.left = (curFrac * 100) + '%';
}
```

### Rules

- `sf`, `ef`, `curFrac` are always fractions — never mutate them with second values.
- `dur` (seconds) is received via `init` and used only for conversion at message boundaries.
- `render()` always reads fractions; never passes seconds to CSS.

### Anti-Pattern

```js
// BAD: stores absolute time in state
var startSec = 0;
var endSec = dur;
// Now render() must know dur and unit-convert — fragile
```
</fraction_state>

---

<drag_capture>
## 6. Drag Capture Div

IINA only routes mouse events to elements with `data-clickable`. A full-screen transparent `#drag-capture` div is shown during drag to capture `mousemove`/`mouseup` events that would otherwise be lost when the cursor leaves the trim panel.

### Pattern

```html
<!-- overlay.html — must appear before trim-panel in DOM so z-index stacking works -->
<div id="drag-capture" data-clickable></div>
```

```css
/* overlay.html — always hidden by default */
#drag-capture {
  display: none;
  position: fixed;
  inset: 0;
  z-index: 999;
  cursor: ew-resize;
}
```

```js
// overlay.html — drag lifecycle
function startDrag(which, e) {
  dragging = which;
  dragCapture.style.display = 'block';   // ← activate full-screen capture
  e.preventDefault();
  e.stopPropagation();
}

function endDrag() {
  dragging = null;
  dragCapture.style.display = 'none';    // ← deactivate
}
```

### Rules

- Every interactive element (buttons, handles, timeline, capture div) needs `data-clickable`.
- `data-clickable` must be applied to **every node in an interactive subtree**, not just the outermost wrapper. IINA's hit-test checks the element directly under the pointer — a child without `data-clickable` lets clicks fall through to mpv. Example: both `.handle` and its child `.grip` div must carry the attribute.
- `#drag-capture` must be `z-index: 999` to sit above all other overlay content during drag.
- Always `display: none` when not dragging — otherwise it intercepts all mouse events.

### Anti-Pattern

```js
// BAD: omit capture div — mouseup is lost when cursor exits trim panel
document.addEventListener('mouseup', endDrag);   // won't fire outside IINA overlay bounds
```
</drag_capture>

---

<double_setup_guard>
## 7. Double-Setup Guard

`iina.window-loaded` may never fire if a window is already open when the plugin loads. A `setupDone` flag prevents double initialization when both the event fires and the eager call runs.

### Pattern

```js
// index.js:12-20
let setupDone = false;

function doSetup() {
  if (setupDone) return;
  setupDone = true;
  setupOverlay();
  setupMenu();
  setupKeyBindings();
}

event.on('iina.window-loaded', doSetup);
try { if (core.window.loaded) doSetup(); } catch (_) {}
```

### Rules

- Check `setupDone` as the first line of `doSetup`.
- Register the event listener AND call eagerly — both are required.
- Wrap `core.window.loaded` in `try/catch` (unavailable on older IINA versions).

### Anti-Pattern

```js
// BAD: only registers event — plugin never activates if window is already open
event.on('iina.window-loaded', () => {
  setupOverlay();
  setupMenu();
});
```
</double_setup_guard>

---

<duration_cache>
## 8. Module-Level Duration Cache

`trimDuration` is a module-level variable set when the trim UI opens and cleared to `0` when it closes. Key-binding handlers use it to convert `time-pos` to a fraction without an extra `mpv.getNumber('duration')` call.

### Pattern

```js
// index.js — module level
let trimDuration = 0;

// Set when trim opens (toggleTrim)
let dur = 0;
try { dur = mpv.getNumber('duration') || 0; } catch (_) {}
trimDuration = dur;

// Cleared when trim closes (closeTrim)
trimDuration = 0;

// Key-binding handler uses cache — no extra mpv call needed
input.onKeyDown('Shift+LEFT', () => {
  if (!trimOpen || trimDuration <= 0) return false;
  let pos = 0;
  try { pos = mpv.getNumber('time-pos') || 0; } catch (_) {}
  overlay.postMessage('setStart', { frac: pos / trimDuration });
  return true;
});
```

### Rules

- Always guard on `trimDuration <= 0` before using it (no video or trim closed).
- Clear `trimDuration` in `closeTrim()` so stale values don't leak between sessions.
- Only cache values stable for the lifetime of the trim session (duration is stable; `time-pos` is not, so read it live).

### Anti-Pattern

```js
// BAD: reads duration inside every key handler — extra mpv IPC roundtrip
input.onKeyDown('Shift+LEFT', () => {
  let dur = 0;
  try { dur = mpv.getNumber('duration') || 0; } catch (_) {}
  // …
});
```
</duration_cache>

---

<round_trip_message>
## 9. Host→Overlay→Host Round-Trip

Some host→overlay messages cause the overlay to update its state and immediately reply with a follow-up message back to the host. `setStart`/`setEnd` → `loop` is the canonical example.

### Pattern

```js
// Host sends (index.js)
overlay.postMessage('setStart', { frac: pos / trimDuration });

// Overlay receives, clamps, renders, replies (overlay.html)
iina.onMessage('setStart', function (data) {
  if (dur <= 0) return;
  var minFrac = MIN_SECS / dur;
  sf = clamp(data.frac || 0, 0, ef - minFrac);
  render();
  iina.postMessage('loop', { start: sf * dur, end: ef * dur, seekTo: sf * dur });
});

// Host receives reply (index.js)
overlay.onMessage('loop', (data) => {
  try { mpv.set('time-pos', data.seekTo); } catch (_) {}
  // set A-B loop points…
});
```

### Rules

- The overlay must clamp the incoming fraction before applying it — respect `MIN_SECS` gap between `sf` and `ef`.
- Always call `render()` before sending the reply so the UI is consistent with the reported values.
- The reply message (`loop`) must include all state the host needs to sync — don't require a second round-trip.

### Anti-Pattern

```js
// BAD: overlay applies fraction without clamping — start and end can overlap
sf = data.frac;
render();
iina.postMessage('loop', { start: sf * dur, end: ef * dur });
```
</round_trip_message>

---

<arrow_nudge>
## 10. Arrow Key Nudge

The overlay handles `ArrowLeft`/`ArrowRight` to nudge the nearest handle by 1/30 of a second (≈1 frame). With `Shift`, the delta is 1 second. The nearest handle to `curFrac` (playhead) is selected automatically.

### Pattern

```js
// overlay.html — keydown handler
if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
  var delta = (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 1/30) / dur;
  var distS = Math.abs(curFrac - sf);
  var distE = Math.abs(curFrac - ef);
  if (distS <= distE) {
    sf = clamp(sf + delta, 0, ef - minFrac);
    seekTo = sf * dur;
  } else {
    ef = clamp(ef + delta, sf + minFrac, 1);
    seekTo = ef * dur;
  }
  render();
  sendLoop(seekTo);
}
```

### Rules

- Nearest handle is determined by proximity of `curFrac` to `sf` vs `ef` — no explicit handle selection.
- Always clamp after applying delta to maintain `MIN_SECS` gap between handles.
- Call `sendLoop(seekTo)` after nudge so mpv A-B loop and playhead stay in sync.

### Anti-Pattern

```js
// BAD: always nudge start handle regardless of playhead position
sf = clamp(sf + delta, 0, ef - minFrac);
```
</arrow_nudge>

---

<thumbnail_gen>
## 11. Thumbnail Generation

Thumbnails are generated asynchronously via ffmpeg into a temp directory, passed to the overlay in the `init` message, and cleaned up when the trim UI closes. Generation is fully skipped if ffmpeg is absent.

### Pattern

```js
// index.js — generateThumbnails()
const interval = Math.max(1, Math.floor(duration / MAX_THUMBS));
thumbDir = `/tmp/iina-trim-${Date.now()}`;
await utils.exec('ffmpeg', [
  '-ss', '0', '-i', inputPath,
  '-vf', `fps=1/${interval},scale=${thumbW}:-1`,
  '-frames:v', String(MAX_THUMBS),
  '-vsync', 'vfr',
  `${thumbDir}/thumb_%03d.jpg`
]);
// thumbs[] is an array of absolute paths passed in init message

// index.js — closeTrim() cleanup
await utils.exec('rm', ['-rf', thumbDir]);
thumbDir = null;
```

```html
<!-- overlay.html — thumbnail strip -->
<!-- img elements are proportional-width, 50% opacity, pointer-events: none -->
<img src="file:///tmp/iina-trim-.../thumb_001.jpg" style="pointer-events:none; opacity:0.5">
```

### Rules

- Always check `utils.fileInPath('ffmpeg')` before attempting thumbnail generation; skip silently if absent.
- Thumbnails are best-effort — the plugin must function correctly without them.
- Always `rm -rf` the temp directory in `closeTrim()`, not just on successful save.

### Anti-Pattern

```js
// BAD: crash if ffmpeg is missing
await utils.exec('ffmpeg', [...args]);   // throws if ffmpeg absent; blocks trim open
```
</thumbnail_gen>

---

<min_secs>
## 12. MIN_SECS Enforcement

A 1-second minimum selection is enforced in the overlay both in clamping logic and via the Save button's disabled state.

### Pattern

```js
// overlay.html
var MIN_SECS = 1;
var minFrac = MIN_SECS / dur;   // recomputed whenever dur changes

// In clamp calls — maintain minimum gap between sf and ef
sf = clamp(sf + delta, 0, ef - minFrac);
ef = clamp(ef + delta, sf + minFrac, 1);

// Disable Save when selection is too short
document.getElementById('btn-save').disabled = (ef - sf) * dur < MIN_SECS;
```

### Rules

- `minFrac` must be derived from `MIN_SECS / dur` — never hardcode a fraction.
- Apply to both handle clamp operations (`sf` upper bound = `ef - minFrac`; `ef` lower bound = `sf + minFrac`).
- Recompute `minFrac` after any `dur` update (e.g., inside the `init` message handler).

### Anti-Pattern

```js
// BAD: hardcoded fraction — breaks for short or long videos
sf = clamp(sf + delta, 0, ef - 0.01);
```
</min_secs>

---

<deferred_async_toggle>
## 13. Deferred Async in Sync Toggle

When a sync toggle function needs async side-effects (e.g. thumbnail generation), fire the async call with `.then()` after the sync work completes. Guard the callback with `if (trimOpen)` to avoid posting to a closed overlay. Do not make the toggle function itself `async` — IINA key handlers may not tolerate async toggles.

### Pattern

```js
// index.js — toggleTrim (synchronous)
function toggleTrim() {
  trimOpen = true;
  const initData = { duration, currentPos };
  if (overlayReady) {
    overlay.postMessage('init', initData);
  } else {
    pendingInit = initData;
  }

  // Async side-effect: fire and forget, guarded by trimOpen check
  const inputPath = mpv.getString('path');
  if (inputPath) {
    generateThumbnails(inputPath, duration).then(thumbs => {
      if (trimOpen) overlay.postMessage('thumbs', { thumbs });
    }).catch(() => {});
  }
}
```

```js
// overlay.html — dedicated handler for the deferred message
iina.onMessage('thumbs', function (data) {
  thumbs = data.thumbs || [];
  try { renderThumbs(); } catch (_) {}
});
```

### Rules

- Keep the toggle function synchronous; use `.then()` for async continuation.
- Always guard the `.then()` callback with the relevant open/active flag (`trimOpen`) — the overlay may have closed before the promise resolves.
- Always `.catch(() => {})` to prevent unhandled rejection noise.
- Handle the deferred message defensively in the overlay (try/catch, fallback to empty array) since it may arrive before or after `init`.

### Anti-Pattern

```js
// BAD: async toggle — IINA key handlers may not handle async functions correctly
async function toggleTrim() {
  const thumbs = await generateThumbnails(inputPath, duration);
  overlay.postMessage('init', { duration, currentPos, thumbs });  // blocks open on thumbnail generation
}
```
</deferred_async_toggle>
