<img src="trim_video_logo.png" alt="IINA Trim Video Plugin" width="500"/>

# IINA Trim Video Plugin

Trim the currently playing video in [IINA](https://iina.io) and save it as a new file — without leaving the player.

## Features

- Mark start and end points from the current playback position
- Live current time, start, end, and duration readout
- Keyframe-accurate export via ffmpeg (fast, no re-encoding)
- Saves to a new file via macOS save dialog (original is never modified)

## Requirements

- [IINA](https://iina.io) 1.5.2 or later
- [ffmpeg](https://ffmpeg.org) installed and on your PATH

```bash
brew install ffmpeg
```

## Installation

**Via IINA (recommended):**

1. Open IINA → Preferences → Plugins
2. Click **+** and enter the GitHub URL:
   ```
   https://github.com/azevedomedia0/iina-trim_video-plugin
   ```

**Manual:**

1. Download or clone this repo
2. Double-click `iina-trim.iinaplugin` (or link the dev folder)

## Usage

1. Open a video in IINA
2. Trigger trim mode via **Plugins → Trim Video…** or press **⇧⌘T**
3. Play or seek to the desired in point, then click **Start Point**
4. Play or seek to the desired out point, then click **End Point**
5. Click **Save** — choose a filename and location
6. The trimmed clip is saved; original is untouched

Press **Cancel** or **⇧⌘T** again to close without saving.

## Notes

- Export uses `ffmpeg -c copy`, so the cut snaps to the nearest keyframe. For most content this is within ~1 second of the marked point.
- The plugin appears under IINA's **Plugins** menu (not File menu).
- Built for IINA 1.5.2, which draws the on-screen controller above plugin overlays. Watermark controls stay in the open video area, and Confirm stays available in the sidebar.

## License

MIT
