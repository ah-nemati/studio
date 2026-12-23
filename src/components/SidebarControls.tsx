import { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  AudioWaveform,
  ChevronLeft,
  Copy,
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  Music,
  Palette,
  PauseCircle,
  Plus,
  Repeat,
  RotateCcw,
  Scissors,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  BackgroundConfig,
  BackgroundMediaType,
  FontWeightOption,
  MediaFileInfo,
  TextOverlay,
  TrackStyle,
  VideoClipSegment,
  VideoSource,
  VideoTailRepeatMode,
} from '../types/studio';
import {
  DEFAULT_ORIGINAL_STYLE,
  DEFAULT_TRANSLATION_STYLE,
  getFontMeta,
  getSafeFontWeight,
  getWeightLabelFa,
} from '../types/studio';
import {
  ALL_MEDIA_ACCEPT,
  isVideoOrAnimatedSync,
  VIDEO_AND_ANIMATED_ACCEPT,
} from '../utils/mediaFormats';
import { formatTimeDisplay } from '../utils/subtitleParser';
import {
  getMaxCrossfadeBetween,
  MIN_VIDEO_CLIP_SECONDS,
  type SequenceCoverageStats,
  type VideoSequenceLayout,
} from '../utils/videoTimeline';
import { FontPicker } from './FontPicker';

export type InspectorSection = 'media' | 'style';

interface SidebarControlsProps {
  section: InspectorSection;
  backgroundMode: BackgroundMediaType;
  onBackgroundModeChange: (mode: BackgroundMediaType) => void;
  backgroundInfo: MediaFileInfo | null;
  backgroundPreviewUrl: string | null;
  backgroundConfig: BackgroundConfig;
  onBackgroundUpload: (file: File) => void;
  onBackgroundRemove: () => void;
  onBackgroundConfigChange: (patch: Partial<BackgroundConfig>) => void;

  videoSources: VideoSource[];
  videoClips: VideoClipSegment[];
  videoLayout: VideoSequenceLayout;
  videoCoverage: SequenceCoverageStats;
  selectedClipId: string | null;
  videoStartOffset: number;
  videoTailRepeat: VideoTailRepeatMode;
  videoError: string | null;
  onAddVideoFile: (file: File) => void;
  onAppendClipFromSource: (sourceId: string) => void;
  onRemoveVideoSource: (sourceId: string) => void;
  onConvertGifToMp4: (sourceId: string, onProgress?: (percent: number) => void) => Promise<void>;
  onUpdateClip: (clipId: string, patch: Partial<VideoClipSegment>) => void;
  onDuplicateClip: (clipId: string, reversed?: boolean) => void;
  onAutoFillVideo: (boomerang: boolean) => void;
  onVideoStartOffsetChange: (offset: number) => void;
  onVideoTailRepeatChange: (mode: VideoTailRepeatMode) => void;

  audioInfo: MediaFileInfo | null;
  audioDuration: number;
  currentTime?: number;
  trimRange?: { start: number; end: number };
  isTrimOpen?: boolean;
  onToggleTrimOpen?: () => void;
  onTrimRangeChange?: (range: { start: number; end: number }) => void;
  onResetTrim?: () => void;
  songTrimStart: number;
  onAudioUpload: (file: File) => void;
  onLoadDemoProject: () => void;

  originalStyle: TrackStyle;
  translationStyle: TrackStyle;
  textOverlays: TextOverlay[];
  selectedOverlayId: string | null;
  onOriginalStyleChange: (patch: Partial<TrackStyle>) => void;
  onTranslationStyleChange: (patch: Partial<TrackStyle>) => void;
  onUpdateOverlayStyle: (id: string, patch: Partial<TrackStyle>) => void;
  onResetPositions: () => void;
  onNextStep?: () => void;
  disabled: boolean;
}

interface StylePreset {
  id: string;
  label: string;
  previewFa: string;
  fontHint: string;
  original: Partial<TrackStyle>;
  translation: Partial<TrackStyle>;
}

