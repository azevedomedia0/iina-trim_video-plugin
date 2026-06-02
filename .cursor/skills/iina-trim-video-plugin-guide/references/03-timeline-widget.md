# Timeline Widget

> Self-contained overlay UI in `overlay.html` — fraction-based state, drag state machine, full-screen capture div, and real-time rendering.

**Source**: `overlay.html` (440 lines — inline CSS + JS, no bundler, no framework)

<overview>
## Overview

The timeline widget is a pure-JS/CSS component that lives entirely inside `overlay.html`. It renders a trim range on a horizontal track, supports dragging start/end handles, and click-to-seeks. All positions are stored as fractions in `[0, 1]` of the video duration; conversion to seconds happens only at `iina.postMessage` call sites.

The overlay renders at the top of the video window with a translucent panel. Interactive elements require `data-clickable` — IINA's WebView only routes mouse events to marked elements.
</overview>

<key_concepts>
## Key Concepts

### Fraction state variables

```js
var dur     = 0;    // video duration in seconds (from 'init' message)
var sf      = 0;    // start fraction [0, 1]
var ef      = 1;    // end fraction [0, 1]
var curFrac = 0;    // playhead fraction
var dragging = null; // 'start' | 'end' | null
```

`sf` and `ef` define the trim range. `curFrac` tracks the playhead for the scrubber indicator. `dragging` is the drag state machine's current mode.

### `fracAt(x)` — pixel to fraction

```js
function fracAt(x) {
  var b = trackRect();
  return clamp((x - b.left) / b.width, 0, 1);
}
```

`trackRect()` calls `getBoundingClientRect()` on `#timeline`. All coordinate math routes through `fracAt` — never hardcode pixel offsets.

### `render()` — fraction to pixel

```js
function render() {
  var sw = sf * 100;
  var ew = ef * 100;
  range.style.left  = sw + '%';
  range.style.width = (ew - sw) + '%';
  hs.style.left = sw + '%';
  he.style.left = ew + '%';
  cur.style.left = curFrac * 100 + '%';
  startEl.textContent = fmt(sf * dur);
  endEl.textContent   = fmt(ef * dur);
  durEl.textContent   = fmt((ef - sf) * dur);
}
```

`render()` is pure — it reads the fraction variables and writes CSS `left`/`width` percentages. Call it after any state mutation.

### `fmt(s)` — time formatter

```js
function fmt(s) {
  var h = Math.floor(s / 3600);
  var m = Math.floor((s % 3600) / 60);
  var sec = Math.floor(s % 60);
  var ms  = Math.round((s % 1) * 10);
  if (h > 0) return h + ':' + pad(m) + ':' + pad(sec) + '.' + ms;
  return m + ':' + pad(sec) + '.' + ms;
}
```

Outputs `M:SS.d` (under 1 hour) or `H:MM:SS.d`. Used for the start/end/duration info row.

### Minimum clip length enforcement

```js
var MIN_SECS = 0.1;  // minimum trim duration in seconds

// applied during drag:
sf = clamp(f, 0, ef - MIN_SECS / dur);
ef = clamp(f, sf + MIN_SECS / dur, 1);
```

`MIN_SECS / dur` converts the minimum to a fraction. This prevents zero-length clips.

### Handle color asymmetry

The two drag handles are intentionally different colors:

| Element | ID | Color | Hover |
|---------|----|-------|-------|
| Start handle | `#hs` | Yellow `#FFE54C` | — |
| Stop handle | `#he` | IINA blue `#0A84FF` | `#3a9fff` |

The stop handle also has a blue glow: `box-shadow: 0 1px 8px rgba(10,132,255,0.45)`.

The stop time display (`#t-end`) uses the `.tc.blue` CSS class to match:

```css
.tc.blue { color: #0A84FF; }
```

Apply `.tc.blue` to any time-code element that should match IINA blue. The start time display (`#t-start`) does not use this class.

Handle markup — both the `.handle` wrapper and the inner `.grip` child carry `data-clickable`:

```html
<div id="hs" class="handle" data-clickable><div class="grip" data-clickable></div></div>
<div id="he" class="handle" data-clickable><div class="grip" data-clickable></div></div>
```

