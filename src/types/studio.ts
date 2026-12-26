import type { AnimatedFrameTrack } from '../utils/animatedMedia';

export type AspectRatioKey = '16:9' | '9:16' | '1:1';

export interface AspectRatioConfig {
  key: AspectRatioKey;
  width: number;
  height: number;
  label: string;
  platform: string;
}

export const FULLSCREEN_OUTPUT = {
  width: 1920,
  height: 1080,
  fps: 30 as ExportFps,
  quality: '1080p' as ExportQualityKey,
  compression: 'balanced' as ExportCompressionMode,
};

/**
 * Computes codec-safe (even-integer, <= 1080p pixel budget) output dimensions that match
 * the uploaded photo/video/GIF's exact aspect ratio — guaranteeing ZERO cropping,
 * ZERO blurred filler, and ZERO black bars.
 */
export function computeMatchedOutputDimensions(
  mediaWidth?: number,
  mediaHeight?: number,
): { width: number; height: number } {
  const w = Number.isFinite(mediaWidth) && (mediaWidth ?? 0) > 0 ? (mediaWidth as number) : 0;
  const h = Number.isFinite(mediaHeight) && (mediaHeight ?? 0) > 0 ? (mediaHeight as number) : 0;
  if (w <= 0 || h <= 0) {
    return { width: FULLSCREEN_OUTPUT.width, height: FULLSCREEN_OUTPUT.height };
  }

  const MAX_LONG_SIDE = 1920;
  const MAX_PIXELS = 1920 * 1080; // 2,073,600 px — H.264 High Level 4.2 universal safe ceiling
  const longSide = Math.max(w, h);
  const scale = Math.min(MAX_LONG_SIDE / longSide, Math.sqrt(MAX_PIXELS / (w * h)));
  const floorEven = (n: number) => Math.max(2, Math.floor(n / 2) * 2);

  return {
    width: floorEven(w * scale),
    height: floorEven(h * scale),
  };
}

export const ASPECT_RATIOS: Record<AspectRatioKey, AspectRatioConfig> = {
  '16:9': {
    key: '16:9',
    width: 1920,
    height: 1080,
    label: '16:9',
    platform: 'تمام‌صفحه',
  },
  '9:16': {
    key: '9:16',
    width: 1080,
    height: 1920,
    label: '9:16',
    platform: 'تمام‌صفحه',
  },
  '1:1': {
    key: '1:1',
    width: 1080,
    height: 1080,
    label: '1:1',
    platform: 'تمام‌صفحه',
  },
};

export type ExportQualityKey = '480p' | '720p' | '1080p' | '1440p';

export type ExportFps = 24 | 30 | 60;

export type ExportCompressionMode = 'compact' | 'balanced' | 'high';

export type MotionLevel = 'static' | 'full';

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

export type LogoRemovalMode = 'delogo' | 'blur';

export interface LogoRegion {
  id: string;
  /** Normalized top-left X coordinate (0 to 1) */
  x: number;
  /** Normalized top-left Y coordinate (0 to 1) */
  y: number;
  /** Normalized width (0.03 to 0.7) */
  width: number;
  /** Normalized height (0.03 to 0.7) */
  height: number;
  mode: LogoRemovalMode;
  /** Strength from 10 to 100 (blur radius / delogo edge feather) */
  strength: number;
}

export const MAX_LOGO_REGIONS = 6;

export type MediaFitMode = 'cover' | 'contain';

export type VideoTailRepeatMode = 'hold' | 'loop' | 'pingpong';

export type VideoClipDirection = 'forward' | 'reverse';