const STYLE_PRESETS: StylePreset[] = [
  {
    id: 'iran-nastaliq',
    label: 'ایران نستعلیق',
    previewFa: 'نستعلیق',
    fontHint: 'Cormorant + IranNastaliq',
    original: {
      fontFamily: 'Cormorant Garamond',
      fontSize: 40,
      fontWeight: 600,
      italic: true,
      letterSpacing: 0.4,
      lineHeightScale: 1,
      textColor: '#f8fafc',
      textShadow: true,
      textGlow: 16,
      boxOpacity: 0,
      paddingX: 24,
      paddingY: 10,
      borderRadius: 12,
    },
    translation: {
      fontFamily: 'IranNastaliq',
      fontSize: 48,
      fontWeight: 400,
      italic: false,
      letterSpacing: 0,
      lineHeightScale: 1.05,
      textColor: '#fef08a',
      textShadow: true,
      textGlow: 20,
      boxOpacity: 0,
      paddingX: 26,
      paddingY: 12,
      borderRadius: 12,
    },
  },
  {
    id: 'cinema',
    label: 'سینمایی',
    previewFa: 'وزیرمتن',
    fontHint: 'Playfair + Vazirmatn',
    original: DEFAULT_ORIGINAL_STYLE,
    translation: DEFAULT_TRANSLATION_STYLE,
  },
  {
    id: 'sahel-insta',
    label: 'اینستاگرامی',
    previewFa: 'ساحل',
    fontHint: 'Poppins + Sahel',
    original: {
      fontFamily: 'Poppins',
      fontSize: 40,
      fontWeight: 600,
      italic: false,
      letterSpacing: 0.2,
      lineHeightScale: 1,
      textColor: '#ffffff',
      textShadow: true,
      textGlow: 8,
      boxOpacity: 0,
      paddingX: 24,
      paddingY: 8,
      borderRadius: 10,
    },
    translation: {
      fontFamily: 'Sahel',
      fontSize: 40,
      fontWeight: 700,
      italic: false,
      letterSpacing: 0,
      lineHeightScale: 1,
      textColor: '#fde68a',
      textShadow: true,
      textGlow: 10,
      boxOpacity: 0,
      paddingX: 24,
      paddingY: 8,
      borderRadius: 10,
    },
  },
  {
    id: 'nastaliq',
    label: 'گلزار شاعرانه',
    previewFa: 'گلزار',
    fontHint: 'Great Vibes + Gulzar',
    original: {
      fontFamily: 'Great Vibes',
      fontSize: 46,
      fontWeight: 400,
      italic: false,
      letterSpacing: 0,
      lineHeightScale: 1,
      textColor: '#f8fafc',
      textShadow: true,
      textGlow: 16,
      boxOpacity: 0,
      paddingX: 24,
      paddingY: 10,
      borderRadius: 12,
    },
    translation: {
      fontFamily: 'Gulzar',
      fontSize: 44,
      fontWeight: 400,
      italic: false,
      letterSpacing: 0,
      lineHeightScale: 1.05,
      textColor: '#fef08a',
      textShadow: true,
      textGlow: 18,
      boxOpacity: 0,
      paddingX: 24,
      paddingY: 12,
      borderRadius: 12,
    },
  },
  {
    id: 'reels',
    label: 'پرانرژی پوستری',
    previewFa: 'لاله‌زار',
    fontHint: 'Bebas + Lalezar',
    original: {
      fontFamily: 'Bebas Neue',
      fontSize: 46,
      fontWeight: 400,
      italic: false,
      letterSpacing: 1.4,
      lineHeightScale: 1,
      textColor: '#ffffff',
      textShadow: true,
      textGlow: 10,
      boxOpacity: 0,
      paddingX: 22,
      paddingY: 8,
      borderRadius: 10,
    },
    translation: {
      fontFamily: 'Lalezar',
      fontSize: 42,
      fontWeight: 400,
      italic: false,
      letterSpacing: 0,
      lineHeightScale: 1,
      textColor: '#38bdf8',
      textShadow: true,
      textGlow: 12,
      boxOpacity: 0,
      paddingX: 22,
      paddingY: 8,
      borderRadius: 10,
    },
  },
  {
    id: 'ruqaa',
    label: 'رُقعه و ادبی',
    previewFa: 'رُقعه هنری',
    fontHint: 'DM Serif + Aref Ruqaa',
    original: {
      fontFamily: 'DM Serif Display',
      fontSize: 40,
      fontWeight: 400,
      italic: true,
      letterSpacing: 0.4,
      lineHeightScale: 1,
      textColor: '#f8fafc',
      textShadow: true,
      textGlow: 10,
      boxOpacity: 0,
      paddingX: 24,
      paddingY: 10,
      borderRadius: 12,
    },
    translation: {
      fontFamily: 'Aref Ruqaa',
      fontSize: 44,
      fontWeight: 700,
      italic: false,
      letterSpacing: 0,
      lineHeightScale: 1,
      textColor: '#7dd3fc',
      textShadow: true,
      textGlow: 12,
      boxOpacity: 0,
      paddingX: 24,
      paddingY: 10,
      borderRadius: 12,
    },
  },
];

function ToggleRow({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-1">
      <span className="text-xs font-medium text-zinc-200">{label}</span>
      <span className="relative inline-flex shrink-0 items-center" dir="ltr">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="peer sr-only"
        />
        <span className="h-5 w-9 rounded-full bg-white/15 transition peer-checked:bg-sky-500 peer-focus-visible:ring-2 peer-focus-visible:ring-sky-400 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[#111218]" />
        <span className="pointer-events-none absolute left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform peer-checked:translate-x-4" />
      </span>
    </label>
  );
}

function SliderRow({
  label,
  valueLabel,
  value,
  min,
  max,
  step = 1,
  disabled,
  onChange,
}: {
  label: string;
  valueLabel: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-zinc-400">{label}</span>
        <span className="font-latin-mono text-[11px] tabular-nums text-zinc-200">{valueLabel}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="studio-slider w-full"
        dir="ltr"
      />
    </div>
  );
}

