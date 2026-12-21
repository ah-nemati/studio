export type AspectRatioKey = '16:9' | '9:16' | '1:1';

export interface AspectRatioConfig {
  key: AspectRatioKey;
  width: number;
  height: number;
  label: string;
  platform: string;
}

export const ASPECT_RATIOS: Record<AspectRatioKey, AspectRatioConfig> = {
  '16:9': {
    key: '16:9',
    width: 1920,
    height: 1080,
    label: '16:9',
    platform: 'YouTube',
  },
  '9:16': {
    key: '9:16',
    width: 1080,
    height: 1920,
    label: '9:16',
    platform: 'Reels / Shorts',
  },
  '1:1': {
    key: '1:1',
    width: 1080,
    height: 1080,
    label: '1:1',
    platform: 'Instagram Post',
  },
};

export type ExportQualityKey = '480p' | '720p' | '1080p' | '1440p';

export type ExportFps = 24 | 30 | 60;

export type ExportCompressionMode = 'compact' | 'balanced' | 'high';

export type MotionLevel = 'static' | 'visualizer' | 'full';

export interface ExportQualityConfig {
  key: ExportQualityKey;
  label: string;
  badge: string;
  /** Scale factor relative to 1080p reference dimensions */
  scale: number;
  /** Base 30fps bitrate (bps) for static lyric videos in 'balanced' mode */
  baseStaticBitrate: number;
  audioBitsPerSecond: number;
}

export const EXPORT_QUALITIES: Record<ExportQualityKey, ExportQualityConfig> = {
  '480p': {
    key: '480p',
    label: '480p',
    badge: 'Ultra Light',
    scale: 480 / 1080,
    baseStaticBitrate: 700_000,
    audioBitsPerSecond: 128_000,
  },
  '720p': {
    key: '720p',
    label: '720p',
    badge: 'HD',
    scale: 720 / 1080,
    baseStaticBitrate: 1_350_000,
    audioBitsPerSecond: 128_000,
  },
  '1080p': {
    key: '1080p',
    label: '1080p',
    badge: 'Full HD',
    scale: 1,
    baseStaticBitrate: 2_100_000,
    audioBitsPerSecond: 128_000,
  },
  '1440p': {
    key: '1440p',
    label: '2K',
    badge: '1440p Ultra',
    scale: 1440 / 1080,
    baseStaticBitrate: 4_000_000,
    audioBitsPerSecond: 160_000,
  },
};

export type BackgroundMediaType = 'image' | 'video';

export type VideoLoopMode = 'loop' | 'pingpong' | 'hold';

export type MediaFitMode = 'cover' | 'contain';

export interface VideoBackgroundConfig {
  /** Trim start within the uploaded video clip (seconds) */
  trimStart: number;
  /** Trim end within the uploaded video clip (seconds; 0 means full duration) */
  trimEnd: number;
  /** Playback speed multiplier (0.25 to 2.0) */
  playbackRate: number;
  /** How a shorter video clip fills a longer song */
  loopMode: VideoLoopMode;
  /** Crossfade dissolve duration at loop seam in seconds (used in 'loop' mode) */
  crossfade: number;
  /** Song timeline offset (seconds) before the video starts playing (holds first frame before offset) */
  startOffset: number;
}

export function getMotionLevel(config: BackgroundConfig, hasVideo = false): MotionLevel {
  if (hasVideo || config.kenBurns) return 'full';
  if (config.showVisualizer) return 'visualizer';
  return 'static';
}

/**
 * Computes Instagram & YouTube optimized video bitrate tailored to lyric video motion level,
 * compression mode, resolution, and frame rate.
 */
export function getTargetVideoBitrate(
  quality: ExportQualityKey,
  fps: ExportFps,
  compression: ExportCompressionMode,
  motionLevel: MotionLevel,
): number {
  const base = EXPORT_QUALITIES[quality].baseStaticBitrate;

  // Content-aware multiplier: static photo needs far fewer bits than moving Ken Burns zoom
  const motionMult =
    motionLevel === 'static' ? 1.0 : motionLevel === 'visualizer' ? 1.28 : 1.58;

  // Compression tier multiplier
  const compressionMult =
    compression === 'compact' ? 0.72 : compression === 'balanced' ? 1.0 : 1.45;

  // Frame rate multiplier
  const fpsMult = fps === 24 ? 0.85 : fps === 30 ? 1.0 : 1.25;

  return Math.round(base * motionMult * compressionMult * fpsMult);
}

export function getTargetAudioBitrate(
  quality: ExportQualityKey,
  compression: ExportCompressionMode,
): number {
  if (compression === 'compact') return 128_000;
  if (compression === 'high') {
    return quality === '1440p' ? 192_000 : 160_000;
  }
  return EXPORT_QUALITIES[quality].audioBitsPerSecond;
}

/**
 * Computes codec-safe (even-integer) export pixel dimensions for a given aspect ratio and quality.
 */