export interface VideoSource {
  id: string;
  blob: Blob;
  url: string;
  duration: number;
  info: MediaFileInfo;
  /** 'gif' covers animated GIF, animated WebP, and APNG decoded frame-by-frame */
  mediaKind?: 'video' | 'gif';
  /** Decoded frames when mediaKind === 'gif' */
  animatedTrack?: AnimatedFrameTrack;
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

export function getMotionLevel(_config: BackgroundConfig, hasVideo = false): MotionLevel {
  return hasVideo ? 'full' : 'static';
}

export function getTargetVideoBitrate(
  quality: ExportQualityKey,
  fps: ExportFps,
  compression: ExportCompressionMode,
  motionLevel: MotionLevel,
): number {
  const base = EXPORT_QUALITIES[quality].baseStaticBitrate;
  const motionMult = motionLevel === 'static' ? 1.0 : 1.58;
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
  // Nastaliq & Persian Calligraphy
  | 'IranNastaliq'
  | 'Gulzar'
  | 'Noto Nastaliq Urdu'
  | 'Aref Ruqaa'
  | 'Rakkas'
  | 'Mirza'
  // Persian Modern, Reels & Literary
  | 'Vazirmatn'
  | 'Sahel'
  | 'Shabnam'
  | 'Samim'
  | 'Lalezar'
  | 'Parastoo'
  | 'Tanha'
  | 'Gandom'
  | 'Baloo Bhaijaan 2'
  | 'Changa'
  | 'Kufam'
  | 'Reem Kufi'
  | 'Katibeh'
  | 'Scheherazade New'
  | 'Mada'
  // Latin / Instagram Reels Fonts
  | 'Inter'
  | 'Poppins'
  | 'Montserrat'
  | 'Bebas Neue'
  | 'Oswald'
  | 'Playfair Display'
  | 'Cormorant Garamond'
  | 'DM Serif Display'
  | 'Cinzel'
  | 'Abril Fatface'
  | 'Dancing Script'
  | 'Great Vibes'
  | 'Caveat';

export type FontCategory = 'persian' | 'latin';

export type FontWeightOption = 400 | 500 | 600 | 700 | 800;

export interface FontMeta {
  value: FontFamilyOption;
  label: string;
  persianName: string;
  hint: string;
  category: FontCategory;
  /** True for Nastaliq, Ruqaa, Thuluth & artistic calligraphy styles */
  isCalligraphy?: boolean;
  sample: string;
  weights: FontWeightOption[];
  supportsItalic?: boolean;
  /** Default line-height multiplier for canvas rendering (taller for calligraphy) */
  lineHeightMultiplier: number;
  /** Extra vertical padding needed for deep descenders/ascenders (e.g. Nastaliq) */
  extraVerticalPad?: number;
}

export const FONT_OPTIONS: FontMeta[] = [
  // Authentic Nastaliq & Persian Calligraphy
  {
    value: 'IranNastaliq',
    label: 'IranNastaliq',
    persianName: 'ایران نستعلیق',
    hint: 'نستعلیق اصیل ایرانی',
    category: 'persian',
    isCalligraphy: true,
    sample: 'پژواکِ گل‌بانگِ چکاوک — یک شبِ آرام',
    weights: [400],
    lineHeightMultiplier: 2.2,
    extraVerticalPad: 20,
  },
  {
    value: 'Gulzar',
    label: 'Gulzar',
    persianName: 'گلزار',
    hint: 'نستعلیق مدرن و شاعرانه',
    category: 'persian',
    isCalligraphy: true,
    sample: 'به چشمان تو می‌خوانم شبِ آرام',
    weights: [400],
    lineHeightMultiplier: 2.05,
    extraVerticalPad: 14,
  },
  {
    value: 'Noto Nastaliq Urdu',
    label: 'Noto Nastaliq Urdu',
    persianName: 'نستعلیق کلاسیک',
    hint: 'خطاطی سنتی کشیده',
    category: 'persian',
    isCalligraphy: true,
    sample: 'این لحظه‌ی طلایی را نگه دار',
    weights: [400, 600, 700],
    lineHeightMultiplier: 2.15,
    extraVerticalPad: 18,
  },
  {
    value: 'Aref Ruqaa',
    label: 'Aref Ruqaa',
    persianName: 'رُقعه هنری',
    hint: 'خطاطی دست‌نویس شبه‌شکسته',
    category: 'persian',
    isCalligraphy: true,
    sample: 'پژواکِ نور در سکوت شب',
    weights: [400, 700],
    lineHeightMultiplier: 1.85,
    extraVerticalPad: 10,
  },
  {
    value: 'Rakkas',
    label: 'Rakkas',
    persianName: 'رقّاص پوستری',
    hint: 'خطاطی ضخیم سینمایی',
    category: 'persian',
    isCalligraphy: true,
    sample: 'شبِ روشن با ترانه‌ی تو',
    weights: [400],
    lineHeightMultiplier: 1.72,
    extraVerticalPad: 8,
  },
  {
    value: 'Mirza',
    label: 'Mirza',
    persianName: 'میرزا',
    hint: 'خوشنویسی نسخ شاعرانه',
    category: 'persian',
    isCalligraphy: true,
    sample: 'رازِ پنهان در چشم‌های تو',
    weights: [400, 600, 700],
    lineHeightMultiplier: 1.65,
  },

  // Persian Instagram, Modern & Literary Fonts (all visually verified for پ چ ژ گ ک ی)
  {
    value: 'Vazirmatn',
    label: 'Vazirmatn',
    persianName: 'وزیرمتن',
    hint: 'مدرن و استاندارد زیرنویس',
    category: 'persian',
    sample: 'زیر آسمانِ نیمه‌شب، گچ‌پژ',
    weights: [400, 500, 600, 700, 800],
    lineHeightMultiplier: 1.5,
  },
  {
    value: 'Sahel',
    label: 'Sahel',
    persianName: 'ساحل',
    hint: 'پرقدرت و محبوب ویدیوهای فارسی',
    category: 'persian',
    sample: 'لحظه‌ی ناب در قابِ شب',
    weights: [400, 600, 700],
    lineHeightMultiplier: 1.5,
  },
  {
    value: 'Shabnam',
    label: 'Shabnam',
    persianName: 'شبنم',
    hint: 'نرم، لطیف و بسیار خوانا',
    category: 'persian',
    sample: 'آرامشِ شب با صدای باران',
    weights: [400, 700],
    lineHeightMultiplier: 1.5,
  },
  {
    value: 'Samim',
    label: 'Samim',
    persianName: 'صمیم',
    hint: 'گرم، صمیمی و چشم‌نواز',
    category: 'persian',
    sample: 'هر ملودی، قصه‌ای در دل دارد',
    weights: [400, 700],
    lineHeightMultiplier: 1.52,
  },
  {
    value: 'Lalezar',
    label: 'Lalezar',
    persianName: 'لاله‌زار',
    hint: 'درشت، پوستری و سینمایی',
    category: 'persian',
    sample: 'پژواکِ یک لحظه‌ی طلایی',
    weights: [400],
    lineHeightMultiplier: 1.42,
  },
  {
    value: 'Parastoo',
    label: 'Parastoo',
    persianName: 'پرستو',
    hint: 'نسخ اصیل و ادبی',
    category: 'persian',
    sample: 'هر ملودی، رازی در پیچ‌وتاب شب',
    weights: [400, 500, 600, 700],
    lineHeightMultiplier: 1.6,
  },
  {
    value: 'Tanha',
    label: 'Tanha',
    persianName: 'تنها',
    hint: 'مینیمال و شاعرانه',
    category: 'persian',
    sample: 'تنها همین لحظه برایمان می‌ماند',
    weights: [400],
    lineHeightMultiplier: 1.55,
  },
  {
    value: 'Gandom',
    label: 'Gandom',
    persianName: 'گندم',
    hint: 'ظریف، سبک و هنری',
    category: 'persian',
    sample: 'پژواکِ آرام در دلِ سپیده',
    weights: [400],
    lineHeightMultiplier: 1.56,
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
    value: 'Kufam',
    label: 'Kufam',
    persianName: 'کوفام',
    hint: 'کوفی مدرن و گرافیکی',
    category: 'persian',
    sample: 'نور و سکوت در قابِ شب',
    weights: [400, 600, 700],
    lineHeightMultiplier: 1.52,
  },
  {
    value: 'Reem Kufi',
    label: 'Reem Kufi',
    persianName: 'ریم کوفی',
    hint: 'کوفی هنری و خاص',
    category: 'persian',
    sample: 'پژواکِ نور در سکوت شب',
    weights: [400, 600, 700],
    lineHeightMultiplier: 1.62,
  },
  {
    value: 'Katibeh',
    label: 'Katibeh',
    persianName: 'کتیبه',
    hint: 'نسخ کلاسیک با حس ثلث',
    category: 'persian',
    sample: 'یادگارِ یک شبِ ماندگار',
    weights: [400],
    lineHeightMultiplier: 1.65,
  },
  {
    value: 'Scheherazade New',
    label: 'Scheherazade New',
    persianName: 'شهرزاد',
    hint: 'کتابی و کلاسیک اصیل',
    category: 'persian',
    sample: 'در دلِ شب، آوای دل‌نشین',
    weights: [400, 600, 700],
    lineHeightMultiplier: 1.72,
  },
  {
    value: 'Mada',
    label: 'Mada',
    persianName: 'مَدا',
    hint: 'مدرن، ساده و مینیمال',
    category: 'persian',
    sample: 'پشتِ ابرهای آبی سپیده می‌دمد',
    weights: [400, 600, 700],
    lineHeightMultiplier: 1.5,
  },

  // Instagram-Ready Latin / English Fonts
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
    value: 'Poppins',
    label: 'Poppins',
    persianName: 'پاپینز',
    hint: 'ترند و محبوب ریلز',
    category: 'latin',
    sample: 'Chasing lights after midnight',
    weights: [400, 600, 700],
    lineHeightMultiplier: 1.34,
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
    value: 'Bebas Neue',
    label: 'Bebas Neue',
    persianName: 'بباس نئو',
    hint: 'تیتر بلند و ترند اینستا',
    category: 'latin',
    sample: 'HOLD THIS GOLDEN MOMENT',
    weights: [400],
    lineHeightMultiplier: 1.24,
  },
  {
    value: 'Oswald',
    label: 'Oswald',
    persianName: 'اسوالد',
    hint: 'فشرده و پرانرژی',
    category: 'latin',
    sample: 'BEFORE THE DAWN ARRIVES',
    weights: [400, 600, 700],
    lineHeightMultiplier: 1.28,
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
    value: 'DM Serif Display',
    label: 'DM Serif Display',
    persianName: 'دی‌ام سرِیف',
    hint: 'ادیتوریال شیک و چشمگیر',
    category: 'latin',
    sample: 'Golden hour memories',
    weights: [400],
    supportsItalic: true,
    lineHeightMultiplier: 1.3,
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
    value: 'Abril Fatface',
    label: 'Abril Fatface',
    persianName: 'آبریل',
    hint: 'پوستری و کلاسیک خاص',
    category: 'latin',
    sample: 'Midnight Dreams',
    weights: [400],
    lineHeightMultiplier: 1.3,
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
  {
    value: 'Great Vibes',
    label: 'Great Vibes',
    persianName: 'گریت وایبز',
    hint: 'خوشنویسی انگلیسی لوکس',
    category: 'latin',
    isCalligraphy: true,
    sample: 'Always in my heart',
    weights: [400],
    lineHeightMultiplier: 1.5,
  },
  {
    value: 'Caveat',
    label: 'Caveat',
    persianName: 'کیویت',
    hint: 'دست‌نویس صمیمی و روزمره',
    category: 'latin',
    sample: 'Just you and this song',
    weights: [500, 700],
    lineHeightMultiplier: 1.38,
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
  /** Framing mode: cover fills frame edge-to-edge */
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
  original: { x: 0.5, y: 0.77 },
  translation: { x: 0.5, y: 0.88 },
};

export const DEFAULT_ORIGINAL_STYLE: TrackStyle = {
  fontFamily: 'Vazirmatn',
  fontSize: 40,
  fontWeight: 600,
  italic: false,
  letterSpacing: 0,
  lineHeightScale: 1,
  textColor: '#ffffff',
  textShadow: true,
  textGlow: 0,
  boxColor: '#09090b',
  boxOpacity: 55,
  paddingX: 28,
  paddingY: 11,
  borderRadius: 12,
};

export const DEFAULT_TRANSLATION_STYLE: TrackStyle = {
  fontFamily: 'Vazirmatn',
  fontSize: 38,
  fontWeight: 600,
  italic: false,
  letterSpacing: 0,
  lineHeightScale: 1,
  textColor: '#fde68a',
  textShadow: true,
  textGlow: 0,
  boxColor: '#09090b',
  boxOpacity: 60,
  paddingX: 30,
  paddingY: 11,
  borderRadius: 12,
};

export const DEFAULT_TEXT_OVERLAY_STYLE: TrackStyle = {
  fontFamily: 'Lalezar',
  fontSize: 44,
  fontWeight: 400,
  italic: false,
  letterSpacing: 0,
  lineHeightScale: 1,
  textColor: '#ffffff',
  textShadow: true,
  textGlow: 16,
  boxColor: '#09090b',
  boxOpacity: 0,
  paddingX: 22,
  paddingY: 10,
  borderRadius: 12,
};

export const DEFAULT_BACKGROUND_CONFIG: BackgroundConfig = {
  dim: 0,
  blur: 0,
  fit: 'cover',
};

export const DEFAULT_EXPORT_SETTINGS: ExportSettings = {
  quality: '1080p',
  fps: 30,
  compression: 'balanced',
  useTrim: false,
};
