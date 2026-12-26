export type BackgroundMediaType = 'image' | 'video';

export type LogoRemovalMode = 'delogo' | 'blur';

export interface LogoRegion {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  mode: LogoRemovalMode;
  strength: number;
}

export const MAX_LOGO_REGIONS = 6;

export type VideoTailRepeatMode = 'loop' | 'hold';

export type TextDirection = 'auto' | 'rtl' | 'ltr';

export type TrackKey = 'original' | 'translation';

export type SubtitleFormat = 'srt' | 'vtt' | 'lrc' | 'unknown';

export type FontCategory = 'persian' | 'latin';

export type FontWeightOption = 400 | 500 | 600 | 700 | 800;

export type FontFamilyOption =
  | 'IranNastaliq'
  | 'Gulzar'
  | 'Noto Nastaliq Urdu'
  | 'Aref Ruqaa'
  | 'Rakkas'
  | 'Mirza'
  | 'Vazirmatn'
  | 'Sahel'
  | 'Shabnam'
  | 'Samim'
  | 'Lalezar'
  | 'Parastoo'
  | 'Tanha'
  | 'Gandom'
  | 'Katibeh'
  | 'Scheherazade New'
  | 'Poppins'
  | 'Bebas Neue'
  | 'Playfair Display'
  | 'Dancing Script'
  | 'Great Vibes';

export interface FontMeta {
  value: FontFamilyOption;
  persianName: string;
  category: FontCategory;
  isCalligraphy?: boolean;
  weights: FontWeightOption[];
  isTall?: boolean;
}

export const FONT_OPTIONS: FontMeta[] = [
  // Nastaliq & Calligraphy
  { value: 'IranNastaliq', persianName: 'ایران نستعلیق', category: 'persian', isCalligraphy: true, weights: [400], isTall: true },
  { value: 'Gulzar', persianName: 'گلزار', category: 'persian', isCalligraphy: true, weights: [400], isTall: true },
  { value: 'Noto Nastaliq Urdu', persianName: 'نستعلیق کلاسیک', category: 'persian', isCalligraphy: true, weights: [400], isTall: true },
  { value: 'Aref Ruqaa', persianName: 'رُقعه هنری', category: 'persian', isCalligraphy: true, weights: [400] },
  { value: 'Rakkas', persianName: 'رقّاص پوستری', category: 'persian', isCalligraphy: true, weights: [400] },
  { value: 'Mirza', persianName: 'میرزا', category: 'persian', isCalligraphy: true, weights: [400] },
  // Persian Modern, Reels & Literary
  { value: 'Vazirmatn', persianName: 'وزیرمتن', category: 'persian', weights: [400, 700] },
  { value: 'Sahel', persianName: 'ساحل', category: 'persian', weights: [400, 700] },
  { value: 'Shabnam', persianName: 'شبنم', category: 'persian', weights: [400, 700] },
  { value: 'Samim', persianName: 'صمیم', category: 'persian', weights: [400] },
  { value: 'Lalezar', persianName: 'لاله‌زار', category: 'persian', weights: [400] },
  { value: 'Parastoo', persianName: 'پرستو', category: 'persian', weights: [400] },
  { value: 'Tanha', persianName: 'تنها', category: 'persian', weights: [400] },
  { value: 'Gandom', persianName: 'گندم', category: 'persian', weights: [400] },
  { value: 'Katibeh', persianName: 'کتیبه', category: 'persian', weights: [400] },
  { value: 'Scheherazade New', persianName: 'شهرزاد', category: 'persian', weights: [400] },
  // Latin / Instagram Reels
  { value: 'Poppins', persianName: 'پاپینز', category: 'latin', weights: [700] },
  { value: 'Bebas Neue', persianName: 'بباس نئو', category: 'latin', weights: [400] },
  { value: 'Playfair Display', persianName: 'پلی‌فیر', category: 'latin', weights: [400] },
  { value: 'Dancing Script', persianName: 'دنسینگ اسکریپت', category: 'latin', weights: [400] },
  { value: 'Great Vibes', persianName: 'گریت وایبز', category: 'latin', isCalligraphy: true, weights: [400] },
];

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
  x: number;
  y: number;
}

