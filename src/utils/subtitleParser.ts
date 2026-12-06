import type { ParsedSubtitles, SubtitleCue, SubtitleFormat } from '../types/studio';

const RTL_MARK = '\u200F';

/**
 * Prepends Unicode Right-to-Left Mark (RLM) to every line of Persian/RTL text
 * so punctuation (؟, !, ،, ., …) stays anchored to the visual left end on HTML5 Canvas.
 */
export function enforcePersianRTL(text: string): string {
  return text
    .split('\n')
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return '';
      return trimmed.startsWith(RTL_MARK) ? trimmed : `${RTL_MARK}${trimmed}`;
    })
    .join('\n');
}

/**
 * Formats seconds as MM:SS or MM:SS.d for transport & subtitle timeline displays.
 */
export function formatTimeDisplay(seconds: number, includeTenths = false): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return includeTenths ? '00:00.0' : '00:00';
  }
  const totalTenths = Math.floor(seconds * 10);
  const tenths = totalTenths % 10;
  const totalSeconds = Math.floor(seconds);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  const base = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return includeTenths ? `${base}.${tenths}` : base;
}

/**
 * Formats duration in milliseconds as human-readable mm:ss.
 */
export function formatDurationMs(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return '--:--';
  return formatTimeDisplay(Math.ceil(ms / 1000), false);
}

/**
 * Parses SRT / WebVTT timestamp strings:
 *   HH:MM:SS,mmm | HH:MM:SS.mmm | MM:SS.mmm | MM:SS,mmm
 */
function parseSrtVttTimestamp(raw: string): number | null {
  const cleaned = raw.trim().split(/\s+/)[0];
  const match = cleaned.match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?$/);
  if (!match) return null;

  const hours = match[1] ? Number(match[1]) : 0;
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const fracRaw = match[4] ?? '0';
  const milliseconds = Number(fracRaw.padEnd(3, '0'));

  if (
    !Number.isFinite(hours) ||
    !Number.isFinite(minutes) ||
    !Number.isFinite(seconds) ||
    !Number.isFinite(milliseconds)
  ) {
    return null;
  }

  return hours * 3600 + minutes * 60 + seconds + milliseconds / 1000;
}

/**
 * Parses LRC timestamp inner text:
 *   mm:ss.xx | mm:ss.xxx | mm:ss | hh:mm:ss.xx
 */
