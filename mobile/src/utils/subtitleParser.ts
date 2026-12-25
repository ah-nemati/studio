import type {
  ParsedSubtitles,
  SubtitleCue,
  SubtitleFormat,
  TextDirection,
} from '../types/studio';

const RTL_SCRIPT_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

export function hasPersianScript(text: string): boolean {
  return RTL_SCRIPT_REGEX.test(text);
}

export function resolveTextDirection(
  text: string,
  preference: TextDirection = 'auto',
  fallbackRTL = true,
): boolean {
  if (preference === 'rtl') return true;
  if (preference === 'ltr') return false;
  if (!text.trim()) return fallbackRTL;
  return hasPersianScript(text);
}

export function normalizeDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/٫/g, '.')
    .replace(/،/g, ':')
    .trim();
}

export function parseFlexibleTimeInput(raw: string): number | null {
  const cleaned = normalizeDigits(raw);
  if (!cleaned) return null;
  if (cleaned.includes(':')) {
    const parts = cleaned.split(':').map((p) => Number(p.trim()));
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return null;
  }
  const sec = Number(cleaned);
  return Number.isFinite(sec) && sec >= 0 ? sec : null;
}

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

function parseSrtVttTimestamp(raw: string): number | null {
  const cleaned = raw.trim().split(/\s+/)[0];
  const match = cleaned.match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?$/);
  if (!match) return null;
  const hours = match[1] ? Number(match[1]) : 0;
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const milliseconds = Number((match[4] ?? '0').padEnd(3, '0'));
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

function parseLrcTimestamp(raw: string): number | null {
  const match = raw.trim().match(/^(?:(\d{1,2}):)?(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?$/);
  if (!match) return null;
  const hours = match[1] ? Number(match[1]) : 0;
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const fracRaw = match[4] ?? '0';
  const milliseconds =
    fracRaw.length === 1
      ? Number(fracRaw) * 100
      : fracRaw.length === 2
        ? Number(fracRaw) * 10
        : Number(fracRaw);
  return hours * 3600 + minutes * 60 + seconds + milliseconds / 1000;
}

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
  if (/^WEBVTT(?:\s|$)/m.test(normalized)) return 'vtt';
  if (/-->/m.test(normalized)) return ext === 'vtt' ? 'vtt' : 'srt';
  if (/\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/.test(normalized)) return 'lrc';
  if (ext === 'srt' || ext === 'vtt' || ext === 'lrc') return ext;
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

    const first = lines[0].trim();
    if (
      first.startsWith('WEBVTT') ||
      first.startsWith('NOTE') ||
      first.startsWith('STYLE') ||
      first.startsWith('REGION')
    ) {
      continue;
    }

    const timingLineIdx = lines.findIndex((line) => line.includes('-->'));
    if (timingLineIdx === -1) continue;

    const timingLine = lines[timingLineIdx];
    const [rawStart, rawEndPart] = timingLine.split('-->');
    const startTime = rawStart ? parseSrtVttTimestamp(rawStart) : null;
    const endTime = rawEndPart ? parseSrtVttTimestamp(rawEndPart) : null;
    if (startTime === null || endTime === null) {
      warnings.push(`خط زمان‌بندی قابل خواندن نیست: ${timingLine}`);
      continue;
    }
    if (endTime <= startTime) continue;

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
  cues.forEach((c, i) => {
    c.index = i + 1;
  });
  return { cues, format, warnings };
}

function parseLrc(normalized: string, fallbackDuration?: number): ParsedSubtitles {
  const warnings: string[] = [];
  let offsetSeconds = 0;
  const entries: { time: number; text: string }[] = [];
  const timestampRegex = /\[((?:\d{1,2}:)?\d{1,3}:\d{2}(?:[.:]\d{1,3})?)\]/g;

  for (const rawLine of normalized.split('\n')) {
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
      if (parsed !== null) timestamps.push(parsed);
    }
    if (timestamps.length === 0) continue;
    const text = line
      .replace(timestampRegex, '')
      .replace(/<\d{1,2}:\d{2}(?:[.:]\d{1,3})?>/g, '')
      .trim();
    for (const ts of timestamps) {
      entries.push({ time: Math.max(0, ts + offsetSeconds), text });
    }
  }

  entries.sort((a, b) => a.time - b.time);
  const cues: SubtitleCue[] = [];

  for (let i = 0; i < entries.length; i++) {
    const current = entries[i];
    if (!current.text) continue;
    const next = entries[i + 1];
    let endTime: number;
    if (next && next.time > current.time) {
      endTime = next.text ? Math.max(current.time + 0.05, next.time - 0.001) : next.time;
    } else if (fallbackDuration && fallbackDuration > current.time) {
      endTime = Math.min(fallbackDuration, current.time + 5);
    } else {
      endTime = current.time + 5;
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

export function parseSubtitles(
  rawText: string,
  fileNameHint?: string,
  fallbackDuration?: number,
): ParsedSubtitles {
  const cleaned = rawText.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!cleaned) return { cues: [], format: 'unknown', warnings: [] };
  const format = detectFormat(cleaned, fileNameHint);
  if (format === 'srt' || format === 'vtt') return parseSrtOrVtt(cleaned, format);
  if (format === 'lrc') return parseLrc(cleaned, fallbackDuration);
  return {
    cues: [],
    format: 'unknown',
    warnings: ['فرمت زمان‌بندی شناخته نشد. SRT / VTT / LRC وارد کنید.'],
  };
}

export function getActiveCue(cues: SubtitleCue[], currentTime: number): SubtitleCue | null {
  if (!cues.length || !Number.isFinite(currentTime)) return null;
  for (let i = cues.length - 1; i >= 0; i--) {
    const cue = cues[i];
    if (currentTime >= cue.startTime && currentTime <= cue.endTime) {
      return cue;
    }
  }
  return null;
}

export function getCueFadeOpacity(
  cue: { startTime: number; endTime: number },
  currentTime: number,
  fadeDurationSec = 0.15,
): number {
  if (currentTime < cue.startTime || currentTime > cue.endTime) return 0;
  const cueDuration = cue.endTime - cue.startTime;
  const effectiveFade = Math.min(fadeDurationSec, cueDuration * 0.45);
  if (effectiveFade <= 0.001) return 1;
  const fromStart = currentTime - cue.startTime;
  const toEnd = cue.endTime - currentTime;
  let linear = 1;
  if (fromStart < effectiveFade) linear = fromStart / effectiveFade;
  else if (toEnd < effectiveFade) linear = toEnd / effectiveFade;
  const clamped = Math.max(0, Math.min(1, linear));
  return clamped * clamped * (3 - 2 * clamped);
}
