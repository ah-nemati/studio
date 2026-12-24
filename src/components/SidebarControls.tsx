import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  Music,
  PauseCircle,
  Plus,
  Repeat,
  Scissors,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  BackgroundMediaType,
  FontCategory,
  MediaFileInfo,
  TextOverlay,
  TrackStyle,
  VideoSource,
  VideoTailRepeatMode,
} from '../types/studio';
import {
  DEFAULT_ORIGINAL_STYLE,
  DEFAULT_TRANSLATION_STYLE,
  FONT_OPTIONS,
} from '../types/studio';
import {
  AUDIO_ACCEPT,
  IMAGE_ACCEPT,
  isAllowedAudioFile,
  isAllowedImageFile,
  isVideoOrAnimatedSync,
  VIDEO_AND_ANIMATED_ACCEPT,
} from '../utils/mediaFormats';
import { formatTimeDisplay } from '../utils/subtitleParser';
import type { VideoSequenceLayout } from '../utils/videoTimeline';

export type InspectorSection = 'media' | 'style';
type FontFilter = 'all' | 'calligraphy' | FontCategory;
type StyleTargetKey = 'original' | 'translation' | string;

interface SidebarControlsProps {
  section: InspectorSection;
  backgroundMode: BackgroundMediaType;
  onBackgroundModeChange: (mode: BackgroundMediaType) => void;
  backgroundInfo: MediaFileInfo | null;
  backgroundPreviewUrl: string | null;
  onBackgroundUpload: (file: File) => void;
  onBackgroundRemove: () => void;

  videoSources: VideoSource[];
  videoLayout: VideoSequenceLayout;
  videoTailRepeat: VideoTailRepeatMode;
  videoError: string | null;
  onAddVideoFile: (file: File) => void;
  onRemoveVideoSource: (sourceId: string) => void;
  onConvertGifToMp4: (sourceId: string, onProgress?: (percent: number) => void) => Promise<void>;
  onVideoTailRepeatChange: (mode: VideoTailRepeatMode) => void;

  audioInfo: MediaFileInfo | null;
  audioDuration: number;
  currentTime?: number;
  trimRange?: { start: number; end: number };
  isTrimOpen?: boolean;
  onToggleTrimOpen?: () => void;
  onTrimRangeChange?: (range: { start: number; end: number }) => void;
  onResetTrim?: () => void;
  onAudioUpload: (file: File) => void;

  hasOriginalCues?: boolean;
  hasTranslationCues?: boolean;
  originalStyle: TrackStyle;
  translationStyle: TrackStyle;
  textOverlays: TextOverlay[];
  selectedOverlayId: string | null;
  onSelectOverlay?: (id: string | null) => void;
  onOriginalStyleChange: (patch: Partial<TrackStyle>) => void;
  onTranslationStyleChange: (patch: Partial<TrackStyle>) => void;
  onUpdateOverlayStyle: (id: string, patch: Partial<TrackStyle>) => void;
  disabled: boolean;
}

const COLOR_SWATCHES = [
  '#ffffff',
  '#fde047',
  '#38bdf8',
  '#fb7185',
  '#4ade80',
  '#fb923c',
  '#c084fc',
  '#09090b',
];

