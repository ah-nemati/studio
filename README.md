# LyricForge Studio — Dual-Language Lyric Video Generator

A production-ready dark-mode studio web application for creating synced dual-language (English/French + Persian RTL) lyric videos directly in the browser using HTML5 Canvas, Web Audio API, and `MediaRecorder`.

**Live App:** https://ah-nemati.github.io/studio/

## Features

- **Media & Canvas Studio:** Local background image upload (`JPG`, `PNG`, `WebP`) with dim/overlay darkness (`0%–85%`), Gaussian blur (`0px–20px`), slow Ken Burns zoom animation, optional live Web Audio frequency bar visualizer, and dynamic aspect ratio switching (`16:9` 1920×1080, `9:16` 1080×1920, `1:1` 1080×1080).
- **Dual-Track Timed Subtitle Parser:** Supports `.srt`, `.vtt`, and `.lrc` via file upload or live multi-line editing for **Track 1 (Original Lyrics)** and **Track 2 (Persian Translation)**, with strict silent-gap hiding, 150ms fade transitions, and enforced Persian RTL direction (`ctx.direction = "rtl"` + Unicode RLM `\u200F`).
- **Direct Canvas Manipulation:** Click and drag either lyric box anywhere on the canvas with vertical center-snap alignment guides and one-click position reset.
- **Independent Typography & Box Styling:** Separate collapsible style controls for Original Lyrics and Persian Translation (`Vazirmatn`, `Inter`, `Montserrat`, `Playfair Display`), font sizes/weights, text color, shadow/outline, background box color/opacity, padding, and border radius.
- **Synced Multi-Quality & Trimmed Video Export:** Choose from `480p`, `720p HD`, `1080p Full HD`, or `2K (1440p)` at `30` or `60 FPS`, and trim/cut any segment directly on the timeline (with cut preview) or inside the export sheet. Captures `canvas.captureStream(fps)` combined with Web Audio API `MediaStreamAudioDestinationNode` via `MediaRecorder` (`MP4` when supported, `WebM VP9/Opus` fallback) with real-time progress, elapsed/remaining timers, cancel support, and automatic file download.

## Development

```bash
npm install
npm run dev
npm run build
```
