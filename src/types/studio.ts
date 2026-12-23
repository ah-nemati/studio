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
    platform: 'یوتیوب',
  },
  '9:16': {
    key: '9:16',
    width: 1080,
    height: 1920,
    label: '9:16',
    platform: 'ریلز / شورتس',
  },
  '1:1': {
    key: '1:1',
    width: 1080,
    height: 1080,
    label: '1:1',
    platform: 'پست اینستاگرام',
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
    badge: 'خیلی سبک',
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

export type MediaFitMode = 'cover' | 'contain';

export type VideoTailRepeatMode = 'hold' | 'loop' | 'pingpong';

export type VideoClipDirection = 'forward' | 'reverse';

export interface VideoSource {
  id: string;
  blob: Blob;
  url: string;
  duration: number;
  info: MediaFileInfo;
  /** Compact JPEG data-URL filmstrip thumbnails for the video timeline */
  thumbnails?: string[];
}

export interface VideoClipSegment {
  id: string;
  sourceId: string;
  label: string;
  /** Trim start within the source video file (seconds) */
  trimStart: number;
  /** Trim end within the source video file (seconds; > trimStart) */
  trimEnd: number;
  /** Playback speed multiplier (0.25 to 2.5) */
  playbackRate: number;
  /** Forward or reverse playback (enables manual boomerang & creative pacing) */
  direction: VideoClipDirection;
  /** Soft crossfade dissolve overlap with the previous clip (seconds) */
  crossfadeIn: number;
  /** Optional silence/hold gap before this clip on the song timeline (seconds) */
  gapBefore?: number;
}

export function getMotionLevel(config: BackgroundConfig, hasVideo = false): MotionLevel {
  if (hasVideo || config.kenBurns) return 'full';
  if (config.showVisualizer) return 'visualizer';
  return 'static';
}

export function getTargetVideoBitrate(
  quality: ExportQualityKey,
  fps: ExportFps,
  compression: ExportCompressionMode,
  motionLevel: MotionLevel,
): number {
  const base = EXPORT_QUALITIES[quality].baseStaticBitrate;
  const motionMult =
    motionLevel === 'static' ? 1.0 : motionLevel === 'visualizer' ? 1.28 : 1.58;
  const compressionMult =
    compression === 'compact' ? 0.72 : compression === 'balanced' ? 1.0 : 1.45;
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
  | 'Vazirmatn'
  | 'Lalezar'
  | 'Gulzar'
  | 'Parastoo'
  | 'Baloo Bhaijaan 2'
  | 'Changa'
  | 'Reem Kufi'
  | 'Noto Nastaliq Urdu'
  | 'Inter'
  | 'Montserrat'
  | 'Playfair Display'
  | 'Cormorant Garamond'
  | 'Cinzel'
  | 'Oswald'
  | 'Dancing Script';

export type FontCategory = 'persian' | 'latin';

export type FontWeightOption = 400 | 500 | 600 | 700 | 800;

export interface FontMeta {
  value: FontFamilyOption;
  label: string;
  persianName: string;
  hint: string;
  category: FontCategory;
  sample: string;
  weights: FontWeightOption[];
  supportsItalic?: boolean;
  /** Default line-height multiplier for canvas rendering (taller for calligraphy) */
  lineHeightMultiplier: number;
  /** Extra vertical padding needed for deep descenders/ascenders (e.g. Nastaliq) */
  extraVerticalPad?: number;
}

export const FONT_OPTIONS: FontMeta[] = [
  // Curated Persian Fonts (all verified for native گ چ پ ژ ی ک glyph coverage)
  {
    value: 'Vazirmatn',
    label: 'Vazirmatn',
    persianName: 'وزیرمتن',
    hint: 'مدرن و بسیار خوانا',
    category: 'persian',
    sample: 'زیر آسمانِ نیمه‌شب، گچ‌پژ',
    weights: [400, 500, 600, 700, 800],
    lineHeightMultiplier: 1.5,
  },
  {
    value: 'Lalezar',
    label: 'Lalezar',
    persianName: 'لاله‌زار',
    hint: 'درشت و سینمایی / تیتر',
    category: 'persian',
    sample: 'پژواکِ یک لحظه‌ی طلایی',
    weights: [400],
    lineHeightMultiplier: 1.42,
  },
  {
    value: 'Gulzar',
    label: 'Gulzar',
    persianName: 'گلزار',
    hint: 'نستعلیق شاعرانه و خاص',
    category: 'persian',
    sample: 'به چشمان تو می‌خوانم شبِ آرام',
    weights: [400],
    lineHeightMultiplier: 2.05,
    extraVerticalPad: 14,
  },
  {
    value: 'Parastoo',
    label: 'Parastoo',
    persianName: 'پرستو',
    hint: 'نسخ اصیل و لطیف',
    category: 'persian',
    sample: 'هر ملودی، رازی در پیچ‌وتاب شب',
    weights: [400, 500, 600, 700],
    lineHeightMultiplier: 1.6,
  },
  {
    value: 'Baloo Bhaijaan 2',
    label: 'Baloo Bhaijaan 2',
    persianName: 'بالو',
    hint: 'گرد، نرم و امروزی',
    category: 'persian',
    sample: 'چراغ‌های شهر در شب می‌درخشند',
    weights: [400, 600, 700, 800],
    lineHeightMultiplier: 1.55,
  },
  {
    value: 'Changa',
    label: 'Changa',
    persianName: 'چنگا',
    hint: 'هندسی و خوش‌فرم',
    category: 'persian',
    sample: 'ریتمِ آرام در گذر زمان',
    weights: [400, 600, 700],
    lineHeightMultiplier: 1.48,
  },
  {
    value: 'Reem Kufi',
    label: 'Reem Kufi',
    persianName: 'ریم کوفی',
    hint: 'کوفی هنری و گرافیکی',
    category: 'persian',
    sample: 'پژواکِ نور در سکوت شب',
    weights: [400, 600, 700],
    lineHeightMultiplier: 1.62,
  },
  {
    value: 'Noto Nastaliq Urdu',
    label: 'Noto Nastaliq Urdu',
    persianName: 'نستعلیق کلاسیک',
    hint: 'خوشنویسی کشیده و ادبی',
    category: 'persian',
    sample: 'این لحظه‌ی طلایی را نگه دار',
    weights: [400, 600, 700],
    lineHeightMultiplier: 2.15,
    extraVerticalPad: 18,
  },

  // Curated Latin / English Fonts
  {
    value: 'Inter',
    label: 'Inter',
    persianName: 'اینتر',
    hint: 'تمیز و مینیمال',
    category: 'latin',
    sample: 'Under midnight skies we chase',
    weights: [400, 500, 600, 700],
    lineHeightMultiplier: 1.32,
  },
  {
    value: 'Montserrat',
    label: 'Montserrat',
    persianName: 'مونتسرات',
    hint: 'هندسی و مدرن',
    category: 'latin',
    sample: 'ECHOES OF THE QUIET SEA',
    weights: [400, 600, 700],
    lineHeightMultiplier: 1.34,
  },
  {
    value: 'Playfair Display',
    label: 'Playfair Display',
    persianName: 'پلی‌فیر',
    hint: 'سرِیف مجله‌ای و شیک',
    category: 'latin',
    sample: 'Every melody carries a story',
    weights: [400, 600, 700],
    supportsItalic: true,
    lineHeightMultiplier: 1.35,
  },
  {
    value: 'Cormorant Garamond',
    label: 'Cormorant Garamond',
    persianName: 'کورمورانت',
    hint: 'شاعرانه و لوکس',
    category: 'latin',
    sample: 'Hold this golden moment close',
    weights: [400, 600, 700],
    supportsItalic: true,
    lineHeightMultiplier: 1.32,
  },
  {
    value: 'Cinzel',
    label: 'Cinzel',
    persianName: 'سینزل',
    hint: 'تیتر سینمایی و حماسی',
    category: 'latin',
    sample: 'MIDNIGHT SYMPHONY',
    weights: [400, 600, 700],
    lineHeightMultiplier: 1.34,
  },
  {
    value: 'Oswald',
    label: 'Oswald',
    persianName: 'اسوالد',
    hint: 'فشرده و پرانرژی ریلز',
    category: 'latin',
    sample: 'BEFORE THE DAWN ARRIVES',
    weights: [400, 600, 700],
    lineHeightMultiplier: 1.28,
  },
  {
    value: 'Dancing Script',
    label: 'Dancing Script',
    persianName: 'دنسینگ اسکریپت',
    hint: 'دست‌نویس رمانتیک',
    category: 'latin',
    sample: 'Forever in the fading light',
    weights: [500, 700],
    lineHeightMultiplier: 1.4,
  },
];

export function getFontMeta(family: FontFamilyOption): FontMeta {
  return FONT_OPTIONS.find((f) => f.value === family) ?? FONT_OPTIONS[0];
}

export function getSafeFontWeight(family: FontFamilyOption, requested: number): FontWeightOption {
  const meta = getFontMeta(family);
  if (meta.weights.includes(requested as FontWeightOption)) {
    return requested as FontWeightOption;
  }
  return meta.weights.reduce((closest, candidate) =>
    Math.abs(candidate - requested) < Math.abs(closest - requested) ? candidate : closest,
  );
}

export function getWeightLabelFa(weight: FontWeightOption): string {
  switch (weight) {
    case 400:
      return 'معمولی';
    case 500:
      return 'متوسط';
    case 600:
      return 'نیمه‌ضخیم';
    case 700:
      return 'ضخیم';
    case 800:
      return 'خیلی ضخیم';
  }
}

export type TextDirection = 'auto' | 'rtl' | 'ltr';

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
  id: string;
  label: string;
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
  fontWeight: FontWeightOption;
  italic?: boolean;
  /** Letter spacing in px (applied cleanly only on LTR Latin text to preserve Persian joining) */
  letterSpacing?: number;
  /** Additional line-height adjustment (0.85 to 1.6 multiplier on font's base line-height) */
  lineHeightScale?: number;
  textColor: string;
  textShadow: boolean;
  /** Soft colored glow behind text (0 to 100) */
  textGlow?: number;
  boxColor: string;
  /** 0 to 100 */
  boxOpacity: number;
  paddingX: number;
  paddingY: number;
  borderRadius: number;
}

export interface TextOverlay {
  id: string;
  text: string;
  alwaysVisible: boolean;
  startTime: number;
  endTime: number;
  position: BoxPosition;
  style: TrackStyle;
  fadeDuration: number;
  direction: TextDirection;
  visible: boolean;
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
  original: { x: 0.5, y: 0.7 },
  translation: { x: 0.5, y: 0.85 },
};

export const DEFAULT_ORIGINAL_STYLE: TrackStyle = {
  fontFamily: 'Playfair Display',
  fontSize: 52,
  fontWeight: 600,
  italic: false,
  letterSpacing: 0,
  lineHeightScale: 1,
  textColor: '#ffffff',
  textShadow: true,
  textGlow: 0,
  boxColor: '#09090b',
  boxOpacity: 56,
  paddingX: 36,
  paddingY: 16,
  borderRadius: 16,
};

export const DEFAULT_TRANSLATION_STYLE: TrackStyle = {
  fontFamily: 'Vazirmatn',
  fontSize: 48,
  fontWeight: 600,
  italic: false,
  letterSpacing: 0,
  lineHeightScale: 1,
  textColor: '#fde68a',
  textShadow: true,
  textGlow: 0,
  boxColor: '#09090b',
  boxOpacity: 62,
  paddingX: 38,
  paddingY: 16,
  borderRadius: 16,
};

export const DEFAULT_TEXT_OVERLAY_STYLE: TrackStyle = {
  fontFamily: 'Lalezar',
  fontSize: 64,
  fontWeight: 400,
  italic: false,
  letterSpacing: 0,
  lineHeightScale: 1,
  textColor: '#ffffff',
  textShadow: true,
  textGlow: 20,
  boxColor: '#09090b',
  boxOpacity: 0,
  paddingX: 28,
  paddingY: 14,
  borderRadius: 16,
};

export const DEFAULT_BACKGROUND_CONFIG: BackgroundConfig = {
  dim: 32,
  blur: 0,
  kenBurns: false,
  showVisualizer: true,
  fit: 'cover',
};

export const DEFAULT_EXPORT_SETTINGS: ExportSettings = {
  quality: '1080p',
  fps: 30,
  compression: 'balanced',
  useTrim: false,
};