const QUICK_LOOKS = [
  {
    id: 'nastaliq',
    label: 'نستعلیق',
    preview: 'نستعلیق',
    font: 'IranNastaliq' as const,
    style: {
      fontFamily: 'IranNastaliq' as const,
      fontSize: 48,
      fontWeight: 400 as const,
      textColor: '#fef08a',
      boxOpacity: 0,
      textShadow: true,
      textGlow: 16,
    },
  },
  {
    id: 'cinema',
    label: 'سینمایی',
    preview: 'وزیرمتن',
    font: 'Vazirmatn' as const,
    style: {
      ...DEFAULT_ORIGINAL_STYLE,
      fontFamily: 'Vazirmatn' as const,
      fontSize: 40,
      fontWeight: 700 as const,
      textColor: '#ffffff',
      boxOpacity: 55,
      textShadow: true,
      textGlow: 0,
    },
  },
  {
    id: 'insta',
    label: 'اینستا',
    preview: 'ساحل',
    font: 'Sahel' as const,
    style: {
      ...DEFAULT_TRANSLATION_STYLE,
      fontFamily: 'Sahel' as const,
      fontSize: 42,
      fontWeight: 700 as const,
      textColor: '#fde047',
      boxOpacity: 0,
      textShadow: true,
      textGlow: 8,
    },
  },
  {
    id: 'gulzar',
    label: 'گلزار',
    preview: 'گلزار',
    font: 'Gulzar' as const,
    style: {
      fontFamily: 'Gulzar' as const,
      fontSize: 46,
      fontWeight: 400 as const,
      textColor: '#fef08a',
      boxOpacity: 0,
      textShadow: true,
      textGlow: 14,
    },
  },
  {
    id: 'lalezar',
    label: 'پوستری',
    preview: 'لاله‌زار',
    font: 'Lalezar' as const,
    style: {
      fontFamily: 'Lalezar' as const,
      fontSize: 46,
      fontWeight: 400 as const,
      textColor: '#38bdf8',
      boxOpacity: 0,
      textShadow: true,
      textGlow: 10,
    },
  },
  {
    id: 'ruqaa',
    label: 'رقعه',
    preview: 'رقعه',
    font: 'Aref Ruqaa' as const,
    style: {
      fontFamily: 'Aref Ruqaa' as const,
      fontSize: 44,
      fontWeight: 700 as const,
      textColor: '#7dd3fc',
      boxOpacity: 0,
      textShadow: true,
      textGlow: 12,
    },
  },
];