export function getExportDimensions(
  aspectRatio: AspectRatioKey,
  quality: ExportQualityKey,
): { width: number; height: number } {
  const base = ASPECT_RATIOS[aspectRatio];
  const { scale } = EXPORT_QUALITIES[quality];
  const toEven = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  return {
    width: toEven(base.width * scale),
    height: toEven(base.height * scale),
  };
}

export interface TrimRange {
  start: number;
  end: number;
}

export interface ExportSettings {
  quality: ExportQualityKey;
  fps: ExportFps;
  compression: ExportCompressionMode;
  useTrim: boolean;
}

export type FontFamilyOption =
  | 'Inter'
  | 'Montserrat'
  | 'Playfair Display'
  | 'Vazirmatn';

export const FONT_OPTIONS: { value: FontFamilyOption; label: string; hint: string }[] = [
  { value: 'Inter', label: 'Inter', hint: 'Clean Sans' },
  { value: 'Montserrat', label: 'Montserrat', hint: 'Geometric Sans' },
  { value: 'Playfair Display', label: 'Playfair Display', hint: 'Editorial Serif' },
  { value: 'Vazirmatn', label: 'Vazirmatn', hint: 'Persian / Arabic' },
];

export type TrackKey = 'original' | 'translation';

export type SubtitleFormat = 'srt' | 'vtt' | 'lrc' | 'unknown';

export interface SubtitleCue {
  id: string;
  index: number;
  startTime: number;
  endTime: number;
  text: string;
}

export interface ParsedSubtitles {
  cues: SubtitleCue[];
  format: SubtitleFormat;
  warnings: string[];
}

export interface BoxPosition {
  /** Normalized horizontal center coordinate (0 to 1) */
  x: number;
  /** Normalized vertical center coordinate (0 to 1) */
  y: number;
}

export interface TrackPositions {
  original: BoxPosition;
  translation: BoxPosition;
}

export interface BoxBounds {
  track: TrackKey;
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

export interface TrackStyle {
  fontFamily: FontFamilyOption;
  fontSize: number;
  fontWeight: 400 | 600 | 700;
  textColor: string;
  textShadow: boolean;
  boxColor: string;
  /** 0 to 100 */
  boxOpacity: number;
  paddingX: number;
  paddingY: number;
  borderRadius: number;
}

export interface BackgroundConfig {
  /** Overlay darkness percentage: 0 to 85 */
  dim: number;
  /** Gaussian blur in px: 0 to 20 */
  blur: number;
  /** Subtle slow Ken Burns zoom animation */
  kenBurns: boolean;
  /** Optional audio frequency bar visualizer */
  showVisualizer: boolean;
  /** Framing mode: cover fills frame, contain keeps full media over a blurred backdrop */
  fit: MediaFitMode;
}

export interface MediaFileInfo {
  name: string;
  size: number;
  isDemo?: boolean;
  width?: number;
  height?: number;
  duration?: number;
}

export type ExportStatus =
  | 'idle'
  | 'configure'
  | 'preparing'
  | 'rendering'
  | 'finalizing'
  | 'completed'
  | 'cancelled'
  | 'error';

export interface ExportProgress {
  status: ExportStatus;
  percent: number;
  currentTime: number;
  totalDuration: number;
  clipStart: number;
  clipEnd: number;
  width: number;
  height: number;
  fps: ExportFps;
  quality: ExportQualityKey;
  elapsedMs: number;
  remainingMs: number | null;
  mimeType: string;
  encoderLabel?: string;
  fileExtension: 'mp4' | 'webm';
  downloadUrl: string | null;
  fileName: string;
  fileSizeBytes: number | null;
  errorMessage: string | null;
}

export const DEFAULT_POSITIONS: TrackPositions = {
  original: { x: 0.5, y: 0.72 },
  translation: { x: 0.5, y: 0.86 },
};

export const DEFAULT_ORIGINAL_STYLE: TrackStyle = {
  fontFamily: 'Inter',
  fontSize: 52,
  fontWeight: 600,
  textColor: '#ffffff',
  textShadow: true,
  boxColor: '#09090b',
  boxOpacity: 62,
  paddingX: 36,
  paddingY: 18,
  borderRadius: 16,
};

export const DEFAULT_TRANSLATION_STYLE: TrackStyle = {
  fontFamily: 'Vazirmatn',
  fontSize: 48,
  fontWeight: 600,
  textColor: '#fde68a',
  textShadow: true,
  boxColor: '#09090b',
  boxOpacity: 68,
  paddingX: 38,
  paddingY: 18,
  borderRadius: 16,
};

export const DEFAULT_BACKGROUND_CONFIG: BackgroundConfig = {
  dim: 35,
  blur: 0,
  kenBurns: false,
  showVisualizer: true,
  fit: 'cover',
};

export const DEFAULT_VIDEO_BACKGROUND_CONFIG: VideoBackgroundConfig = {
  trimStart: 0,
  trimEnd: 0,
  playbackRate: 1,
  loopMode: 'loop',
  crossfade: 0,
  startOffset: 0,
};

export const DEFAULT_EXPORT_SETTINGS: ExportSettings = {
  quality: '1080p',
  fps: 30,
  compression: 'balanced',
  useTrim: false,
};