export interface TrackStyle {
  fontFamily: FontFamilyOption;
  fontSize: number;
  fontWeight: FontWeightOption;
  textColor: string;
  textShadow: boolean;
  boxColor: string;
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
  direction: TextDirection;
}

export interface TrimRange {
  start: number;
  end: number;
}

export interface SelectedAudio {
  uri: string;
  name: string;
  size: number;
  duration: number;
}

export interface SelectedVisualMedia {
  uri: string;
  name: string;
  kind: 'image' | 'video' | 'gif';
  width: number;
  height: number;
  duration: number;
}

export const DEFAULT_POSITIONS: Record<TrackKey, BoxPosition> = {
  original: { x: 0.5, y: 0.77 },
  translation: { x: 0.5, y: 0.88 },
};

export const DEFAULT_ORIGINAL_STYLE: TrackStyle = {
  fontFamily: 'Vazirmatn',
  fontSize: 40,
  fontWeight: 700,
  textColor: '#ffffff',
  textShadow: true,
  boxColor: '#09090b',
  boxOpacity: 50,
  paddingX: 28,
  paddingY: 12,
  borderRadius: 12,
};

export const DEFAULT_TRANSLATION_STYLE: TrackStyle = {
  fontFamily: 'Vazirmatn',
  fontSize: 36,
  fontWeight: 700,
  textColor: '#fde047',
  textShadow: true,
  boxColor: '#09090b',
  boxOpacity: 55,
  paddingX: 28,
  paddingY: 10,
  borderRadius: 12,
};

export const DEFAULT_TEXT_OVERLAY_STYLE: TrackStyle = {
  fontFamily: 'Lalezar',
  fontSize: 46,
  fontWeight: 400,
  textColor: '#ffffff',
  textShadow: true,
  boxColor: '#09090b',
  boxOpacity: 0,
  paddingX: 22,
  paddingY: 10,
  borderRadius: 12,
};

export const COLOR_SWATCHES = [
  '#ffffff',
  '#fde047',
  '#38bdf8',
  '#fb7185',
  '#4ade80',
  '#fb923c',
  '#c084fc',
  '#09090b',
];

/**
 * Computes codec-safe even-integer output dimensions that match the exact media aspect ratio —
 * zero cropping, zero blur filler, zero black bars.
 */
export function computeMatchedOutputDimensions(
  mediaWidth?: number,
  mediaHeight?: number,
): { width: number; height: number } {
  const w = Number.isFinite(mediaWidth) && (mediaWidth ?? 0) > 0 ? (mediaWidth as number) : 0;
  const h = Number.isFinite(mediaHeight) && (mediaHeight ?? 0) > 0 ? (mediaHeight as number) : 0;
  if (w <= 0 || h <= 0) {
    return { width: 1080, height: 1920 };
  }
  const MAX_LONG_SIDE = 1920;
  const MAX_PIXELS = 1920 * 1080;
  const longSide = Math.max(w, h);
  const scale = Math.min(MAX_LONG_SIDE / longSide, Math.sqrt(MAX_PIXELS / (w * h)));
  const floorEven = (n: number) => Math.max(2, Math.floor(n / 2) * 2);
  return {
    width: floorEven(w * scale),
    height: floorEven(h * scale),
  };
}

export function getMaxSafeVideoTime(sourceDuration: number): number {
  const safeDur = Number.isFinite(sourceDuration) && sourceDuration > 0 ? sourceDuration : 0;
  if (safeDur > 1.0) return Math.max(0, safeDur - 0.15);
  return safeDur > 0.15 ? Math.max(0, safeDur - 0.06) : safeDur;
}