The child `.grip` needs its own `data-clickable` because IINA's click-through check targets the element directly under the pointer. A child without the attribute lets clicks fall through to mpv, breaking drag on the grip area.

### `#drag-capture` — full-screen mouse capture

IINA only routes `mousemove`/`mouseup` to elements with `data-clickable`. Without a full-screen capture div, events are lost when the cursor leaves the trim panel during a drag.

```html
<!-- overlay.html — must appear BEFORE #trim-panel in DOM -->
<div id="drag-capture" data-clickable></div>
```

```css
#drag-capture {
  display: none;
  position: fixed;
  inset: 0;
  z-index: 999;
  cursor: ew-resize;
}
```

```js
function startDrag(which, e) {
  dragging = which;
  document.getElementById(which === 'start' ? 'hs' : 'he').classList.add('active');
  dragCapture.style.display = 'block';
  e.preventDefault();
  e.stopPropagation();
}

function endDrag() {
  if (!dragging) return;
  dragging = null;
  dragCapture.style.display = 'none';
  document.getElementById('hs').classList.remove('active');
  document.getElementById('he').classList.remove('active');
}
```
</key_concepts>

<usage>
## Usage

### Full drag state machine

```js
// Mousedown on a handle → start drag
document.getElementById('hs').addEventListener('mousedown', function (e) {
  startDrag('start', e);
});
document.getElementById('he').addEventListener('mousedown', function (e) {
  startDrag('end', e);
});

// Mousemove on capture div → update fraction, render, seek
dragCapture.addEventListener('mousemove', function (e) {
  if (!dragging || dur <= 0) return;
  var f = fracAt(e.clientX);
  var minFrac = MIN_SECS / dur;
  if (dragging === 'start') {
    sf = clamp(f, 0, ef - minFrac);
  } else {
    ef = clamp(f, sf + minFrac, 1);
  }
  curFrac = f;
  render();
  iina.postMessage('seek', { pos: f * dur });
});

// Mouseup on capture div → end drag
dragCapture.addEventListener('mouseup', endDrag);
```

### Click-to-seek with snap-to-nearest-handle

```js
document.getElementById('timeline').addEventListener('mousedown', function (e) {
  if (e.target.id === 'hs' || e.target.id === 'he') return;
  if (dur <= 0) return;
  var f = fracAt(e.clientX);
  var minFrac = MIN_SECS / dur;
  var which = Math.abs(f - sf) <= Math.abs(f - ef) ? 'start' : 'end';
  if (which === 'start') sf = clamp(f, 0, ef - minFrac);
  else                   ef = clamp(f, sf + minFrac, 1);
  curFrac = f;
  render();
  iina.postMessage('seek', { pos: f * dur });
  startDrag(which, e);
});
```

### Adding a new interactive element

```html
<!-- Must have data-clickable or mouse events won't reach it -->
<button id="my-btn" data-clickable>My Button</button>
```

```js
document.getElementById('my-btn').addEventListener('click', function () {
  iina.postMessage('myAction', {});
});
```
</usage>

<gotchas>
## Gotchas

- **`data-clickable` is mandatory on every node in the interactive subtree** — parent *and* all children. IINA's hit-test targets the element directly under the pointer; a child without the attribute lets events fall through to mpv even if its parent has it.
- **`#drag-capture` must be `display: none` when not dragging** — it sits at `z-index: 999` and will intercept all clicks if left visible.
- **`#drag-capture` must appear before `#trim-panel` in the DOM** — stacking context order matters for `z-index` to work correctly during drag.
- **`render()` must be called after every state mutation** — `sf`, `ef`, `curFrac` have no reactive binding; the DOM is only updated when `render()` runs.
- **Fractions never leave `overlay.html` as fractions** — always multiply by `dur` before `iina.postMessage`. The host works in absolute seconds.
- **`var` not `let`/`const` in overlay script** — the overlay runs in a plain `<script>` tag, not an ES module. Using `let`/`const` is fine but `var` is the established pattern. Don't mix module-style imports.
- **`MIN_SECS / dur` will be `Infinity` if `dur === 0`** — always guard on `dur > 0` before computing `minFrac`.
</gotchas>
