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
}

export interface MediaFileInfo {
  name: string;
  size: number;
  isDemo?: boolean;
  width?: number;
  height?: number;
}

export type ExportStatus =
  | 'idle'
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
  elapsedMs: number;
  remainingMs: number | null;
  mimeType: string;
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
};
