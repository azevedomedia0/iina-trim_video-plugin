# Documentation

**IINA Trim Video Plugin** lets you trim the currently playing video directly inside [IINA](https://iina.io) and save the result as a new file — without switching to another app.

## Why This Plugin?

Trimming a video clip is a common task — cutting out an intro, saving a highlight, trimming silence at the end. Most solutions require opening a separate editor, importing your file, making the cut, and exporting. For quick trims, that workflow is unnecessary overhead.

This plugin puts trim controls directly in your player. You set your in and out points from the current playback position while the video is already open, hit Save, and you're done.

## How It Works

1. The plugin renders mark-in and mark-out controls on top of the IINA video window.
2. You click **Start Point** and **End Point** while playback is at the timestamps you want.
3. On save, the plugin calls `ffmpeg` with `-c copy` to cut the video at the selected range.
4. macOS presents a native save dialog so you can name and place the output file.

## Opening the Trim Interface

With a video open in IINA, trigger trim mode in either of two ways:

- **Menu:** Plugins → Trim Video…
- **Keyboard shortcut:** `⇧⌘T`

The trim controls will appear on top of the video window.

## Setting In/Out Points

The overlay shows the current playback time and two marking buttons:

- **Start Point** — marks the current playback time as the start of your trim
- **End Point** — marks the current playback time as the end of your trim

Play or seek the video to the desired timestamp, then click the matching point button. The readout shows the current time, marked **start time**, marked **end time**, and resulting **clip duration**.

### Keyboard Marking

| Key | Action |
|-----|--------|
| `Shift ←` | Mark the current playback time as the start point |
| `Shift →` | Mark the current playback time as the end point |

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `⇧⌘T` | Open / close the trim interface |
| `↵ Enter` | Save the trimmed clip |
| `Escape` | Cancel without saving |
| `Shift ←` | Mark start point |
| `Shift →` | Mark end point |

## Saving

Once both points are marked and the end point is after the start point, click **Save** or press `↵ Enter`.

A native macOS save dialog opens, letting you choose a filename and destination folder. The original video is never modified — the trimmed clip is always written to a new file.

## Cancelling

To close the trim interface without saving:

- Click **Cancel**, press `Escape`, or press `⇧⌘T` again

The video continues playing from where it was; nothing is written to disk.

## Export Quality

The plugin uses `ffmpeg -c copy`, meaning the video and audio streams are **copied without re-encoding**. This means:

- **Instant exports** — no transcoding time regardless of file size
- **No quality loss** — the output is bit-for-bit identical to the source within the cut range
- **Keyframe snapping** — cuts snap to the nearest keyframe (I-frame), which is typically within ~1 second of the marked point

For most content (YouTube downloads, screen recordings, camera footage) the keyframe interval is small enough that this is imperceptible.

## Requirements

- [IINA](https://iina.io) 1.5.2 or later
- [ffmpeg](https://ffmpeg.org) installed and available on your `PATH`

```bash
brew install ffmpeg
```

## Notes

- The plugin appears under IINA's **Plugins** menu, not the File menu.
- Export uses `ffmpeg -c copy`, so cuts snap to the nearest keyframe. For most content this is within ~1 second of the marked point.
- If `ffmpeg` is not found on your PATH, the export will fail. See [Installation](/guide/) to set it up.
