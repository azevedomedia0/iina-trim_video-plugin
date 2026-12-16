---
name: iina-trim-video-plugin-guide
description: |
  Development guide for azevedomedia0/iina-trim_video-plugin. Covers the two-context plugin architecture (JavaScriptCore host + WebKit overlay), IINA API usage patterns, bidirectional message protocol, ffmpeg export flow, thumbnail generation, and timeline drag/nudge interactions. Use when adding features to this IINA plugin, debugging overlay rendering or click events, modifying the trim timeline widget, working on the overlay↔host message bus, fixing ffmpeg export behavior, or adding keyboard shortcuts to the trim UI. Do NOT use for general IINA player issues unrelated to plugin development, or for VitePress documentation questions handled by standard VitePress docs.
lastUpdated: "2026-06-02T17:00:22.904Z"
generatedBy: lore
conversationCount: 0
---

<quick_reference>
## Quick Reference

| Task | Action |
|------|--------|
| Add a new host-side feature | Edit `index.js` — destructure from `iina`, add to `doSetup()` |
| Add a new overlay UI element | Edit `overlay.html` — add `data-clickable` to any interactive element |
| Send data host → overlay | `overlay.postMessage('name', payload)` after checking `overlayReady` |
| Send thumbnails to overlay | `overlay.postMessage('thumbs', { thumbs })` — sent async after `generateThumbnails` resolves, guarded by `if (trimOpen)` |
| Send data overlay → host | `iina.postMessage('name', payload)` |
| Add a menu item | `menu.item('Label', handler, { keyBinding: '...' })` + `menu.addItem(item)` |
| Add a key binding | `input.onKeyDown('KEY', () => { ...; return true; })` |
| Set trim start to current position | `Shift+Left` — posts `setStart` with `{ frac: time-pos / trimDuration }` to overlay |
| Set trim end to current position | `Shift+Right` — posts `setEnd` with `{ frac: time-pos / trimDuration }` to overlay |
| New host→overlay message with round-trip reply | Send `setStart`/`setEnd` `{ frac }` → overlay clamps, renders, replies with `loop` `{ start, end, seekTo }` |
| Run ffmpeg | `await utils.exec('ffmpeg', [...args])` — check `utils.fileInPath('ffmpeg')` first |
| Declare a new permission | Add to `Info.json` → `permissions` array |
| Nudge a handle by 1 frame | `ArrowLeft`/`ArrowRight` in overlay (1/30s); `Shift+Arrow` = 1s |
| Established patterns | See [established-patterns.md](established-patterns.md) |
| Architecture/guidelines | See [guidelines.md](guidelines.md) |
| Deep-dive references | See [references/INDEX.md](references/INDEX.md) |
</quick_reference>

<architecture>
## Architecture Overview

The plugin has two isolated runtime contexts that communicate via a named message bus. `index.js` runs in JavaScriptCore (the IINA plugin host) and owns all native state: mpv playback position, file path, pause flag, shell execution (ffmpeg, osascript), and thumbnail generation. `overlay.html` runs in a sandboxed WebKit WebView and owns only UI state: start/end fractions and the playhead position.

```
index.js (JavaScriptCore)          overlay.html (WebKit WebView)
─────────────────────────          ─────────────────────────────
owns: mpv state, file path         owns: sf, ef, curFrac (fractions)
owns: ffmpeg / osascript calls     owns: timeline widget, drag state
owns: overlay lifecycle            owns: keyboard nudge (Arrow keys)
owns: thumbnail generation         signals: ready | save | cancel | seek | loop
                  │                         ▲
   overlay.postMessage('init', …)           │   ← sync, no thumbs
   overlay.postMessage('thumbs', …)         │   ← async, after generateThumbnails resolves
   overlay.postMessage('setStart', …)       │
   overlay.postMessage('triggerSave', {})   │
                  │                iina.postMessage('save'|'seek'|'loop'|…)
                  ▼                         │
          IINA message bus ◄────────────────┘
```