function parseLrcTimestamp(raw: string): number | null {
  const match = raw.trim().match(/^(?:(\d{1,2}):)?(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?$/);
  if (!match) return null;

  const hours = match[1] ? Number(match[1]) : 0;
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const fracRaw = match[4] ?? '0';
  // 2 digits in LRC are centiseconds (.50 => 500ms); 3 digits are milliseconds (.050 => 50ms)
  const milliseconds =
    fracRaw.length === 1
      ? Number(fracRaw) * 100
      : fracRaw.length === 2
        ? Number(fracRaw) * 10
        : Number(fracRaw);

  return hours * 3600 + minutes * 60 + seconds + milliseconds / 1000;
}

/**
 * Strips inline WebVTT/SRT styling tags like <i>, <b>, <c.color>, <00:01.200>.
 */
function sanitizeCueText(text: string): string {
  return text
    .replace(/<\/?[^>]+>/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join('\n')
    .trim();
}

function detectFormat(normalized: string, fileNameHint?: string): SubtitleFormat {
  const ext = fileNameHint?.split('.').pop()?.toLowerCase();

  if (/^WEBVTT(?:\s|$)/m.test(normalized)) {
    return 'vtt';
  }
  if (/-->/m.test(normalized)) {
    return ext === 'vtt' ? 'vtt' : 'srt';
  }
  if (/\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/.test(normalized)) {
    return 'lrc';
  }

  if (ext === 'srt' || ext === 'vtt' || ext === 'lrc') {
    return ext;
  }
  return 'unknown';
}

function parseSrtOrVtt(normalized: string, format: 'srt' | 'vtt'): ParsedSubtitles {
  const warnings: string[] = [];
  const cues: SubtitleCue[] = [];

  const blocks = normalized.split(/\n{2,}/);

  for (const rawBlock of blocks) {
    const lines = rawBlock
      .split('\n')
      .map((line) => line.trimEnd())
      .filter((line) => line.trim().length > 0);

    if (lines.length === 0) continue;

    const firstTrimmed = lines[0].trim();
    if (
      firstTrimmed.startsWith('WEBVTT') ||
      firstTrimmed.startsWith('NOTE') ||
      firstTrimmed.startsWith('STYLE') ||
      firstTrimmed.startsWith('REGION')
    ) {
      continue;
    }

    const timingLineIdx = lines.findIndex((line) => line.includes('-->'));
    if (timingLineIdx === -1) continue;

    const timingLine = lines[timingLineIdx];
    const [rawStart, rawEndPart] = timingLine.split('-->');
    if (!rawStart || !rawEndPart) {
      warnings.push(`Skipped malformed timestamp line: "${timingLine}"`);
      continue;
    }

    const startTime = parseSrtVttTimestamp(rawStart);
    const endTime = parseSrtVttTimestamp(rawEndPart);

    if (startTime === null || endTime === null) {
      warnings.push(`Could not parse timestamp: "${timingLine}"`);
      continue;
    }

    if (endTime <= startTime) {
      warnings.push(`Skipped cue where end <= start at ${formatTimeDisplay(startTime, true)}`);
      continue;
    }

    const text = sanitizeCueText(lines.slice(timingLineIdx + 1).join('\n'));
    if (!text) continue;

    cues.push({
      id: `${format}-${cues.length}-${startTime.toFixed(3)}`,
      index: cues.length + 1,
      startTime,
      endTime,
      text,
    });
  }

  cues.sort((a, b) => a.startTime - b.startTime || a.endTime - b.endTime);
  cues.forEach((cue, i) => {
    cue.index = i + 1;
  });

  return { cues, format, warnings };
}

interface LrcEntry {
  time: number;
  text: string;
}

function parseLrc(normalized: string, fallbackDuration?: number): ParsedSubtitles {
  const warnings: string[] = [];
  let offsetSeconds = 0;
  const entries: LrcEntry[] = [];

  const lines = normalized.split('\n');
  const timestampRegex = /\[((?:\d{1,2}:)?\d{1,3}:\d{2}(?:[.:]\d{1,3})?)\]/g;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const offsetMatch = line.match(/^\[offset:\s*([+-]?\d+)\s*\]$/i);
    if (offsetMatch) {
      offsetSeconds = Number(offsetMatch[1]) / 1000;
      continue;
    }

    const timestamps: number[] = [];
    let match: RegExpExecArray | null;
    timestampRegex.lastIndex = 0;
    while ((match = timestampRegex.exec(line)) !== null) {
      const parsed = parseLrcTimestamp(match[1]);
      if (parsed !== null) {
        timestamps.push(parsed);
      }
    }

    if (timestamps.length === 0) {
      continue;
    }

    // Remove all [mm:ss.xx] tags and enhanced LRC inline <mm:ss.xx> tags
    const text = line
      .replace(timestampRegex, '')
      .replace(/<\d{1,2}:\d{2}(?:[.:]\d{1,3})?>/g, '')
      .trim();

    for (const ts of timestamps) {
      entries.push({
        time: Math.max(0, ts + offsetSeconds),
        text,
      });
    }
  }

  entries.sort((a, b) => a.time - b.time);

  const cues: SubtitleCue[] = [];
  const DEFAULT_FINAL_CUE_DURATION = 5;

  for (let i = 0; i < entries.length; i++) {
    const current = entries[i];
    // Empty timestamped entries in LRC explicitly close the previous cue (creating a silent gap)
    if (!current.text) continue;

    const next = entries[i + 1];
    let endTime: number;

    if (next && next.time > current.time) {
      // Leave a 1ms guard if consecutive non-empty cues abut, or exact end for explicit gap marker
      endTime = next.text ? Math.max(current.time + 0.05, next.time - 0.001) : next.time;
    } else if (fallbackDuration && fallbackDuration > current.time) {
      endTime = Math.min(fallbackDuration, current.time + DEFAULT_FINAL_CUE_DURATION);
    } else {
      endTime = current.time + DEFAULT_FINAL_CUE_DURATION;
    }

    if (endTime <= current.time) {
      warnings.push(`Adjusted zero-length LRC cue at ${formatTimeDisplay(current.time, true)}`);
      endTime = current.time + 1;
    }

    cues.push({
      id: `lrc-${cues.length}-${current.time.toFixed(3)}`,
      index: cues.length + 1,
      startTime: current.time,
      endTime,
      text: current.text,
    });
  }

  return { cues, format: 'lrc', warnings };
}

/**
 * Parses timed subtitles from raw text in .srt, .vtt, or .lrc format.
 */
export function parseSubtitles(
  rawText: string,
  fileNameHint?: string,
  fallbackDuration?: number,
): ParsedSubtitles {
  const cleaned = rawText.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!cleaned) {
    return { cues: [], format: 'unknown', warnings: [] };
  }

  const format = detectFormat(cleaned, fileNameHint);

  if (format === 'srt' || format === 'vtt') {
    return parseSrtOrVtt(cleaned, format);
  }
  if (format === 'lrc') {
    return parseLrc(cleaned, fallbackDuration);
  }

  return {
    cues: [],
    format: 'unknown',
    warnings: ['Unrecognized subtitle format. Paste valid SRT, WebVTT, or LRC timestamps.'],
  };
}

/**
 * Strict timestamp lookup: returns a cue ONLY when currentTime >= cue.startTime && currentTime <= cue.endTime.
 * Returns null during silent gaps so no empty box is ever drawn.
 */
export function getActiveCue(cues: SubtitleCue[], currentTime: number): SubtitleCue | null {
  if (!cues.length || !Number.isFinite(currentTime)) return null;

  // Iterate backward so if two cues touch or overlap, the latest started cue wins cleanly
  for (let i = cues.length - 1; i >= 0; i--) {
    const cue = cues[i];
    if (currentTime >= cue.startTime && currentTime <= cue.endTime) {
      return cue;
    }
  }
  return null;
}

/**
 * Computes smooth 150ms fade-in and fade-out opacity (0..1) for an active cue.
 */
export function getCueFadeOpacity(
  cue: SubtitleCue,
  currentTime: number,
  fadeDurationSec = 0.15,
): number {
  if (currentTime < cue.startTime || currentTime > cue.endTime) {
    return 0;
  }

  const cueDuration = cue.endTime - cue.startTime;
  const effectiveFade = Math.min(fadeDurationSec, cueDuration * 0.45);
  if (effectiveFade <= 0.001) return 1;

  const timeFromStart = currentTime - cue.startTime;
  const timeToEnd = cue.endTime - currentTime;

  let linear = 1;
  if (timeFromStart < effectiveFade) {
    linear = timeFromStart / effectiveFade;
  } else if (timeToEnd < effectiveFade) {
    linear = timeToEnd / effectiveFade;
  }

  const clamped = Math.max(0, Math.min(1, linear));
  // Smoothstep easing for silky opacity transition
  return clamped * clamped * (3 - 2 * clamped);
}
