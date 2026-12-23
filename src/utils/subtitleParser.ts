import type {
  ParsedSubtitles,
  SubtitleCue,
  SubtitleFormat,
  TextDirection,
} from '../types/studio';

const RTL_MARK = '\u200F';
const RTL_SCRIPT_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

/**
 * Returns true if the string contains Persian/Arabic characters.
 */
export function hasPersianScript(text: string): boolean {
  return RTL_SCRIPT_REGEX.test(text);
}

/**
 * Resolves effective text direction for rendering on Canvas and inputs.
 */
export function resolveTextDirection(
  text: string,
  preference: TextDirection = 'auto',
  fallbackRTL = false,
): boolean {
  if (preference === 'rtl') return true;
  if (preference === 'ltr') return false;
  if (!text.trim()) return fallbackRTL;
  return hasPersianScript(text);
}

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
 * Formats seconds as SRT timestamp: HH:MM:SS,mmm
 */
export function formatSrtTimestamp(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalMs = Math.round(safe * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const secs = totalSec % 60;
  const totalMins = Math.floor(totalSec / 60);
  const mins = totalMins % 60;
  const hours = Math.floor(totalMins / 60);
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

/**
 * Formats duration in milliseconds as human-readable mm:ss.
 */
export function formatDurationMs(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return '--:--';
  return formatTimeDisplay(Math.ceil(ms / 1000), false);
}

/**
 * Serializes an ordered list of SubtitleCue items back into standard SRT text.
 */
export function serializeCuesToSrt(cues: SubtitleCue[]): string {
  if (cues.length === 0) return '';
  const sorted = [...cues].sort((a, b) => a.startTime - b.startTime || a.endTime - b.endTime);
  return sorted
    .map(
      (cue, idx) =>
        `${idx + 1}\n${formatSrtTimestamp(cue.startTime)} --> ${formatSrtTimestamp(
          Math.max(cue.startTime + 0.1, cue.endTime),
        )}\n${cue.text.trim()}`,
    )
    .join('\n\n');
}

/**
 * Distributes plain multi-line lyrics evenly across [rangeStart, rangeEnd] so users without
 * SRT files can paste normal lyrics and get instant timed subtitles in one click.
 */
export function generateCuesFromPlainLines(
  plainText: string,
  rangeStart: number,
  rangeEnd: number,
): SubtitleCue[] {
  const lines = plainText
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) return [];

  const safeStart = Math.max(0, Number.isFinite(rangeStart) ? rangeStart : 0);
  const minEnd = safeStart + lines.length * 1.5;
  const safeEnd = Number.isFinite(rangeEnd) && rangeEnd > safeStart + 1 ? rangeEnd : minEnd;
  const totalSpan = Math.max(lines.length * 0.8, safeEnd - safeStart);
  const slotDuration = totalSpan / lines.length;
  const gap = Math.min(0.25, slotDuration * 0.08);

  return lines.map((text, idx) => {
    const startTime = Number((safeStart + idx * slotDuration).toFixed(2));
    const endTime = Number(Math.max(startTime + 0.4, safeStart + (idx + 1) * slotDuration - gap).toFixed(2));
    return {
      id: `auto-${Date.now()}-${idx}`,
      index: idx + 1,
      startTime,
      endTime,
      text,
    };
  });
}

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
      warnings.push(`یک خط زمان‌بندی نامعتبر رد شد: "${timingLine}"`);
      continue;
    }

    const startTime = parseSrtVttTimestamp(rawStart);
    const endTime = parseSrtVttTimestamp(rawEndPart);

    if (startTime === null || endTime === null) {
      warnings.push(`زمان‌بندی قابل خواندن نیست: "${timingLine}"`);
      continue;
    }

    if (endTime <= startTime) {
      warnings.push(`خط با پایان کمتر از شروع در ${formatTimeDisplay(startTime, true)} رد شد`);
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

    if (timestamps.length === 0) continue;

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
    if (!current.text) continue;

    const next = entries[i + 1];
    let endTime: number;

    if (next && next.time > current.time) {
      endTime = next.text ? Math.max(current.time + 0.05, next.time - 0.001) : next.time;
    } else if (fallbackDuration && fallbackDuration > current.time) {
      endTime = Math.min(fallbackDuration, current.time + DEFAULT_FINAL_CUE_DURATION);
    } else {
      endTime = current.time + DEFAULT_FINAL_CUE_DURATION;
    }

    if (endTime <= current.time) {
      warnings.push(`مدت خط LRC در ${formatTimeDisplay(current.time, true)} اصلاح شد`);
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
    warnings: ['فرمت زمان‌بندی شناخته نشد. فایل SRT / VTT / LRC وارد کنید یا از تب «ساده» متن را بسازید.'],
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
  return clamped * clamped * (3 - 2 * clamped);
}