function TrackStyleFields({
  style,
  defaultFontCategory = 'all',
  showLetterSpacing = false,
  onChange,
  disabled,
}: {
  style: TrackStyle;
  defaultFontCategory?: 'all' | 'persian' | 'latin';
  showLetterSpacing?: boolean;
  onChange: (patch: Partial<TrackStyle>) => void;
  disabled: boolean;
}) {
  const meta = getFontMeta(style.fontFamily);
  const safeWeight = getSafeFontWeight(style.fontFamily, style.fontWeight);

  return (
    <div className="space-y-4 border-t border-white/[0.06] px-4 py-4">
      <FontPicker
        label="فونت"
        value={style.fontFamily}
        defaultCategory={defaultFontCategory}
        disabled={disabled}
        onChange={(fontFamily) => {
          const nextMeta = getFontMeta(fontFamily);
          onChange({
            fontFamily,
            fontWeight: getSafeFontWeight(fontFamily, style.fontWeight),
            italic: nextMeta.supportsItalic ? style.italic : false,
          });
        }}
      />

      <SliderRow
        label="اندازه متن"
        valueLabel={`${style.fontSize}px`}
        value={style.fontSize}
        min={20}
        max={120}
        disabled={disabled}
        onChange={(fontSize) => onChange({ fontSize })}
      />

      <div className="grid grid-cols-2 items-end gap-3">
        <label className="space-y-1 text-xs text-zinc-400">
          <span>رنگ متن</span>
          <div className="flex min-h-[42px] items-center gap-2 rounded-xl border border-white/10 bg-[#0b0c10] px-2.5 py-1.5">
            <input
              type="color"
              value={style.textColor}
              disabled={disabled}
              onChange={(e) => onChange({ textColor: e.target.value })}
              className="h-6 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
            />
            <span className="font-latin-mono text-[11px] uppercase text-zinc-300">{style.textColor}</span>
          </div>
        </label>

        <SliderRow
          label="شفافیت کادر"
          valueLabel={`${style.boxOpacity}%`}
          value={style.boxOpacity}
          min={0}
          max={100}
          disabled={disabled}
          onChange={(boxOpacity) => onChange({ boxOpacity })}
        />
      </div>

      <ToggleRow
        label="سایه متن"
        checked={style.textShadow}
        disabled={disabled}
        onChange={(textShadow) => onChange({ textShadow })}
      />

      {/* Secondary styling tucked cleanly away for simplicity on mobile */}
      <details className="studio-accordion rounded-xl border border-white/[0.06] bg-black/25">
        <summary className="flex min-h-[40px] items-center justify-between px-3 py-2 text-xs font-medium text-zinc-400 transition hover:text-zinc-200">
          <span>تنظیمات بیشتر</span>
          <ChevronLeft className="accordion-chevron h-3.5 w-3.5" />
        </summary>
        <div className="space-y-3.5 border-t border-white/[0.06] px-3 py-3">
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-xs text-zinc-400">
              <span>ضخامت</span>
              <select
                value={safeWeight}
                disabled={disabled || meta.weights.length <= 1}
                onChange={(e) => onChange({ fontWeight: Number(e.target.value) as FontWeightOption })}
                className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#0b0c10] px-2.5 py-2 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none disabled:opacity-50"
              >
                {meta.weights.map((w) => (
                  <option key={w} value={w}>
                    {getWeightLabelFa(w)}
                  </option>
                ))}
              </select>
            </label>

            {meta.supportsItalic && (
              <div className="flex flex-col justify-end">
                <button
                  type="button"
                  disabled={disabled}
                  aria-pressed={Boolean(style.italic)}
                  onClick={() => onChange({ italic: !style.italic })}
                  className={`min-h-[40px] rounded-xl border px-3 py-2 text-xs font-medium italic transition ${
                    style.italic
                      ? 'border-sky-400/60 bg-sky-500/20 text-sky-200'
                      : 'border-white/10 bg-[#0b0c10] text-zinc-300 hover:border-white/25'
                  }`}
                >
                  کج
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <SliderRow
              label="فاصله خطوط"
              valueLabel={`${(style.lineHeightScale ?? 1).toFixed(2)}×`}
              value={style.lineHeightScale ?? 1}
              min={0.85}
              max={1.5}
              step={0.05}
              disabled={disabled}
              onChange={(lineHeightScale) => onChange({ lineHeightScale })}
            />
            {showLetterSpacing ? (
              <SliderRow
                label="فاصله حروف"
                valueLabel={`${(style.letterSpacing ?? 0).toFixed(1)}px`}
                value={style.letterSpacing ?? 0}
                min={0}
                max={10}
                step={0.5}
                disabled={disabled}
                onChange={(letterSpacing) => onChange({ letterSpacing })}
              />
            ) : (
              <SliderRow
                label="درخشش"
                valueLabel={`${style.textGlow ?? 0}%`}
                value={style.textGlow ?? 0}
                min={0}
                max={100}
                disabled={disabled}
                onChange={(textGlow) => onChange({ textGlow })}
              />
            )}
          </div>

          {showLetterSpacing && (
            <SliderRow
              label="درخشش"
              valueLabel={`${style.textGlow ?? 0}%`}
              value={style.textGlow ?? 0}
              min={0}
              max={100}
              disabled={disabled}
              onChange={(textGlow) => onChange({ textGlow })}
            />
          )}

          <label className="block space-y-1 text-xs text-zinc-400">
            <span>رنگ کادر</span>
            <div className="flex min-h-[40px] items-center gap-2 rounded-xl border border-white/10 bg-[#0b0c10] px-2.5 py-1.5">
              <input
                type="color"
                value={style.boxColor}
                disabled={disabled}
                onChange={(e) => onChange({ boxColor: e.target.value })}
                className="h-6 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
              />
              <span className="font-latin-mono text-[11px] uppercase text-zinc-300">{style.boxColor}</span>
            </div>
          </label>

          <div className="grid grid-cols-2 gap-3">
            <SliderRow
              label="حاشیه افقی"
              valueLabel={`${style.paddingX}px`}
              value={style.paddingX}
              min={0}
              max={80}
              disabled={disabled}
              onChange={(paddingX) => onChange({ paddingX })}
            />
            <SliderRow
              label="حاشیه عمودی"
              valueLabel={`${style.paddingY}px`}
              value={style.paddingY}
              min={0}
              max={50}
              disabled={disabled}
              onChange={(paddingY) => onChange({ paddingY })}
            />
          </div>

          <SliderRow
            label="گردی گوشه"
            valueLabel={`${style.borderRadius}px`}
            value={style.borderRadius}
            min={0}
            max={40}
            disabled={disabled}
            onChange={(borderRadius) => onChange({ borderRadius })}
          />
        </div>
      </details>
    </div>
  );
}

const TAIL_REPEAT_OPTIONS: {
  key: VideoTailRepeatMode;
  label: string;
  Icon: typeof Repeat;
}[] = [
  { key: 'hold', label: 'توقف آخر', Icon: PauseCircle },
  { key: 'loop', label: 'تکرار ساده', Icon: Repeat },
  { key: 'pingpong', label: 'بومرنگ', Icon: ArrowLeftRight },
];

const SPEED_PRESETS = [0.5, 0.75, 1, 1.5, 2];

export function SidebarControls({
  section,
  backgroundMode,
  onBackgroundModeChange,
  backgroundInfo,
  backgroundPreviewUrl,
  backgroundConfig,
  onBackgroundUpload,
  onBackgroundRemove,
  onBackgroundConfigChange,
  videoSources,
  videoClips: _videoClips,
  videoLayout,
  videoCoverage,
  selectedClipId,
  videoStartOffset,
  videoTailRepeat,
  videoError,
  onAddVideoFile,
  onAppendClipFromSource,
  onRemoveVideoSource,
  onConvertGifToMp4,
  onUpdateClip,
  onDuplicateClip,
  onAutoFillVideo,
  onVideoStartOffsetChange,
  onVideoTailRepeatChange,
  audioInfo,
  audioDuration,
  currentTime = 0,
  trimRange,
  isTrimOpen = false,
  onToggleTrimOpen,
  onTrimRangeChange,
  onResetTrim,
  songTrimStart,
  onAudioUpload,
  onLoadDemoProject,
  originalStyle,
  translationStyle,
  textOverlays,
  selectedOverlayId,
  onOriginalStyleChange,
  onTranslationStyleChange,
  onUpdateOverlayStyle,
  onResetPositions,
  onNextStep: _onNextStep,
  disabled,
}: SidebarControlsProps) {
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const [convertingMap, setConvertingMap] = useState<Record<string, number>>({});

  if (section === 'media') {
    const selectedItem =
      videoLayout.items.find((it) => it.clip.id === selectedClipId) ??
      videoLayout.items[0] ??
      null;
    const prevItem =
      selectedItem && selectedItem.clipIndex > 0
        ? videoLayout.items[selectedItem.clipIndex - 1]
        : null;
    const maxFadeIn =
      prevItem && selectedItem
        ? getMaxCrossfadeBetween(prevItem.timelineDuration, selectedItem.timelineDuration)
        : 0;
    const maxStartOffset = Math.max(0, audioDuration - 0.5);

    const handleBackgroundFilePicked = (file: File) => {
      if (isVideoOrAnimatedSync(file)) {
        onAddVideoFile(file);
      } else {
        onBackgroundUpload(file);
      }
    };

    const handleConvertClick = async (sourceId: string) => {
      if (convertingMap[sourceId] !== undefined) return;
      setConvertingMap((prev) => ({ ...prev, [sourceId]: 1 }));
      try {
        await onConvertGifToMp4(sourceId, (pct) => {
          setConvertingMap((prev) => ({ ...prev, [sourceId]: pct }));
        });
      } finally {
        setConvertingMap((prev) => {
          const next = { ...prev };
          delete next[sourceId];
          return next;
        });
      }
    };

    const nudgeSelectedClip = (edge: 'start' | 'end', delta: number) => {
      if (!selectedItem) return;
      if (edge === 'start') {
        const nextStart = Math.max(
          0,
          Math.min(selectedItem.clipEnd - MIN_VIDEO_CLIP_SECONDS, selectedItem.clipStart + delta),
        );
        onUpdateClip(selectedItem.clip.id, { trimStart: Number(nextStart.toFixed(2)) });
      } else {
        const nextEnd = Math.min(
          selectedItem.maxSafeTime,
          Math.max(selectedItem.clipStart + MIN_VIDEO_CLIP_SECONDS, selectedItem.clipEnd + delta),
        );
        onUpdateClip(selectedItem.clip.id, { trimEnd: Number(nextEnd.toFixed(2)) });
      }
    };

    return (
      <div className="studio-scroll flex flex-1 flex-col gap-4 overflow-y-auto p-4">
        {/* Audio Upload */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
              <Music className="h-4 w-4 text-amber-400" />
              فایل آهنگ
            </h2>
            <button
              type="button"
              disabled={disabled}
              onClick={onLoadDemoProject}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-zinc-400 transition hover:bg-white/5 hover:text-sky-300 disabled:opacity-40"
            >
              <Sparkles className="h-3 w-3" />
              نمونه دمو
            </button>
          </div>

          <input
            ref={audioInputRef}
            type="file"
            accept=".mp3,.wav,.m4a,.ogg,audio/mpeg,audio/wav,audio/mp4,audio/ogg,audio/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onAudioUpload(file);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            disabled={disabled}
            onClick={() => audioInputRef.current?.click()}
            className="group flex min-h-[56px] w-full items-center gap-3 rounded-2xl border border-dashed border-white/15 bg-white/[0.025] p-3 text-right transition hover:border-amber-400/60 hover:bg-white/[0.045] disabled:opacity-50"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <AudioWaveform className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold text-zinc-100">
                {audioInfo ? audioInfo.name : 'انتخاب آهنگ'}
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-400">
                {audioInfo ? (
                  <>
                    <span className="font-latin-mono">{formatTimeDisplay(audioDuration)}</span>
                    {audioInfo.isDemo ? ' • دمو' : ' • تغییر'}
                  </>
                ) : (
                  'MP3, WAV, M4A'
                )}
              </div>
            </div>
          </button>

          {/* Simple Song Trim Range Picker (ideal for mobile) */}
          {audioInfo && audioDuration > 0 && trimRange && onTrimRangeChange && onToggleTrimOpen && (
            <div className="space-y-2.5">
              <button
                type="button"
                disabled={disabled}
                onClick={onToggleTrimOpen}
                aria-expanded={isTrimOpen}
                className={`flex min-h-[42px] w-full items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  isTrimOpen ||
                  trimRange.start > 0.05 ||
                  (trimRange.end > 0 && trimRange.end < audioDuration - 0.05)
                    ? 'border-amber-400/45 bg-amber-500/10 text-amber-200'
                    : 'border-white/[0.08] bg-white/[0.025] text-zinc-300 hover:bg-white/[0.05]'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Scissors className="h-3.5 w-3.5" />
                  انتخاب از کجا تا کجای آهنگ
                </span>
                <span dir="ltr" className="font-latin-mono inline-flex items-center gap-1 text-[11px] font-normal text-zinc-400">
                  <span>{formatTimeDisplay(trimRange.start)}</span>
                  <span>→</span>
                  <span>{formatTimeDisplay(trimRange.end > 0 ? trimRange.end : audioDuration)}</span>
                </span>
              </button>

              {isTrimOpen && (
                <div className="space-y-3 rounded-2xl border border-amber-400/25 bg-amber-500/[0.04] p-3.5">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-300">شروع آهنگ</span>
                      <div className="flex items-center gap-1.5">
                        <span dir="ltr" className="font-latin-mono text-amber-200">
                          {formatTimeDisplay(trimRange.start, true)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onTrimRangeChange({
                              start: Number(
                                Math.max(
                                  0,
                                  Math.min((trimRange.end || audioDuration) - 0.5, currentTime),
                                ).toFixed(2),
                              ),
                              end: trimRange.end || audioDuration,
                            })
                          }
                          className="min-h-[30px] rounded-md bg-white/10 px-2 text-[11px] text-zinc-200 hover:bg-amber-400 hover:text-zinc-950"
                        >
                          اینجا
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      dir="ltr"
                      min={0}
                      max={Math.max(0, (trimRange.end || audioDuration) - 0.5)}
                      step={0.1}
                      value={trimRange.start}
                      disabled={disabled}
                      onChange={(e) =>
                        onTrimRangeChange({
                          start: Number(e.target.value),
                          end: trimRange.end || audioDuration,
                        })
                      }
                      className="studio-slider w-full"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-300">پایان آهنگ</span>
                      <div className="flex items-center gap-1.5">
                        <span dir="ltr" className="font-latin-mono text-amber-200">
                          {formatTimeDisplay(trimRange.end > 0 ? trimRange.end : audioDuration, true)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onTrimRangeChange({
                              start: trimRange.start,
                              end: Number(
                                Math.min(
                                  audioDuration,
                                  Math.max(trimRange.start + 0.5, currentTime),
                                ).toFixed(2),
                              ),
                            })
                          }
                          className="min-h-[30px] rounded-md bg-white/10 px-2 text-[11px] text-zinc-200 hover:bg-amber-400 hover:text-zinc-950"
                        >
                          اینجا
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      dir="ltr"
                      min={Math.min(audioDuration, trimRange.start + 0.5)}
                      max={audioDuration}
                      step={0.1}
                      value={trimRange.end > 0 ? trimRange.end : audioDuration}
                      disabled={disabled}
                      onChange={(e) =>
                        onTrimRangeChange({
                          start: trimRange.start,
                          end: Number(e.target.value),
                        })
                      }
                      className="studio-slider w-full"
                    />
                  </div>

                  {onResetTrim &&
                    (trimRange.start > 0.05 ||
                      (trimRange.end > 0 && trimRange.end < audioDuration - 0.05)) && (
                      <button
                        type="button"
                        onClick={onResetTrim}
                        className="min-h-[36px] w-full rounded-xl bg-white/[0.06] text-xs font-medium text-zinc-200 hover:bg-white/10"
                      >
                        برگشت به کل آهنگ
                      </button>
                    )}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Background Media Switcher (Photo vs Video) */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
              {backgroundMode === 'video' ? (
                <Film className="h-4 w-4 text-sky-400" />
              ) : (
                <ImageIcon className="h-4 w-4 text-sky-400" />
              )}
              پس‌زمینه
            </h2>

            <div className="flex items-center gap-1 rounded-xl bg-black/40 p-1">
              <button
                type="button"
                disabled={disabled}
                aria-pressed={backgroundMode === 'image'}
                onClick={() => onBackgroundModeChange('image')}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  backgroundMode === 'image'
                    ? 'bg-white/15 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                عکس
              </button>
              <button
                type="button"
                disabled={disabled}
                aria-pressed={backgroundMode === 'video'}
                onClick={() => onBackgroundModeChange('video')}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  backgroundMode === 'video'
                    ? 'bg-sky-500 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Film className="h-3.5 w-3.5" />
                ویدیو
              </button>
            </div>
          </div>

          <input
            ref={imageInputRef}
            type="file"
            accept={ALL_MEDIA_ACCEPT}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleBackgroundFilePicked(file);
              e.target.value = '';
            }}
          />

          <input
            ref={videoInputRef}
            type="file"
            accept={VIDEO_AND_ANIMATED_ACCEPT}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onAddVideoFile(file);
              e.target.value = '';
            }}
          />

          {backgroundMode === 'video' ? (
            <>
              <button
                type="button"
                disabled={disabled}
                onClick={() => videoInputRef.current?.click()}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-sky-400/35 bg-sky-500/[0.05] px-3 py-3 text-xs font-semibold text-sky-200 transition hover:border-sky-400/70 hover:bg-sky-500/[0.1] disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                {videoSources.length > 0 ? 'افزودن ویدیو یا GIF جدید' : 'افزودن ویدیو یا GIF'}
              </button>

              {videoError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                  <span>{videoError}</span>
                </div>
              )}

              {/* Simple One-Tap Seamless Repeat Card (zero jump!) */}
              {videoSources.length > 0 && videoLayout.items.length > 0 && (
                <div className="space-y-2.5 rounded-2xl border border-sky-400/25 bg-sky-500/[0.05] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-sky-200">
                      تکرار ویدیو روی کل آهنگ
                    </span>
                    <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                      بدون پرش
                    </span>
                  </div>

                  <p className="text-[11px] leading-relaxed text-zinc-300">
                    {videoTailRepeat === 'loop'
                      ? 'آخر ویدیو با فید نرم (بدون پرش) به اولش وصل می‌شود تا کل آهنگ پر شود.'
                      : videoTailRepeat === 'pingpong'
                        ? 'ویدیو به‌صورت رفت‌وبرگشت نرم (بومرنگ) تا پایان آهنگ پخش می‌شود.'
                        : 'ویدیو یک بار پخش می‌شود و روی آخرین فریم می‌ماند.'}
                  </p>

                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onVideoTailRepeatChange('loop')}
                      className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border text-[11px] font-semibold transition ${
                        videoTailRepeat === 'loop'
                          ? 'border-sky-400 bg-sky-500 text-zinc-950'
                          : 'border-white/10 bg-black/30 text-zinc-300 hover:bg-white/[0.06]'
                      }`}
                    >
                      <Repeat className="h-3.5 w-3.5" />
                      <span>تکرار نرم</span>
                    </button>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onVideoTailRepeatChange('pingpong')}
                      className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border text-[11px] font-semibold transition ${
                        videoTailRepeat === 'pingpong'
                          ? 'border-sky-400 bg-sky-500 text-zinc-950'
                          : 'border-white/10 bg-black/30 text-zinc-300 hover:bg-white/[0.06]'
                      }`}
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5" />
                      <span>بومرنگ</span>
                    </button>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onVideoTailRepeatChange('hold')}
                      className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border text-[11px] font-semibold transition ${
                        videoTailRepeat === 'hold'
                          ? 'border-sky-400 bg-sky-500 text-zinc-950'
                          : 'border-white/10 bg-black/30 text-zinc-300 hover:bg-white/[0.06]'
                      }`}
                    >
                      <PauseCircle className="h-3.5 w-3.5" />
                      <span>یک بار</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Video & GIF Sources Library */}
              {videoSources.length > 0 && (
                <details className="studio-accordion rounded-2xl border border-white/[0.07] bg-white/[0.02]">
                  <summary className="flex min-h-[44px] items-center justify-between px-3.5 py-2 text-xs font-medium text-zinc-300">
                    <span>فایل‌های ویدیو و GIF ({videoSources.length})</span>
                    <ChevronLeft className="accordion-chevron h-3.5 w-3.5 text-zinc-500" />
                  </summary>
                  <div className="space-y-1.5 border-t border-white/[0.06] p-2.5">
                    {videoSources.map((src) => {
                      const isGif = src.mediaKind === 'gif';
                      const convPct = convertingMap[src.id];
                      return (
                        <div
                          key={src.id}
                          className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] p-2"
                        >
                          {isGif ? (
                            <img
                              src={src.url}
                              alt={src.info.name}
                              className="h-9 w-12 shrink-0 rounded-lg border border-purple-400/30 bg-black object-cover"
                            />
                          ) : (
                            <video
                              src={src.url}
                              muted
                              playsInline
                              preload="metadata"
                              className="h-9 w-12 shrink-0 rounded-lg border border-white/10 bg-black object-cover"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              {isGif && (
                                <span className="shrink-0 rounded bg-purple-500/25 px-1 py-0.5 font-mono text-[9px] font-bold text-purple-200">
                                  GIF
                                </span>
                              )}
                              <span className="truncate text-[11px] font-medium text-zinc-200">
                                {src.info.name}
                              </span>
                            </div>
                            <div dir="ltr" className="font-latin-mono text-left text-[10px] text-zinc-500">
                              {formatTimeDisplay(src.duration, true)}
                              {src.info.width && src.info.height
                                ? ` • ${src.info.width}×${src.info.height}`
                                : ''}
                            </div>
                          </div>

                          {isGif && (
                            <button
                              type="button"
                              disabled={disabled || convPct !== undefined}
                              onClick={() => void handleConvertClick(src.id)}
                              title="تبدیل مستقیم این GIF به فایل MP4 تمام‌صفحه"
                              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-purple-500/20 px-2 py-1 text-[10px] font-semibold text-purple-200 hover:bg-purple-500/30 disabled:opacity-50"
                            >
                              {convPct !== undefined ? (
                                <>
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                  {convPct}%
                                </>
                              ) : (
                                <>
                                  <Download className="h-3 w-3" />
                                  MP4
                                </>
                              )}
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => onAppendClipFromSource(src.id)}
                            title="افزودن یک کپی جدید از این فایل به انتهای تایم‌لاین"
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-sky-500/15 px-2 py-1 text-[10px] font-semibold text-sky-300 hover:bg-sky-500/25"
                          >
                            <Plus className="h-3 w-3" />
                            کپی
                          </button>
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => onRemoveVideoSource(src.id)}
                            title="حذف فایل"
                            className="rounded-lg p-1 text-zinc-500 hover:bg-rose-500/15 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </details>
              )}

              {/* Selected Clip Precision Editor (collapsed by default for simplicity) */}
              {selectedItem && (
                <details className="studio-accordion rounded-2xl border border-white/[0.07] bg-white/[0.02]">
                  <summary className="flex min-h-[44px] items-center justify-between px-3.5 py-2 text-xs font-medium text-zinc-300">
                    <span>تنظیمات پیشرفته کلیپ #{selectedItem.clipIndex + 1}</span>
                    <ChevronLeft className="accordion-chevron h-3.5 w-3.5 text-zinc-500" />
                  </summary>
                  <div className="space-y-3.5 border-t border-white/[0.06] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-sky-200">
                      تنظیم کلیپ #{selectedItem.clipIndex + 1}
                    </h3>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onDuplicateClip(selectedItem.clip.id, false)}
                        className="inline-flex items-center gap-1 rounded-lg bg-sky-500/20 px-2 py-1 text-[10px] font-semibold text-sky-200 hover:bg-sky-500/30"
                      >
                        <Copy className="h-3 w-3" />
                        کپی
                      </button>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onDuplicateClip(selectedItem.clip.id, true)}
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-500/20 px-2 py-1 text-[10px] font-medium text-indigo-200 hover:bg-indigo-500/30"
                      >
                        <ArrowLeftRight className="h-3 w-3" />
                        معکوس
                      </button>
                    </div>
                  </div>

                  {/* Trim In/Out */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-zinc-400">شروع کلیپ</span>
                        <span className="font-latin-mono text-zinc-200">
                          {formatTimeDisplay(selectedItem.clipStart, true)}
                        </span>
                      </div>
                      <input
                        type="range"
                        dir="ltr"
                        min={0}
                        max={Math.max(0, selectedItem.clipEnd - MIN_VIDEO_CLIP_SECONDS)}
                        step={0.1}
                        value={selectedItem.clipStart}
                        disabled={disabled}
                        onChange={(e) =>
                          onUpdateClip(selectedItem.clip.id, { trimStart: Number(e.target.value) })
                        }
                        className="studio-slider w-full"
                      />
                      <div className="flex gap-1" dir="ltr">
                        <button
                          type="button"
                          onClick={() => nudgeSelectedClip('start', -0.5)}
                          className="font-latin-mono min-h-[36px] flex-1 rounded-lg bg-white/[0.06] py-1 text-[11px] text-zinc-300 hover:bg-white/10 sm:min-h-0 sm:rounded sm:py-0.5 sm:text-[10px]"
                        >
                          -0.5s
                        </button>
                        <button
                          type="button"
                          onClick={() => nudgeSelectedClip('start', 0.5)}
                          className="font-latin-mono min-h-[36px] flex-1 rounded-lg bg-white/[0.06] py-1 text-[11px] text-zinc-300 hover:bg-white/10 sm:min-h-0 sm:rounded sm:py-0.5 sm:text-[10px]"
                        >
                          +0.5s
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-zinc-400">پایان کلیپ</span>
                        <span className="font-latin-mono text-zinc-200">
                          {formatTimeDisplay(selectedItem.clipEnd, true)}
                        </span>
                      </div>
                      <input
                        type="range"
                        dir="ltr"
                        min={Math.min(
                          selectedItem.maxSafeTime,
                          selectedItem.clipStart + MIN_VIDEO_CLIP_SECONDS,
                        )}
                        max={Math.max(MIN_VIDEO_CLIP_SECONDS, selectedItem.maxSafeTime)}
                        step={0.1}
                        value={selectedItem.clipEnd}
                        disabled={disabled}
                        onChange={(e) =>
                          onUpdateClip(selectedItem.clip.id, { trimEnd: Number(e.target.value) })
                        }
                        className="studio-slider w-full"
                      />
                      <div className="flex gap-1" dir="ltr">
                        <button
                          type="button"
                          onClick={() => nudgeSelectedClip('end', -0.5)}
                          className="font-latin-mono min-h-[36px] flex-1 rounded-lg bg-white/[0.06] py-1 text-[11px] text-zinc-300 hover:bg-white/10 sm:min-h-0 sm:rounded sm:py-0.5 sm:text-[10px]"
                        >
                          -0.5s
                        </button>
                        <button
                          type="button"
                          onClick={() => nudgeSelectedClip('end', 0.5)}
                          className="font-latin-mono min-h-[36px] flex-1 rounded-lg bg-white/[0.06] py-1 text-[11px] text-zinc-300 hover:bg-white/10 sm:min-h-0 sm:rounded sm:py-0.5 sm:text-[10px]"
                        >
                          +0.5s
                        </button>
                      </div>
                    </div>
                  </div>

                    <div className="space-y-1.5 border-t border-white/[0.06] pt-2.5">
                    <span className="block text-[11px] text-zinc-400">سرعت کلیپ</span>
                    <div className="grid grid-cols-5 gap-1" dir="ltr">
                      {SPEED_PRESETS.map((rate) => (
                        <button
                          key={rate}
                          type="button"
                          disabled={disabled}
                          onClick={() => onUpdateClip(selectedItem.clip.id, { playbackRate: rate })}
                          className={`font-latin-mono min-h-[38px] rounded-lg py-1.5 text-xs font-semibold transition ${
                            Math.abs(selectedItem.playbackRate - rate) < 0.02
                              ? 'bg-white/15 text-white'
                              : 'bg-white/[0.04] text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-200'
                          }`}
                        >
                          {rate}×
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Tail Repeat Mode */}
                  <div className="space-y-2 border-t border-white/[0.06] pt-2.5">
                    <div className="space-y-1.5">
                      <span className="block text-[11px] text-zinc-400">وقتی ویدیو کوتاه‌تر است:</span>
                      <div className="grid grid-cols-3 gap-1 rounded-xl bg-black/40 p-1">
                        {TAIL_REPEAT_OPTIONS.map(({ key, label, Icon }) => (
                          <button
                            key={key}
                            type="button"
                            disabled={disabled}
                            onClick={() => onVideoTailRepeatChange(key)}
                            className={`flex min-h-[38px] items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold transition ${
                              videoTailRepeat === key
                                ? 'bg-sky-500 text-zinc-950'
                                : 'text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            <span>{label}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {!videoCoverage.isCovered && (
                      <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => onAutoFillVideo(false)}
                          className="min-h-[40px] rounded-xl bg-sky-500 py-2 text-xs font-semibold text-zinc-950 hover:bg-sky-400"
                        >
                          کپی تا پایان
                        </button>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => onAutoFillVideo(true)}
                          className="min-h-[40px] rounded-xl border border-sky-400/40 bg-sky-500/15 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
                        >
                          بومرنگ
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Secondary clip timing collapsed */}
                  {(maxFadeIn > 0 || maxStartOffset > 0.5) && (
                    <details className="studio-accordion rounded-xl border border-white/[0.06] bg-black/25">
                      <summary className="flex min-h-[38px] items-center justify-between px-3 py-2 text-xs font-medium text-zinc-400 hover:text-zinc-200">
                        <span>تنظیمات بیشتر کلیپ</span>
                        <ChevronLeft className="accordion-chevron h-3.5 w-3.5" />
                      </summary>
                      <div className="space-y-3 border-t border-white/[0.06] px-3 py-3">
                        <SliderRow
                          label="سرعت دقیق"
                          valueLabel={`${selectedItem.playbackRate.toFixed(2)}×`}
                          value={selectedItem.playbackRate}
                          min={0.25}
                          max={2.5}
                          step={0.05}
                          disabled={disabled}
                          onChange={(playbackRate) =>
                            onUpdateClip(selectedItem.clip.id, { playbackRate })
                          }
                        />
                        {maxFadeIn > 0 && (
                          <SliderRow
                            label="فید نرم"
                            valueLabel={
                              selectedItem.clip.crossfadeIn > 0.02
                                ? `${selectedItem.clip.crossfadeIn.toFixed(2)}s`
                                : 'خاموش'
                            }
                            value={Math.min(selectedItem.clip.crossfadeIn, maxFadeIn)}
                            min={0}
                            max={maxFadeIn}
                            step={0.05}
                            disabled={disabled}
                            onChange={(crossfadeIn) =>
                              onUpdateClip(selectedItem.clip.id, { crossfadeIn })
                            }
                          />
                        )}
                        {maxStartOffset > 0.5 && (
                          <div className="space-y-1.5">
                            <SliderRow
                              label="شروع روی آهنگ"
                              valueLabel={
                                videoStartOffset > 0.05
                                  ? formatTimeDisplay(videoStartOffset, true)
                                  : '00:00'
                              }
                              value={Math.min(videoStartOffset, maxStartOffset)}
                              min={0}
                              max={maxStartOffset}
                              step={0.2}
                              disabled={disabled}
                              onChange={onVideoStartOffsetChange}
                            />
                            {songTrimStart > 0.1 && Math.abs(videoStartOffset - songTrimStart) > 0.1 && (
                              <button
                                type="button"
                                onClick={() => onVideoStartOffsetChange(Number(songTrimStart.toFixed(2)))}
                                className="text-[11px] font-medium text-sky-300 hover:underline"
                              >
                                همتراز با شروع آهنگ
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </details>
                  )}
                  </div>
                </details>
              )}
            </>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={disabled}
                onClick={() => imageInputRef.current?.click()}
                className="group flex flex-1 items-center gap-3 rounded-2xl border border-dashed border-white/15 bg-white/[0.025] p-3 text-right transition hover:border-sky-400/60 hover:bg-white/[0.045] disabled:opacity-50"
              >
                {backgroundPreviewUrl ? (
                  <img
                    src={backgroundPreviewUrl}
                    alt="پیش‌نمایش پس‌زمینه"
                    className="h-11 w-14 shrink-0 rounded-xl border border-white/10 object-cover"
                  />
                ) : (
                  <div className="flex h-11 w-14 shrink-0 items-center justify-center rounded-xl bg-white/5 text-zinc-400 group-hover:text-sky-400">
                    <Upload className="h-5 w-5" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-zinc-100">
                    {backgroundInfo ? backgroundInfo.name : 'انتخاب عکس'}
                  </div>
                  <div className="mt-0.5 text-[11px] text-zinc-400">
                    {backgroundInfo?.isDemo ? 'دمو • تغییر' : 'JPG, PNG, WebP'}
                  </div>
                </div>
              </button>
              {backgroundInfo && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={onBackgroundRemove}
                  aria-label="حذف تصویر"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-zinc-400 hover:bg-rose-500/15 hover:text-rose-300"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          )}
        </section>

        {/* Visual Adjustments (collapsed by default to keep Media tab clean) */}
        <details className="studio-accordion rounded-2xl border border-white/[0.06] bg-white/[0.02]">
          <summary className="flex min-h-[44px] items-center justify-between px-4 py-2 text-xs font-medium text-zinc-300">
            <span>تیرگی و محو تصویر</span>
            <ChevronLeft className="accordion-chevron h-3.5 w-3.5 text-zinc-500" />
          </summary>
          <div className="space-y-3.5 border-t border-white/[0.06] p-4">
            <SliderRow
              label="تیرگی"
              valueLabel={`${backgroundConfig.dim}%`}
              value={backgroundConfig.dim}
              min={0}
              max={85}
              disabled={disabled}
              onChange={(dim) => onBackgroundConfigChange({ dim })}
            />

            <SliderRow
              label="محو (Blur)"
              valueLabel={`${backgroundConfig.blur}px`}
              value={backgroundConfig.blur}
              min={0}
              max={20}
              disabled={disabled}
              onChange={(blur) => onBackgroundConfigChange({ blur })}
            />
          </div>
        </details>
      </div>
    );
  }

  // Style & Fonts Section
  return (
    <div className="studio-scroll flex flex-1 flex-col gap-3.5 overflow-y-auto p-4">
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
            <Palette className="h-4 w-4 text-sky-400" />
            قالب آماده
          </h2>
          <button
            type="button"
            disabled={disabled}
            onClick={onResetPositions}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-zinc-400 transition hover:bg-white/5 hover:text-zinc-100"
          >
            <RotateCcw className="h-3 w-3" />
            بازنشانی مکان
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {STYLE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              disabled={disabled}
              onClick={() => {
                onOriginalStyleChange(preset.original);
                onTranslationStyleChange(preset.translation);
                for (const ov of textOverlays) {
                  onUpdateOverlayStyle(ov.id, {
                    fontFamily: preset.translation.fontFamily,
                    fontWeight: preset.translation.fontWeight,
                    textColor: preset.translation.textColor,
                    boxOpacity: preset.translation.boxOpacity,
                    textShadow: preset.translation.textShadow,
                    textGlow: preset.translation.textGlow,
                  });
                }
              }}
              className="flex flex-col items-start gap-0.5 rounded-xl border border-white/[0.08] bg-white/[0.025] px-3 py-2 text-right transition hover:border-sky-400/50 hover:bg-sky-500/10"
            >
              <span className="text-xs font-semibold text-zinc-100">{preset.label}</span>
              <span
                className="text-sm text-amber-200/90"
                style={{
                  fontFamily: `"${preset.translation.fontFamily}", "Vazirmatn", sans-serif`,
                }}
              >
                {preset.previewFa}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Accordions for active Custom Text Overlays first */}
      {textOverlays.map((ov, idx) => (
        <details
          key={ov.id}
          open={ov.id === selectedOverlayId || textOverlays.length === 1}
          className="studio-accordion overflow-visible rounded-2xl border border-sky-400/25 bg-sky-500/[0.03]"
        >
          <summary className="flex min-h-[44px] items-center justify-between gap-2 px-4 py-3 text-xs font-semibold text-zinc-100 transition hover:bg-white/[0.03]">
            <span className="flex min-w-0 items-center gap-2">
              <ChevronLeft className="accordion-chevron h-4 w-4 shrink-0 text-sky-400" />
              <span className="h-2 w-2 shrink-0 rounded-full bg-sky-400" />
              <span className="truncate">
                متن #{idx + 1}{ov.text.trim() ? `: ${ov.text.trim().slice(0, 14)}` : ''}
              </span>
            </span>
            <span className="font-latin-mono shrink-0 text-[10px] font-normal text-zinc-400">
              {getFontMeta(ov.style.fontFamily).persianName} • {ov.style.fontSize}px
            </span>
          </summary>
          <TrackStyleFields
            style={ov.style}
            showLetterSpacing
            onChange={(patch) => onUpdateOverlayStyle(ov.id, patch)}
            disabled={disabled}
          />
        </details>
      ))}

      {/* Subtitle Style Accordion */}
      <details
        open={textOverlays.length === 0}
        className="studio-accordion overflow-visible rounded-2xl border border-white/[0.07] bg-white/[0.025]"
      >
        <summary className="flex min-h-[44px] items-center justify-between gap-2 px-4 py-3 text-xs font-semibold text-zinc-100 transition hover:bg-white/[0.03]">
          <span className="flex items-center gap-2">
            <ChevronLeft className="accordion-chevron h-4 w-4 text-amber-400" />
            <span className="h-2 w-2 rounded-full bg-amber-400" />
            <span>استایل زیرنویس زمان‌دار</span>
          </span>
          <span className="font-latin-mono text-[10px] font-normal text-zinc-400">
            {getFontMeta(translationStyle.fontFamily).persianName} • {translationStyle.fontSize}px
          </span>
        </summary>
        <TrackStyleFields
          style={translationStyle}
          defaultFontCategory="persian"
          onChange={onTranslationStyleChange}
          disabled={disabled}
        />
      </details>

      {/* Secondary Original Track Accordion (collapsed) */}
      <details className="studio-accordion overflow-visible rounded-2xl border border-white/[0.07] bg-white/[0.025]">
        <summary className="flex min-h-[44px] items-center justify-between gap-2 px-4 py-3 text-xs font-semibold text-zinc-100 transition hover:bg-white/[0.03]">
          <span className="flex items-center gap-2">
            <ChevronLeft className="accordion-chevron h-4 w-4 text-zinc-400" />
            <span>زیرنویس دوم (SRT اصلی)</span>
          </span>
          <span className="font-latin-mono text-[10px] font-normal text-zinc-400">
            {getFontMeta(originalStyle.fontFamily).persianName} • {originalStyle.fontSize}px
          </span>
        </summary>
        <TrackStyleFields
          style={originalStyle}
          defaultFontCategory="latin"
          showLetterSpacing
          onChange={onOriginalStyleChange}
          disabled={disabled}
        />
      </details>
    </div>
  );
}
