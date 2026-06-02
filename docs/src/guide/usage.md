# Documentation

**IINA Trim Video Plugin** lets you trim the currently playing video directly inside [IINA](https://iina.io) and save the result as a new file — without switching to another app.

## Why This Plugin?

Trimming a video clip is a common task — cutting out an intro, saving a highlight, trimming silence at the end. Most solutions require opening a separate editor, importing your file, making the cut, and exporting. For quick trims, that workflow is unnecessary overhead.

This plugin puts a trim timeline directly in your player. You set your in and out points while the video is already open, hit Save, and you're done.

## How It Works

1. The plugin renders a draggable timeline overlay on top of the IINA video window.
2. You drag the **left handle** to set the start point and the **right handle** to set the end.
3. On save, the plugin calls `ffmpeg` with `-c copy` to cut the video at the selected range.
4. macOS presents a native save dialog so you can name and place the output file.

## Opening the Trim Interface

With a video open in IINA, trigger trim mode in either of two ways:

- **Menu:** Plugins → Trim Video…
- **Keyboard shortcut:** `⇧⌘T`

The trim timeline overlay will appear at the bottom of the video window.

## Setting In/Out Points

The overlay shows a timeline strip spanning the full video duration, with two draggable handles:

- **Left handle** — sets the **start** (in point) of your trim
- **Right handle** — sets the **end** (out point) of your trim

Drag the handles to the desired positions. A readout below the timeline shows the current **start time**, **end time**, and **clip duration** as you drag.

**Click anywhere on the timeline** to snap the nearest handle to that position and seek the video there — useful for previewing a specific frame before locking in your cut.

### Playhead

A thin white line on the timeline marks the current video position. It updates as you click around the timeline, so you always know exactly where you are in the clip.

### Fine-tuning with the keyboard

Once the trim interface is open you can nudge handles with the arrow keys:

| Key | Action |
|-----|--------|
| `←` / `→` | Move nearest handle by one frame (~1/30 s) |
| `Shift ←` / `Shift →` | Move nearest handle by 1 second |

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `⇧⌘T` | Open / close the trim interface |
| `↵ Enter` | Save the trimmed clip |
| `Escape` | Cancel without saving |
| `←` / `→` | Nudge nearest handle one frame |
| `Shift ←` / `Shift →` | Nudge nearest handle one second |

## Saving

Once your handles are in position, click **Save** or press `↵ Enter`.

A native macOS save dialog opens, letting you choose a filename and destination folder. The original video is never modified — the trimmed clip is always written to a new file.

## Cancelling

To close the trim interface without saving:

- Click **Cancel**, press `Escape`, or press `⇧⌘T` again

The video continues playing from where it was; nothing is written to disk.

## Export Quality

The plugin uses `ffmpeg -c copy`, meaning the video and audio streams are **copied without re-encoding**. This means:

- **Instant exports** — no transcoding time regardless of file size
- **No quality loss** — the output is bit-for-bit identical to the source within the cut range
- **Keyframe snapping** — cuts snap to the nearest keyframe (I-frame), which is typically within ~1 second of the handle position

For most content (YouTube downloads, screen recordings, camera footage) the keyframe interval is small enough that this is imperceptible.

## Requirements

- [IINA](https://iina.io) 1.3.0 or later
- [ffmpeg](https://ffmpeg.org) installed and available on your `PATH`

```bash
brew install ffmpeg
```

## Notes

- The plugin appears under IINA's **Plugins** menu, not the File menu.
- Export uses `ffmpeg -c copy`, so cuts snap to the nearest keyframe. For most content this is within ~1 second of the handle position.
- If `ffmpeg` is not found on your PATH, the export will fail. See [Installation](/guide/) to set it up.