The overlay works entirely in fractions `[0, 1]` of video duration. Conversion to absolute seconds happens only at message boundaries (`sf * dur`, `ef * dur`) — never inside overlay rendering logic. This makes the UI viewport-size agnostic.

A ready-handshake pattern handles the race between overlay load and `toggleTrim()` firing. The host queues `initData` in `pendingInit` until the overlay sends `'ready'`, then flushes it. `toggleTrim` is synchronous — thumbnails are generated in the background via `.then()` and sent as a separate `thumbs` message once ready, guarded by `if (trimOpen)`. See [established-patterns.md](established-patterns.md) for full pattern details.
</architecture>

<entry_points>
## Key Entry Points

| File | Purpose |
|------|---------|
| `index.js` | Plugin bootstrap, IINA API setup, overlay lifecycle, key bindings, A-B loop, thumbnail generation, ffmpeg export |
| `overlay.html` | Self-contained overlay UI: timeline widget, drag state machine, keyboard nudge, message bridge |
| `Info.json` | IINA plugin manifest: `com.azevedomedia.iina-trim` v0.1.0, 5 declared permissions |
| `package.json` | npm metadata; `iina-plugin-definition` devDep enables IDE type support |
| `jsconfig.json` | Enables `checkJs: true` + IINA type acquisition |
</entry_points>

<patterns>
## Coding Patterns (Summary)

Nine patterns govern this plugin. Full code examples, rules, and anti-patterns are in [established-patterns.md](established-patterns.md).

1. **IINA API Destructuring** — Destructure `iina` once at module top; never call `iina.mpv.X` inline.
2. **Defensive mpv Calls** — Always wrap mpv reads in `try/catch` with a safe default; swallow errors silently.
3. **Overlay Ready Handshake** — Queue `initData` in `pendingInit`; flush when overlay sends `'ready'`.
4. **Bidirectional Message Protocol** — Named string messages with plain-object payloads; 10 message types across host↔overlay boundary.
5. **Fraction-Based Timeline State** — Store all positions as `[0,1]` fractions; convert to seconds only on `postMessage`.
6. **Drag Capture Div** — Full-screen `#drag-capture` div with `data-clickable` activated during drag to prevent lost `mousemove`/`mouseup` events.
7. **Double-Setup Guard** — `setupDone` flag prevents double-init; register `iina.window-loaded` AND eagerly call setup if window is already open.
8. **Module-Level Duration Cache** — `trimDuration` set on open, cleared on close; key-binding handlers convert `time-pos` without an extra mpv round-trip.
9. **Host→Overlay→Host Round-Trip** — `setStart`/`setEnd` → overlay clamps + renders → replies with `loop`; host syncs mpv A-B loop.
</patterns>

<architecture_decisions>
## Architecture Decisions

- **No bundler, no framework** — Plugin ships plain JS/HTML. JavaScriptCore loads `index.js` directly; a build step would complicate installation.
- **`iina-plugin-definition` as devDep only** — Provides `checkJs` type inference for the `iina` global; never loaded at runtime.
- **Fractions over absolute time in overlay** — Makes overlay viewport-size agnostic; pixel math stays local to the WebView.
- **osascript for save dialog** — IINA's plugin API has no native file picker; `choose file name` via `osascript` is the macOS escape hatch.
- **`ffmpeg -c copy`** — No re-encode for speed. Trade-off: cuts snap to nearest keyframe, not exact handle position (documented in README).
- **`-ss` before `-i` (input seeking)** — Fast seek in ffmpeg; avoids decoding frames before the trim start point.
- **A-B loop mirrors trim selection** — mpv's `ab-loop-a`/`ab-loop-b` are set in real-time as handles drag, giving live preview of the trimmed region.
- **Thumbnail cleanup on close** — `cleanupThumbnails()` via `rm -rf` always runs in `closeTrim()`, preventing `/tmp` accumulation.
- **VitePress docs separate from plugin source** — `docs/` has its own `package.json`, built/deployed independently via GitHub Actions, keeping the plugin directory clean for IINA installation.
</architecture_decisions>

<conventions>
## Conventions