export function SidebarControls({
  section,
  backgroundMode,
  onBackgroundModeChange,
  backgroundInfo,
  backgroundPreviewUrl,
  onBackgroundUpload,
  onBackgroundRemove,
  videoSources,
  videoLayout,
  videoTailRepeat,
  videoError,
  onAddVideoFile,
  onRemoveVideoSource,
  onConvertGifToMp4,
  onVideoTailRepeatChange,
  audioInfo,
  audioDuration,
  currentTime = 0,
  trimRange,
  isTrimOpen = false,
  onToggleTrimOpen,
  onTrimRangeChange,
  onResetTrim,
  onAudioUpload,
  hasOriginalCues = false,
  hasTranslationCues = false,
  originalStyle,
  translationStyle,
  textOverlays,
  selectedOverlayId,
  onSelectOverlay,
  onOriginalStyleChange,
  onTranslationStyleChange,
  onUpdateOverlayStyle,
  disabled,
}: SidebarControlsProps) {
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const [convertingMap, setConvertingMap] = useState<Record<string, number>>({});
  const [audioError, setAudioError] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [localVideoError, setLocalVideoError] = useState<string | null>(null);
  const [fontFilter, setFontFilter] = useState<FontFilter>('calligraphy');
  const [styleTarget, setStyleTarget] = useState<StyleTargetKey>('original');

  // Auto-point Style tab at whatever layer the user actually created/selected
  useEffect(() => {
    if (selectedOverlayId && textOverlays.some((o) => o.id === selectedOverlayId)) {
      setStyleTarget(selectedOverlayId);
      return;
    }
    if (textOverlays.length > 0 && styleTarget !== 'original' && styleTarget !== 'translation') {
      if (!textOverlays.some((o) => o.id === styleTarget)) {
        setStyleTarget(textOverlays[0].id);
      }
      return;
    }
    if (!hasOriginalCues && !hasTranslationCues && textOverlays.length > 0) {
      setStyleTarget(textOverlays[0].id);
    } else if (!hasOriginalCues && hasTranslationCues) {
      setStyleTarget('translation');
    } else if (styleTarget !== 'original' && styleTarget !== 'translation') {
      setStyleTarget('original');
    }
  }, [selectedOverlayId, textOverlays, hasOriginalCues, hasTranslationCues, styleTarget]);

  const handleConvertClick = async (sourceId: string) => {
    setConvertingMap((prev) => ({ ...prev, [sourceId]: 0 }));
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

  if (section === 'media') {
    const hasCustomTrim = Boolean(
      trimRange &&
        audioDuration > 0 &&
        (trimRange.start > 0.05 || (trimRange.end > 0 && trimRange.end < audioDuration - 0.05)),
    );
    const hasRealAudio = Boolean(audioInfo && !audioInfo.isDemo && audioDuration > 0);
    const hasRealImage = Boolean(backgroundInfo && !backgroundInfo.isDemo);
    const displayVideoError = localVideoError || videoError;

    return (
      <div className="studio-scroll flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-3.5 sm:p-4">
        {/* Card 1: Audio Song */}
        <section className="space-y-2.5 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3.5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold text-white">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-amber-400/20 text-xs font-bold text-amber-300">
                ۱
              </span>
              آهنگ
            </h2>
            {hasRealAudio && (
              <span dir="ltr" className="font-latin-mono rounded-lg bg-white/[0.07] px-2 py-0.5 text-[11px] text-amber-200">
                {formatTimeDisplay(audioDuration)}
              </span>
            )}
          </div>

          <input
            ref={audioInputRef}
            type="file"
            accept={AUDIO_ACCEPT}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                if (!isAllowedAudioFile(file)) {
                  setAudioError('فقط فایل صوتی (MP3, WAV, M4A, AAC, OGG, FLAC) مجاز است.');
                } else {
                  setAudioError(null);
                  onAudioUpload(file);
                }
              }
              e.target.value = '';
            }}
          />

          <button
            type="button"
            disabled={disabled}
            onClick={() => audioInputRef.current?.click()}
            className={`flex min-h-[58px] w-full items-center gap-3 rounded-2xl border p-3 text-right transition active:scale-[0.99] disabled:opacity-50 ${
              hasRealAudio
                ? 'border-amber-400/35 bg-amber-500/[0.07]'
                : 'border-dashed border-amber-400/45 bg-amber-500/[0.04] hover:bg-amber-500/[0.08]'
            }`}
          >
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-400/20 text-amber-300">
              <Music className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-white">
                {hasRealAudio ? audioInfo?.name : 'انتخاب آهنگ'}
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-400">
                {hasRealAudio ? (
                  'برای تغییر بزنید'
                ) : (
                  <span dir="ltr" className="font-latin-mono inline-block text-[10px]">
                    MP3 • WAV • M4A • AAC • OGG • FLAC
                  </span>
                )}
              </div>
            </div>
            <Upload className="h-4 w-4 shrink-0 text-amber-300/80" />
          </button>

          {audioError && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{audioError}</span>
            </div>
          )}

          {/* Clean Song Trim Range (shown once a real song is selected) */}
          {hasRealAudio && trimRange && onTrimRangeChange && onToggleTrimOpen && (
            <div className="space-y-2">
              <button
                type="button"
                disabled={disabled}
                onClick={onToggleTrimOpen}
                aria-expanded={isTrimOpen}
                className={`flex min-h-[42px] w-full items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  isTrimOpen || hasCustomTrim
                    ? 'border-amber-400/45 bg-amber-500/12 text-amber-200'
                    : 'border-white/[0.07] bg-black/30 text-zinc-300 hover:bg-white/[0.05]'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Scissors className="h-3.5 w-3.5" />
                  برش آهنگ
                </span>
                <span dir="ltr" className="font-latin-mono inline-flex items-center gap-1 text-[11px] font-normal text-zinc-300">
                  <span>{formatTimeDisplay(trimRange.start)}</span>
                  <span>→</span>
                  <span>{formatTimeDisplay(trimRange.end > 0 ? trimRange.end : audioDuration)}</span>
                </span>
              </button>

              {isTrimOpen && (
                <div className="space-y-3 rounded-xl border border-amber-400/20 bg-black/30 p-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-300">شروع</span>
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
                          className="min-h-[30px] rounded-lg bg-white/10 px-2.5 text-[11px] font-medium text-zinc-100 hover:bg-amber-400 hover:text-zinc-950"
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

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-300">پایان</span>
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
                          className="min-h-[30px] rounded-lg bg-white/10 px-2.5 text-[11px] font-medium text-zinc-100 hover:bg-amber-400 hover:text-zinc-950"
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

                  {onResetTrim && hasCustomTrim && (
                    <button
                      type="button"
                      onClick={onResetTrim}
                      className="min-h-[36px] w-full rounded-xl bg-white/[0.07] text-xs font-medium text-zinc-200 hover:bg-white/12"
                    >
                      برگشت به کل آهنگ
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Card 2: Video or Photo */}
        <section className="space-y-3 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold text-white">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-sky-400/20 text-xs font-bold text-sky-300">
                ۲
              </span>
              عکس یا ویدیو
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/40 p-1">
            <button
              type="button"
              disabled={disabled}
              aria-pressed={backgroundMode === 'video'}
              onClick={() => {
                setImageError(null);
                onBackgroundModeChange('video');
              }}
              className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition ${
                backgroundMode === 'video'
                  ? 'bg-sky-500 text-zinc-950'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Film className="h-4 w-4" />
              ویدیو / GIF
            </button>
            <button
              type="button"
              disabled={disabled}
              aria-pressed={backgroundMode === 'image'}
              onClick={() => {
                setLocalVideoError(null);
                onBackgroundModeChange('image');
              }}
              className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition ${
                backgroundMode === 'image'
                  ? 'bg-white text-zinc-950'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <ImageIcon className="h-4 w-4" />
              عکس
            </button>
          </div>

          <input
            ref={imageInputRef}
            type="file"
            accept={IMAGE_ACCEPT}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                if (!isAllowedImageFile(file)) {
                  setImageError('فقط عکس با فرمت JPG، PNG یا WebP مجاز است.');
                } else {
                  setImageError(null);
                  onBackgroundUpload(file);
                }
              }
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
              if (file) {
                if (!isVideoOrAnimatedSync(file)) {
                  setLocalVideoError('فقط فایل ویدیو (MP4, MOV, WebM, MKV...) یا GIF مجاز است.');
                } else {
                  setLocalVideoError(null);
                  onAddVideoFile(file);
                }
              }
              e.target.value = '';
            }}
          />

          {backgroundMode === 'video' ? (
            <div className="space-y-3">
              <button
                type="button"
                disabled={disabled}
                onClick={() => videoInputRef.current?.click()}
                className={`flex min-h-[58px] w-full items-center gap-3 rounded-2xl border p-3 text-right transition active:scale-[0.99] disabled:opacity-50 ${
                  videoSources.length > 0
                    ? 'border-sky-400/35 bg-sky-500/[0.06]'
                    : 'border-dashed border-sky-400/45 bg-sky-500/[0.04] hover:bg-sky-500/[0.08]'
                }`}
              >
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-400/20 text-sky-300">
                  {videoSources.length > 0 ? <Plus className="h-5 w-5" /> : <Film className="h-5 w-5" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-white">
                    {videoSources.length > 0 ? 'افزودن ویدیو یا GIF دیگر' : 'انتخاب ویدیو یا GIF'}
                  </div>
                  <div className="mt-0.5 text-[11px] text-zinc-400">
                    <span dir="ltr" className="font-latin-mono inline-block text-[10px]">
                      MP4 • MOV • WebM • MKV • GIF
                    </span>
                  </div>
                </div>
                <Upload className="h-4 w-4 shrink-0 text-sky-300/80" />
              </button>

              {displayVideoError && (
                <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
                  <span>{displayVideoError}</span>
                </div>
              )}

              {/* Uploaded video list */}
              {videoSources.length > 0 && (
                <div className="space-y-1.5">
                  {videoSources.map((src) => {
                    const isGif = src.mediaKind === 'gif';
                    const convPct = convertingMap[src.id];
                    return (
                      <div
                        key={src.id}
                        className="flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-black/30 p-2"
                      >
                        {isGif ? (
                          <img
                            src={src.url}
                            alt={src.info.name}
                            className="h-10 w-10 shrink-0 rounded-lg object-cover"
                          />
                        ) : (
                          <video
                            src={src.url}
                            muted
                            playsInline
                            preload="metadata"
                            className="h-10 w-10 shrink-0 rounded-lg bg-black object-cover"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-medium text-zinc-100">
                            {src.info.name}
                          </div>
                          <div dir="ltr" className="font-latin-mono text-left text-[10px] text-zinc-400">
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
                            className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg bg-purple-500/25 px-2 text-[11px] font-semibold text-purple-200"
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
                          onClick={() => onRemoveVideoSource(src.id)}
                          aria-label="حذف ویدیو"
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-zinc-400 hover:bg-rose-500/15 hover:text-rose-300"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Simple Seamless Repeat Switch */}
              {videoSources.length > 0 && videoLayout.items.length > 0 && (
                <div className="space-y-2 rounded-xl border border-white/[0.07] bg-black/30 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-200">پخش روی کل آهنگ</span>
                    <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                      بدون پرش
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { key: 'loop', label: 'تکرار نرم', Icon: Repeat },
                        { key: 'pingpong', label: 'بومرنگ', Icon: ArrowLeftRight },
                        { key: 'hold', label: 'یک بار', Icon: PauseCircle },
                      ] as const
                    ).map(({ key, label, Icon }) => (
                      <button
                        key={key}
                        type="button"
                        disabled={disabled}
                        onClick={() => onVideoTailRepeatChange(key)}
                        className={`flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-xl border text-[11px] font-semibold transition ${
                          videoTailRepeat === key
                            ? 'border-sky-400 bg-sky-500 text-zinc-950'
                            : 'border-white/[0.08] bg-white/[0.03] text-zinc-300 hover:bg-white/[0.06]'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => imageInputRef.current?.click()}
                  className={`flex min-h-[58px] flex-1 items-center gap-3 rounded-2xl border p-3 text-right transition active:scale-[0.99] disabled:opacity-50 ${
                    hasRealImage
                      ? 'border-sky-400/35 bg-sky-500/[0.06]'
                      : 'border-dashed border-sky-400/45 bg-sky-500/[0.04] hover:bg-sky-500/[0.08]'
                  }`}
                >
                  {backgroundPreviewUrl && hasRealImage ? (
                    <img
                      src={backgroundPreviewUrl}
                      alt="عکس انتخاب‌شده"
                      className="h-11 w-11 shrink-0 rounded-xl object-cover ring-1 ring-white/15"
                    />
                  ) : (
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-400/20 text-sky-300">
                      <ImageIcon className="h-5 w-5" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-white">
                      {hasRealImage ? backgroundInfo?.name : 'انتخاب عکس'}
                    </div>
                    <div className="mt-0.5 text-[11px] text-zinc-400">
                      {hasRealImage ? (
                        'برای تغییر بزنید'
                      ) : (
                        <span dir="ltr" className="font-latin-mono inline-block text-[10px]">
                          JPG • PNG • WebP
                        </span>
                      )}
                    </div>
                  </div>
                  <Upload className="h-4 w-4 shrink-0 text-sky-300/80" />
                </button>

                {hasRealImage && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={onBackgroundRemove}
                    aria-label="حذف عکس"
                    className="flex h-[58px] w-12 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03] text-zinc-400 hover:bg-rose-500/15 hover:text-rose-300"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>

              {imageError && (
                <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
                  <span>{imageError}</span>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    );
  }

  // Ultra-Simple, One-Glance Instagram-Style Font & Look Editor
  const activeOverlay = textOverlays.find((o) => o.id === styleTarget) ?? null;
  const activeStyle: TrackStyle = activeOverlay
    ? activeOverlay.style
    : styleTarget === 'translation'
      ? translationStyle
      : originalStyle;

  const applyPatch = (patch: Partial<TrackStyle>) => {
    if (activeOverlay) {
      onUpdateOverlayStyle(activeOverlay.id, patch);
    } else if (styleTarget === 'translation') {
      onTranslationStyleChange(patch);
    } else {
      onOriginalStyleChange(patch);
    }
  };

  const filteredFonts =
    fontFilter === 'all'
      ? FONT_OPTIONS
      : fontFilter === 'calligraphy'
        ? FONT_OPTIONS.filter((f) => f.isCalligraphy)
        : FONT_OPTIONS.filter((f) => f.category === fontFilter);

  const boxMode =
    activeStyle.boxOpacity <= 5 ? 'none' : activeStyle.boxOpacity <= 65 ? 'glass' : 'solid';

  const targets: { key: StyleTargetKey; label: string; dot: string }[] = [
    ...textOverlays.map((ov, idx) => ({
      key: ov.id,
      label: ov.text.trim() ? ov.text.trim().slice(0, 12) : `متن #${idx + 1}`,
      dot: 'bg-sky-400',
    })),
    { key: 'original', label: 'زیرنویس اصلی', dot: 'bg-white' },
    { key: 'translation', label: 'ترجمه', dot: 'bg-amber-400' },
  ];

  return (
    <div className="studio-scroll flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-3.5 sm:p-4">
      {/* 1. Which text to style? */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {targets.map((t) => {
          const isSelected = styleTarget === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setStyleTarget(t.key);
                if (t.key !== 'original' && t.key !== 'translation') {
                  onSelectOverlay?.(t.key);
                }
              }}
              className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition ${
                isSelected
                  ? 'border-sky-400 bg-sky-500/20 text-white'
                  : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${t.dot}`} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* 2. One-Tap Ready Looks */}
      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5">
        {QUICK_LOOKS.map((look) => (
          <button
            key={look.id}
            type="button"
            disabled={disabled}
            onClick={() => applyPatch(look.style)}
            className="flex min-h-[54px] min-w-[78px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-1.5 transition hover:border-sky-400/50 active:scale-[0.97]"
          >
            <span
              className="text-base leading-tight"
              style={{
                fontFamily: `"${look.font}", "Vazirmatn", sans-serif`,
                color: look.style.textColor,
              }}
            >
              {look.preview}
            </span>
            <span className="text-[10px] text-zinc-400">{look.label}</span>
          </button>
        ))}
      </div>

      {/* 3. Direct Visual Font Picker (no dropdown hiding!) */}
      <section className="space-y-2 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3">
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-black/40 p-1">
          {(
            [
              { id: 'calligraphy', label: 'نستعلیق' },
              { id: 'persian', label: 'فارسی' },
              { id: 'latin', label: 'انگلیسی' },
              { id: 'all', label: 'همه' },
            ] as { id: FontFilter; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFontFilter(tab.id)}
              className={`min-h-[34px] rounded-lg text-[11px] font-semibold transition ${
                fontFilter === tab.id
                  ? 'bg-sky-500 text-zinc-950'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="studio-scroll grid max-h-[176px] grid-cols-2 gap-1.5 overflow-y-auto pl-0.5">
          {filteredFonts.map((opt) => {
            const selected = opt.value === activeStyle.fontFamily;
            const isPersian = opt.category === 'persian';
            const isTall =
              opt.value === 'IranNastaliq' ||
              opt.value === 'Noto Nastaliq Urdu' ||
              opt.value === 'Gulzar';
            return (
              <button
                key={opt.value}
                type="button"
                disabled={disabled}
                onClick={() =>
                  applyPatch({
                    fontFamily: opt.value,
                    fontWeight: opt.weights.includes(activeStyle.fontWeight)
                      ? activeStyle.fontWeight
                      : opt.weights[0],
                    italic: opt.supportsItalic ? activeStyle.italic : false,
                  })
                }
                className={`relative flex min-h-[54px] flex-col items-center justify-center rounded-xl border px-2 py-1.5 text-center transition active:scale-[0.98] ${
                  selected
                    ? 'border-sky-400 bg-sky-500/15 text-white ring-1 ring-sky-400/40'
                    : 'border-white/[0.06] bg-black/30 text-zinc-200 hover:border-white/20'
                }`}
              >
                {selected && (
                  <Check className="absolute top-1.5 left-1.5 h-3.5 w-3.5 text-sky-400" />
                )}
                <span
                  dir={isPersian ? 'rtl' : 'ltr'}
                  className={`max-w-full truncate ${
                    isTall ? 'py-1 text-lg leading-[1.8]' : 'text-sm leading-snug'
                  }`}
                  style={{
                    fontFamily: `"${opt.value}", ${
                      isPersian ? '"Vazirmatn", sans-serif' : '"Inter", sans-serif'
                    }`,
                  }}
                >
                  {isPersian ? 'زیبایی متن' : 'Music Lyric'}
                </span>
                <span className="max-w-full truncate text-[10px] text-zinc-400">
                  {opt.persianName}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Size Slider + Colors + Box Style */}
      <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3.5">
        {/* Size */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-zinc-200">اندازه</span>
            <span dir="ltr" className="font-latin-mono text-sky-300">
              {activeStyle.fontSize}
            </span>
          </div>
          <div className="flex items-center gap-2.5" dir="ltr">
            <span className="text-xs text-zinc-500">آ</span>
            <input
              type="range"
              min={22}
              max={100}
              value={activeStyle.fontSize}
              disabled={disabled}
              onChange={(e) => applyPatch({ fontSize: Number(e.target.value) })}
              aria-label="اندازه متن"
              className="studio-slider flex-1"
            />
            <span className="text-lg font-bold text-zinc-300">آ</span>
          </div>
        </div>

        {/* Color Swatches */}
        <div className="space-y-2">
          <span className="block text-xs font-semibold text-zinc-200">رنگ</span>
          <div className="flex flex-wrap items-center gap-2">
            {COLOR_SWATCHES.map((hex) => {
              const isSelected = activeStyle.textColor.toLowerCase() === hex.toLowerCase();
              return (
                <button
                  key={hex}
                  type="button"
                  disabled={disabled}
                  aria-label={`رنگ ${hex}`}
                  onClick={() => applyPatch({ textColor: hex })}
                  style={{ backgroundColor: hex }}
                  className={`flex h-9 w-9 items-center justify-center rounded-full border-2 transition active:scale-95 ${
                    isSelected
                      ? 'scale-110 border-sky-400 ring-2 ring-sky-400/40'
                      : 'border-white/20'
                  }`}
                >
                  {isSelected && (
                    <Check
                      className={`h-4 w-4 ${hex === '#09090b' ? 'text-white' : 'text-zinc-950'}`}
                    />
                  )}
                </button>
              );
            })}
            <label
              aria-label="رنگ دلخواه"
              className="relative flex h-9 w-9 cursor-pointer items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-white/30 bg-[conic-gradient(#f43f5e,#facc15,#4ade80,#38bdf8,#c084fc,#f43f5e)] transition active:scale-95"
            >
              <input
                type="color"
                value={activeStyle.textColor}
                disabled={disabled}
                onChange={(e) => applyPatch({ textColor: e.target.value })}
                className="absolute inset-0 cursor-pointer opacity-0"
              />
              <Plus className="h-4 w-4 text-white drop-shadow" />
            </label>
          </div>
        </div>

        {/* Box & Shadow 1-Tap Pills */}
        <div className="space-y-2">
          <span className="block text-xs font-semibold text-zinc-200">کادر پشت متن</span>
          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              disabled={disabled}
              onClick={() => applyPatch({ boxOpacity: 0 })}
              className={`min-h-[40px] rounded-xl border text-[11px] font-semibold transition ${
                boxMode === 'none'
                  ? 'border-sky-400 bg-sky-500 text-zinc-950'
                  : 'border-white/10 bg-black/30 text-zinc-300'
              }`}
            >
              بدون
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => applyPatch({ boxOpacity: 50, boxColor: '#09090b' })}
              className={`min-h-[40px] rounded-xl border text-[11px] font-semibold transition ${
                boxMode === 'glass'
                  ? 'border-sky-400 bg-sky-500 text-zinc-950'
                  : 'border-white/10 bg-black/30 text-zinc-300'
              }`}
            >
              شیشه‌ای
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => applyPatch({ boxOpacity: 85, boxColor: '#09090b' })}
              className={`min-h-[40px] rounded-xl border text-[11px] font-semibold transition ${
                boxMode === 'solid'
                  ? 'border-sky-400 bg-sky-500 text-zinc-950'
                  : 'border-white/10 bg-black/30 text-zinc-300'
              }`}
            >
              مشکی
            </button>
            <button
              type="button"
              disabled={disabled}
              aria-pressed={activeStyle.textShadow}
              onClick={() => applyPatch({ textShadow: !activeStyle.textShadow })}
              className={`min-h-[40px] rounded-xl border text-[11px] font-semibold transition ${
                activeStyle.textShadow
                  ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                  : 'border-white/10 bg-black/30 text-zinc-400'
              }`}
            >
              سایه
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
