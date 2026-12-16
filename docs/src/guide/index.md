# Installation

## Requirements

Before installing, make sure you have:

- **[IINA](https://iina.io) 1.5.2 or later** — the macOS media player this plugin runs inside
- **[ffmpeg](https://ffmpeg.org)** — used to perform the actual video cut

Install ffmpeg via Homebrew if you don't have it:

```bash
brew install ffmpeg
```

Verify it's on your PATH:

```bash
ffmpeg -version
```

## Install via IINA (Recommended)

1. Open **IINA** → **Preferences** → **Plugins**
2. Click **+** and enter the GitHub URL:
   ```
   https://github.com/azevedomedia0/iina-trim_video-plugin
   ```
3. IINA will fetch and install the plugin automatically.

## Manual Installation

1. [Download or clone](https://github.com/azevedomedia0/iina-trim_video-plugin) this repository
2. Double-click the `iina-trim.iinaplugin` bundle to install, **or** link the dev folder directly in IINA's plugin preferences for development use

## Permissions

The plugin requests the following IINA permissions:

| Permission | Purpose |
|---|---|
| `show-osd` | Display on-screen messages |
| `show-alert` | Show the file chooser and the save-name prompt |
| `video-overlay` | Draw the watermark image on the video |
| `file-system` | Read the current file path and run `ffmpeg` to export |