- All IINA APIs accessed via destructured names (`mpv`, `overlay`, `core`, etc.) — never `iina.X.Y` at call sites.
- `console` renamed to `log` at destructure to avoid shadowing the built-in.
- Overlay UI state in `var` (not `const`/`let`) — the overlay runs in a plain script tag, not a module.
- Every mpv property read wrapped in `try/catch` with a numeric/string/boolean default.
- Interactive overlay elements must have `data-clickable` attribute or IINA will not route mouse events to them.
- New IINA permissions must be declared in `Info.json` → `permissions` array before calling the guarded API.
- Async shell calls (`utils.exec`) always check `status` before using output; non-zero status surfaces via `core.osd`.
- Arrow key nudge granularity: 1/30s (≈1 frame) unmodified, 1s with Shift. Nearest handle to playhead is moved.
- File organization: plugin root contains only plugin files; `docs/` is isolated with its own `package.json`.
</conventions>

<validation>
## Validation Checkpoints

After any implementation:

- [ ] New interactive overlay elements have `data-clickable` attribute
- [ ] Any new mpv property read is wrapped in `try/catch` with a safe default
- [ ] New IINA APIs are destructured at the top of `index.js`, not called as `iina.X.Y`
- [ ] New permissions required by added APIs are declared in `Info.json`
- [ ] Messages sent host → overlay check `overlayReady` before calling `overlay.postMessage`
- [ ] Overlay state stays in fractions; seconds conversion only happens at `iina.postMessage` call sites
- [ ] Save button disabled when `(ef - sf) * dur < MIN_SECS` (1 second minimum enforced)
</validation>

<troubleshooting>
## Known Issues / Troubleshooting

| Symptom | Cause | Fix |
|---------|-------|-----|
| Clicks on overlay element do nothing | Missing `data-clickable` attribute | Add `data-clickable` to the element in `overlay.html` |
| `overlay.postMessage('init', …)` sends but overlay never receives | `toggleTrim()` fired before overlay sent `'ready'` | Store in `pendingInit`; flush in the `'ready'` handler |
| mpv call throws on startup | No video loaded when plugin initializes | Wrap in `try/catch`; guard business logic on result |
| Drag handle sticks / `mouseup` lost | Cursor left trim panel during drag without capture div active | Ensure `#drag-capture` shows on `startDrag` and hides on `endDrag` |
| ffmpeg not found OSD message | `ffmpeg` not in `$PATH` | `brew install ffmpeg`; check with `utils.fileInPath('ffmpeg')` |
| Cut doesn't start at exact handle position | `ffmpeg -c copy` snaps to keyframe | Known trade-off; remove `-c copy` to re-encode (slow) |
| Setup runs twice / duplicate menu items | `iina.window-loaded` fired after eager setup | `setupDone` guard prevents this — ensure it's checked first in `doSetup()` |
| Overlay doesn't appear | Missing permission in `Info.json` | Add `video-overlay` (and `file-system` for `utils.exec`) to permissions |
| Save button always disabled | Selection shorter than 1 second | Drag handles further apart; `MIN_SECS = 1` is enforced in overlay |
| Thumbnails not showing | ffmpeg absent or `/tmp` write failure | Thumbnails are best-effort; plugin still works without them |
</troubleshooting>

<recent_changes>
## Recent Changes

| Date | Description |
|------|-------------|
| 2026-12-15 | Target IINA 1.5.2: keep watermark controls clear of the OSC, sidebar follows light and dark appearance |
| 2026-06-02 | `toggleTrim` made synchronous; `thumbs` split into separate async message; `data-clickable` required on `.grip` child elements |
| 2026-06-02 | Chore: add logo and package-lock so README renders correctly |
| 2026-06-02 | Chore: bump version to 0.1.0 |
</recent_changes>

## Additional Resources

- [Established Patterns](established-patterns.md) — mandatory patterns with code examples and anti-patterns
- [Guidelines](guidelines.md) — configuration, dependencies, and import reference
- [Reference Docs](references/INDEX.md) — deep-dive documentation index
