# iina-trim-video-plugin Reference Documentation

<overview>
## Overview

Deep-dive reference docs for the `azevedomedia0/iina-trim_video-plugin` — an IINA media player plugin that adds in-player video trimming via a translucent overlay timeline and ffmpeg export.

The plugin has two isolated runtime contexts (`index.js` in JavaScriptCore, `overlay.html` in WebKit) communicating via a named message bus. These docs cover each major subsystem.
</overview>

<documentation_files>
## Documentation Files

| # | File | Topic | When to Use |
|---|------|-------|-------------|
| 01 | [plugin-architecture.md](01-plugin-architecture.md) | Two-context runtime, bootstrap flow, lifecycle | Understanding how the plugin initializes and how the two contexts relate |
| 02 | [message-protocol.md](02-message-protocol.md) | Overlay↔host message bus, ready handshake, full message table (incl. `loop`, `time`, `thumbs`) | Adding new messages, debugging communication failures |
| 03 | [timeline-widget.md](03-timeline-widget.md) | Overlay UI, fraction state, drag state machine, click-to-seek | Modifying the timeline, adding handles, fixing drag bugs |
| 04 | [ffmpeg-export.md](04-ffmpeg-export.md) | Save flow, osascript dialog, ffmpeg args, thumbnail generation, error handling | Changing export behavior, adding format options, debugging save failures, thumbnail strip |
| 05 | [iina-api-reference.md](05-iina-api-reference.md) | Full IINA API cheat sheet, permissions, defensive mpv patterns | Looking up API signatures, adding new IINA features, fixing permission errors |
| 06 | [docs-and-ci.md](06-docs-and-ci.md) | VitePress docs site, GitHub Actions deploy workflow | Updating docs, fixing CI, changing the docs theme |
</documentation_files>

<quick_start>
## Quick Start

1. **Adding a new host-side feature?** → Start with [01-plugin-architecture.md](01-plugin-architecture.md) for bootstrap flow, then [05-iina-api-reference.md](05-iina-api-reference.md) for API signatures.
2. **Adding overlay↔host communication?** → See [02-message-protocol.md](02-message-protocol.md) for the full message table and ready-handshake pattern.
3. **Changing the timeline widget?** → See [03-timeline-widget.md](03-timeline-widget.md) for fraction state, drag state machine, and `data-clickable` rules.
4. **Debugging ffmpeg export?** → See [04-ffmpeg-export.md](04-ffmpeg-export.md) for the full save flow and common failure modes.
5. **Permission error or API not working?** → See [05-iina-api-reference.md](05-iina-api-reference.md) for required `Info.json` declarations.
6. **Docs site or CI broken?** → See [06-docs-and-ci.md](06-docs-and-ci.md).
</quick_start>
