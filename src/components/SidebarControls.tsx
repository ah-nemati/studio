import { useRef } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  AudioWaveform,
  ChevronRight,
  Film,
  Image as ImageIcon,
  Music,
  Palette,
  PauseCircle,
  Repeat,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  BackgroundConfig,
  BackgroundMediaType,
  FontFamilyOption,
  MediaFileInfo,
  MediaFitMode,
  TrackStyle,
  VideoBackgroundConfig,
  VideoLoopMode,
} from '../types/studio';
import {
  DEFAULT_ORIGINAL_STYLE,
  DEFAULT_TRANSLATION_STYLE,
  FONT_OPTIONS,
} from '../types/studio';
import { formatTimeDisplay } from '../utils/subtitleParser';
import {
  getMaxCrossfadeForDuration,
  getVideoLoopStats,
  MIN_VIDEO_CLIP_SECONDS,
  resolveVideoBounds,
} from '../utils/videoTimeline';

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
  videoInfo: MediaFileInfo | null;
  videoPreviewUrl: string | null;
  videoDuration: number;
  videoError: string | null;
  videoConfig: VideoBackgroundConfig;
  onVideoUpload: (file: File) => void;
  onVideoRemove: () => void;
  onVideoConfigChange: (patch: Partial<VideoBackgroundConfig>) => void;
  audioInfo: MediaFileInfo | null;
  audioDuration: number;
  onAudioUpload: (file: File) => void;
  onLoadDemoProject: () => void;
  originalStyle: TrackStyle;
  translationStyle: TrackStyle;
  onOriginalStyleChange: (patch: Partial<TrackStyle>) => void;
  onTranslationStyleChange: (patch: Partial<TrackStyle>) => void;
  onResetPositions: () => void;
  onNextStep?: () => void;
  disabled: boolean;
}

interface StylePreset {
  id: string;
  label: string;
  original: Partial<TrackStyle>;
  translation: Partial<TrackStyle>;
}

const STYLE_PRESETS: StylePreset[] = [
  {
    id: 'cinema',
    label: 'Cinema Pill',
    original: DEFAULT_ORIGINAL_STYLE,
    translation: DEFAULT_TRANSLATION_STYLE,
  },
  {
    id: 'minimal',
    label: 'Clean Outline',
    original: {
      fontFamily: 'Montserrat',
      fontSize: 56,
      fontWeight: 700,
      textColor: '#ffffff',
      textShadow: true,
      boxOpacity: 0,
      paddingX: 24,
      paddingY: 12,
      borderRadius: 12,
    },
    translation: {
      fontFamily: 'Vazirmatn',
      fontSize: 50,
      fontWeight: 700,
      textColor: '#e2e8f0',
      textShadow: true,
      boxOpacity: 0,
      paddingX: 24,
      paddingY: 12,
      borderRadius: 12,
    },
  },
  {
    id: 'editorial',
    label: 'Editorial Serif',
    original: {
      fontFamily: 'Playfair Display',
      fontSize: 54,
      fontWeight: 600,
      textColor: '#f8fafc',
      textShadow: true,
      boxColor: '#0f172a',
      boxOpacity: 74,
      paddingX: 40,
      paddingY: 18,
      borderRadius: 24,
    },
    translation: {
      fontFamily: 'Vazirmatn',
      fontSize: 46,
      fontWeight: 600,
      textColor: '#7dd3fc',
      textShadow: true,
      boxColor: '#0f172a',
      boxOpacity: 74,
      paddingX: 40,
      paddingY: 18,
      borderRadius: 24,
    },
  },
];

interface ToggleRowProps {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

function ToggleRow({ label, checked, disabled, onChange }: ToggleRowProps) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-1">
      <span className="text-xs font-medium text-zinc-200">{label}</span>
      <span className="relative inline-flex shrink-0 items-center">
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

interface SliderRowProps {
  label: string;
  valueLabel: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  disabled?: boolean;
  onChange: (value: number) => void;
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
}: SliderRowProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-zinc-400">{label}</span>
        <span className="font-mono text-[11px] tabular-nums text-zinc-300">{valueLabel}</span>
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
      />
    </div>
  );
}

interface StyleFieldsProps {
  style: TrackStyle;
  onChange: (patch: Partial<TrackStyle>) => void;
  disabled: boolean;
}

function TrackStyleFields({ style, onChange, disabled }: StyleFieldsProps) {
  return (
    <div className="space-y-4 border-t border-white/[0.06] px-4 py-4">
      {/* Font & Weight */}
      <div className="grid grid-cols-5 gap-2">
        <label className="col-span-3 space-y-1 text-xs text-zinc-400">
          <span>Font</span>
          <select
            value={style.fontFamily}
            disabled={disabled}
            onChange={(e) => onChange({ fontFamily: e.target.value as FontFamilyOption })}
            className="w-full rounded-xl border border-white/10 bg-[#0b0c10] px-2.5 py-2 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
          >
            {FONT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label className="col-span-2 space-y-1 text-xs text-zinc-400">
          <span>Weight</span>
          <select
            value={style.fontWeight}
            disabled={disabled}
            onChange={(e) => onChange({ fontWeight: Number(e.target.value) as 400 | 600 | 700 })}
            className="w-full rounded-xl border border-white/10 bg-[#0b0c10] px-2.5 py-2 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
          >
            <option value={400}>Regular</option>
            <option value={600}>SemiBold</option>
            <option value={700}>Bold</option>
          </select>
        </label>
      </div>

      {/* Size & Colors */}
      <SliderRow
        label="Text Size"
        valueLabel={`${style.fontSize}px`}
        value={style.fontSize}
        min={24}
        max={110}
        disabled={disabled}
        onChange={(fontSize) => onChange({ fontSize })}
      />

      <div className="grid grid-cols-2 gap-2.5">
        <label className="space-y-1 text-xs text-zinc-400">
          <span>Text Color</span>
          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0b0c10] px-2.5 py-1.5">
            <input
              type="color"
              value={style.textColor}
              disabled={disabled}
              onChange={(e) => onChange({ textColor: e.target.value })}
              className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
            />
            <span className="font-mono text-[11px] uppercase text-zinc-300">{style.textColor}</span>
          </div>
        </label>

        <label className="space-y-1 text-xs text-zinc-400">
          <span>Box Color</span>
          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0b0c10] px-2.5 py-1.5">
            <input
              type="color"
              value={style.boxColor}
              disabled={disabled}
              onChange={(e) => onChange({ boxColor: e.target.value })}
              className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
            />
            <span className="font-mono text-[11px] uppercase text-zinc-300">{style.boxColor}</span>
          </div>
        </label>
      </div>

      <ToggleRow
        label="Text Shadow & Outline"
        checked={style.textShadow}
        disabled={disabled}
        onChange={(textShadow) => onChange({ textShadow })}
      />

      {/* Background Box Sliders */}
      <div className="space-y-3 border-t border-white/[0.06] pt-3">
        <SliderRow
          label="Box Opacity"
          valueLabel={`${style.boxOpacity}%`}
          value={style.boxOpacity}
          min={0}
          max={100}
          disabled={disabled}
          onChange={(boxOpacity) => onChange({ boxOpacity })}
        />

        <div className="grid grid-cols-2 gap-3">
          <SliderRow
            label="Horizontal Pad"
            valueLabel={`${style.paddingX}px`}
            value={style.paddingX}
            min={0}
            max={80}
            disabled={disabled}
            onChange={(paddingX) => onChange({ paddingX })}
          />
          <SliderRow
            label="Vertical Pad"
            valueLabel={`${style.paddingY}px`}
            value={style.paddingY}
            min={0}
            max={50}
            disabled={disabled}
            onChange={(paddingY) => onChange({ paddingY })}
          />
        </div>

        <SliderRow
          label="Corner Radius"
          valueLabel={`${style.borderRadius}px`}
          value={style.borderRadius}
          min={0}
          max={40}
          disabled={disabled}
          onChange={(borderRadius) => onChange({ borderRadius })}
        />
      </div>
    </div>
  );
}

const LOOP_MODE_OPTIONS: {
  key: VideoLoopMode;
  label: string;
  title: string;
  Icon: typeof Repeat;
}[] = [
  {
    key: 'loop',
    label: 'Loop',
    title: 'Repeat clip seamlessly across the entire song',
    Icon: Repeat,
  },
  {
    key: 'pingpong',
    label: 'Boomerang',
    title: 'Play forward then reverse to eliminate jump cuts',
    Icon: ArrowLeftRight,
  },
  {
    key: 'hold',
    label: 'Freeze',
    title: 'Play clip once, then hold the last frame',
    Icon: PauseCircle,
  },
];

const SPEED_PRESETS = [0.5, 1, 1.5];

function isVideoFile(file: File): boolean {
  if (file.type.startsWith('video/')) return true;
  return /\.(mp4|webm|mov|m4v|mkv|ogv)$/i.test(file.name);
}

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
  videoInfo,
  videoPreviewUrl,
  videoDuration,
  videoError,
  videoConfig,
  onVideoUpload,
  onVideoRemove,
  onVideoConfigChange,
  audioInfo,
  audioDuration,
  onAudioUpload,
  onLoadDemoProject,
  originalStyle,
  translationStyle,
  onOriginalStyleChange,
  onTranslationStyleChange,
  onResetPositions,
  onNextStep,
  disabled,
}: SidebarControlsProps) {
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  if (section === 'media') {
    const resolvedVideo = resolveVideoBounds(videoDuration, videoConfig);
    const hasCustomVideoTrim =
      videoDuration > 0 &&
      (resolvedVideo.clipStart > 0.05 || resolvedVideo.maxSafeTime - resolvedVideo.clipEnd > 0.08);
    const maxCrossfade = getMaxCrossfadeForDuration(resolvedVideo.clipDuration);
    const loopStats = getVideoLoopStats(audioDuration, videoConfig, videoDuration);
    const maxStartOffset = Math.max(0, audioDuration - 0.5);

    const handleBackgroundFilePicked = (file: File) => {
      if (isVideoFile(file)) {
        onVideoUpload(file);
      } else {
        onBackgroundUpload(file);
      }
    };

    const nudgeVideoTrim = (edge: 'start' | 'end', delta: number) => {
      if (resolvedVideo.maxSafeTime <= MIN_VIDEO_CLIP_SECONDS) return;
      if (edge === 'start') {
        const nextStart = Math.max(
          0,
          Math.min(resolvedVideo.clipEnd - MIN_VIDEO_CLIP_SECONDS, resolvedVideo.clipStart + delta),
        );
        onVideoConfigChange({ trimStart: Number(nextStart.toFixed(1)) });
      } else {
        const nextEnd = Math.min(
          resolvedVideo.maxSafeTime,
          Math.max(resolvedVideo.clipStart + MIN_VIDEO_CLIP_SECONDS, resolvedVideo.clipEnd + delta),
        );
        onVideoConfigChange({ trimEnd: Number(nextEnd.toFixed(1)) });
      }
    };

    const activeMediaLoaded =
      backgroundMode === 'video' ? Boolean(videoInfo) : Boolean(backgroundInfo);

    return (
      <div className="studio-scroll flex flex-1 flex-col gap-5 overflow-y-auto p-5">
        {/* Audio Upload Card */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
              <Music className="h-4 w-4 text-sky-400" />
              Audio Track
            </h2>
            <button
              type="button"
              disabled={disabled}
              onClick={onLoadDemoProject}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-zinc-400 transition hover:bg-white/5 hover:text-sky-300 disabled:opacity-40"
            >
              <Sparkles className="h-3 w-3" />
              Load Demo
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
            className="group flex w-full items-center gap-3.5 rounded-2xl border border-dashed border-white/15 bg-white/[0.025] p-3.5 text-left transition hover:border-sky-400/60 hover:bg-white/[0.045] disabled:opacity-50"
          >
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
              <AudioWaveform className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-zinc-100">
                {audioInfo ? audioInfo.name : 'Choose an audio file'}
              </div>
              <div className="mt-0.5 text-xs text-zinc-400">
                {audioInfo
                  ? `${formatTimeDisplay(audioDuration)} • ${
                      audioInfo.isDemo ? 'Demo track (click to replace)' : 'Click to replace'
                    }`
                  : 'MP3, WAV, M4A, or OGG'}
              </div>
            </div>
          </button>
        </section>

        {/* Background Media Card (Photo or Video Clip) */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
              {backgroundMode === 'video' ? (
                <Film className="h-4 w-4 text-sky-400" />
              ) : (
                <ImageIcon className="h-4 w-4 text-sky-400" />
              )}
              Background
            </h2>

            <div className="flex items-center gap-1.5">
              <div
                role="group"
                aria-label="Background media type"
                className="flex items-center gap-0.5 rounded-lg bg-black/40 p-0.5"
              >
                <button
                  type="button"
                  disabled={disabled}
                  aria-pressed={backgroundMode === 'image'}
                  onClick={() => onBackgroundModeChange('image')}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition disabled:opacity-40 ${
                    backgroundMode === 'image'
                      ? 'bg-white/15 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <ImageIcon className="h-3 w-3" />
                  Photo
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  aria-pressed={backgroundMode === 'video'}
                  onClick={() => onBackgroundModeChange('video')}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition disabled:opacity-40 ${
                    backgroundMode === 'video'
                      ? 'bg-sky-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Film className="h-3 w-3" />
                  Video
                </button>
              </div>

              {activeMediaLoaded && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={backgroundMode === 'video' ? onVideoRemove : onBackgroundRemove}
                  aria-label={backgroundMode === 'video' ? 'Remove background video' : 'Remove background photo'}
                  title="Remove"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/5 hover:text-rose-400 disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <input
            ref={imageInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime,.jpg,.jpeg,.png,.webp,.mp4,.webm,.mov,.m4v"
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
            accept="video/mp4,video/webm,video/quicktime,video/x-m4v,.mp4,.webm,.mov,.m4v,image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleBackgroundFilePicked(file);
              e.target.value = '';
            }}
          />

          {backgroundMode === 'video' ? (
            <>
              <button
                type="button"
                disabled={disabled}
                onClick={() => videoInputRef.current?.click()}
                className="group flex w-full items-center gap-3.5 rounded-2xl border border-dashed border-sky-400/30 bg-sky-500/[0.04] p-3.5 text-left transition hover:border-sky-400/70 hover:bg-sky-500/[0.08] disabled:opacity-50"
              >
                {videoPreviewUrl ? (
                  <video
                    key={videoPreviewUrl}
                    src={videoPreviewUrl}
                    muted
                    playsInline
                    preload="metadata"
                    className="h-12 w-16 shrink-0 rounded-xl border border-white/10 bg-black object-cover"
                  />
                ) : (
                  <div className="flex h-12 w-16 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
                    <Film className="h-5 w-5" />
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-zinc-100">
                    {videoInfo ? videoInfo.name : 'Choose a short video clip'}
                  </div>
                  <div className="mt-0.5 text-xs text-zinc-400">
                    {videoInfo && videoDuration > 0
                      ? `${formatTimeDisplay(videoDuration, true)}${
                          videoInfo.width && videoInfo.height
                            ? ` • ${videoInfo.width}×${videoInfo.height}`
                            : ''
                        } • Click to replace`
                      : 'MP4, WebM, or MOV — loops over your song'}
                  </div>
                </div>
              </button>

              {videoError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                  <span>{videoError}</span>
                </div>
              )}

              {/* Video Clip Editor Panel */}
              {videoInfo && videoDuration > 0 && (
                <div className="space-y-4 rounded-2xl border border-sky-400/20 bg-sky-500/[0.03] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-zinc-200">Video Clip Edit</h3>
                    <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                      {loopStats.summaryLabel}
                    </span>
                  </div>

                  {/* Loop / Boomerang / Freeze Mode */}
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-medium text-zinc-400">Repeat Mode</span>
                    <div className="grid grid-cols-3 gap-1 rounded-xl bg-black/40 p-1">
                      {LOOP_MODE_OPTIONS.map(({ key, label, title, Icon }) => {
                        const active = videoConfig.loopMode === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            disabled={disabled}
                            title={title}
                            aria-pressed={active}
                            onClick={() => onVideoConfigChange({ loopMode: key })}
                            className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold transition disabled:opacity-40 ${
                              active
                                ? 'bg-sky-500 text-zinc-950 shadow-sm'
                                : 'text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            <Icon className="h-3 w-3" />
                            <span>{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Video Clip Trim (In / Out) */}
                  <div className="space-y-2.5 border-t border-white/[0.06] pt-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-300">Clip Trim</span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-sky-300">
                          {resolvedVideo.clipDuration.toFixed(1)}s clip
                        </span>
                        {hasCustomVideoTrim && (
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() =>
                              onVideoConfigChange({
                                trimStart: 0,
                                trimEnd: Number(videoDuration.toFixed(2)),
                              })
                            }
                            className="text-[10px] font-medium text-zinc-400 hover:text-zinc-100 disabled:opacity-40"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-zinc-400">Start</span>
                          <span className="font-mono tabular-nums text-zinc-200">
                            {formatTimeDisplay(resolvedVideo.clipStart, true)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={Math.max(0, resolvedVideo.clipEnd - MIN_VIDEO_CLIP_SECONDS)}
                          step={0.1}
                          value={resolvedVideo.clipStart}
                          disabled={disabled}
                          aria-label="Video clip start time"
                          onChange={(e) =>
                            onVideoConfigChange({ trimStart: Number(e.target.value) })
                          }
                          className="studio-slider w-full"
                        />
                        <div className="flex gap-1">
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => nudgeVideoTrim('start', -0.5)}
                            className="flex-1 rounded-md bg-white/[0.06] py-0.5 font-mono text-[10px] text-zinc-300 hover:bg-white/10 disabled:opacity-40"
                          >
                            -0.5s
                          </button>
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => nudgeVideoTrim('start', 0.5)}
                            className="flex-1 rounded-md bg-white/[0.06] py-0.5 font-mono text-[10px] text-zinc-300 hover:bg-white/10 disabled:opacity-40"
                          >
                            +0.5s
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-zinc-400">End</span>
                          <span className="font-mono tabular-nums text-zinc-200">
                            {formatTimeDisplay(resolvedVideo.clipEnd, true)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={Math.min(
                            resolvedVideo.maxSafeTime,
                            resolvedVideo.clipStart + MIN_VIDEO_CLIP_SECONDS,
                          )}
                          max={Math.max(MIN_VIDEO_CLIP_SECONDS, resolvedVideo.maxSafeTime)}
                          step={0.1}
                          value={resolvedVideo.clipEnd}
                          disabled={disabled}
                          aria-label="Video clip end time"
                          onChange={(e) =>
                            onVideoConfigChange({ trimEnd: Number(e.target.value) })
                          }
                          className="studio-slider w-full"
                        />
                        <div className="flex gap-1">
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => nudgeVideoTrim('end', -0.5)}
                            className="flex-1 rounded-md bg-white/[0.06] py-0.5 font-mono text-[10px] text-zinc-300 hover:bg-white/10 disabled:opacity-40"
                          >
                            -0.5s
                          </button>
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => nudgeVideoTrim('end', 0.5)}
                            className="flex-1 rounded-md bg-white/[0.06] py-0.5 font-mono text-[10px] text-zinc-300 hover:bg-white/10 disabled:opacity-40"
                          >
                            +0.5s
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Speed */}
                  <div className="space-y-2 border-t border-white/[0.06] pt-3">
                    <SliderRow
                      label="Clip Speed"
                      valueLabel={`${videoConfig.playbackRate.toFixed(2)}×`}
                      value={videoConfig.playbackRate}
                      min={0.25}
                      max={2}
                      step={0.05}
                      disabled={disabled}
                      onChange={(playbackRate) => onVideoConfigChange({ playbackRate })}
                    />
                    <div className="grid grid-cols-3 gap-1.5">
                      {SPEED_PRESETS.map((rate) => {
                        const active = Math.abs(videoConfig.playbackRate - rate) < 0.02;
                        return (
                          <button
                            key={rate}
                            type="button"
                            disabled={disabled}
                            onClick={() => onVideoConfigChange({ playbackRate: rate })}
                            className={`rounded-lg py-1 font-mono text-[11px] font-semibold transition disabled:opacity-40 ${
                              active
                                ? 'bg-white/15 text-white'
                                : 'bg-white/[0.04] text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-200'
                            }`}
                          >
                            {rate}×
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Loop Crossfade (for Loop mode) */}
                  {videoConfig.loopMode === 'loop' && maxCrossfade > 0 && (
                    <div className="border-t border-white/[0.06] pt-3">
                      <SliderRow
                        label="Loop Crossfade"
                        valueLabel={
                          videoConfig.crossfade > 0.02
                            ? `${videoConfig.crossfade.toFixed(2)}s`
                            : 'Off'
                        }
                        value={Math.min(videoConfig.crossfade, maxCrossfade)}
                        min={0}
                        max={maxCrossfade}
                        step={0.05}
                        disabled={disabled}
                        onChange={(crossfade) => onVideoConfigChange({ crossfade })}
                      />
                    </div>
                  )}

                  {/* Start Offset on Song Timeline */}
                  {maxStartOffset > 0.5 && (
                    <div className="space-y-1 border-t border-white/[0.06] pt-3">
                      <SliderRow
                        label="Start on Song"
                        valueLabel={
                          videoConfig.startOffset > 0.05
                            ? formatTimeDisplay(videoConfig.startOffset, true)
                            : '00:00 (Start)'
                        }
                        value={Math.min(videoConfig.startOffset, maxStartOffset)}
                        min={0}
                        max={maxStartOffset}
                        step={0.5}
                        disabled={disabled}
                        onChange={(startOffset) => onVideoConfigChange({ startOffset })}
                      />
                      {videoConfig.startOffset > 0.05 && (
                        <p className="text-[10px] text-zinc-500">
                          Holds first frame until {formatTimeDisplay(videoConfig.startOffset, true)}.
                        </p>
                      )}
                    </div>
                  )}

                  <p className="border-t border-white/[0.06] pt-2.5 text-[10px] text-zinc-500">
                    Clip&apos;s original audio is muted automatically so your song stays clean.
                  </p>
                </div>
              )}
            </>
          ) : (
            <button
              type="button"
              disabled={disabled}
              onClick={() => imageInputRef.current?.click()}
              className="group flex w-full items-center gap-3.5 rounded-2xl border border-dashed border-white/15 bg-white/[0.025] p-3.5 text-left transition hover:border-sky-400/60 hover:bg-white/[0.045] disabled:opacity-50"
            >
              {backgroundPreviewUrl ? (
                <img
                  src={backgroundPreviewUrl}
                  alt="Background preview"
                  className="h-12 w-16 shrink-0 rounded-xl border border-white/10 object-cover"
                />
              ) : (
                <div className="flex h-12 w-16 shrink-0 items-center justify-center rounded-xl bg-white/5 text-zinc-400 group-hover:text-sky-400">
                  <Upload className="h-5 w-5" />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-zinc-100">
                  {backgroundInfo ? backgroundInfo.name : 'Choose a photo or video'}
                </div>
                <div className="mt-0.5 text-xs text-zinc-400">
                  {backgroundInfo?.isDemo
                    ? 'Demo artwork (click to replace)'
                    : 'JPG, PNG, WebP — or MP4/WebM'}
                </div>
              </div>
            </button>
          )}
        </section>

        {/* Clean Visual Adjustments */}
        <section className="space-y-4 rounded-2xl border border-white/[0.06] bg-white/[0.025] p-4">
          <h3 className="text-xs font-semibold text-zinc-300">Background &amp; Motion</h3>

          {/* Framing: Cover vs Contain (Blur BG) */}
          <div className="space-y-1.5">
            <span className="text-xs text-zinc-400">Framing</span>
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/40 p-1">
              {([
                { key: 'cover', label: 'Fill (Cover)' },
                { key: 'contain', label: 'Fit (Blur BG)' },
              ] as { key: MediaFitMode; label: string }[]).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  disabled={disabled}
                  aria-pressed={backgroundConfig.fit === opt.key}
                  onClick={() => onBackgroundConfigChange({ fit: opt.key })}
                  className={`rounded-lg py-1.5 text-[11px] font-semibold transition disabled:opacity-40 ${
                    backgroundConfig.fit === opt.key
                      ? 'bg-white/15 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <SliderRow
            label="Overlay Darkness"
            valueLabel={`${backgroundConfig.dim}%`}
            value={backgroundConfig.dim}
            min={0}
            max={85}
            disabled={disabled}
            onChange={(dim) => onBackgroundConfigChange({ dim })}
          />

          <SliderRow
            label="Gaussian Blur"
            valueLabel={`${backgroundConfig.blur}px`}
            value={backgroundConfig.blur}
            min={0}
            max={20}
            disabled={disabled}
            onChange={(blur) => onBackgroundConfigChange({ blur })}
          />

          <div className="space-y-2 border-t border-white/[0.06] pt-3">
            <ToggleRow
              label="Slow Ken Burns Zoom"
              checked={backgroundConfig.kenBurns}
              disabled={disabled}
              onChange={(kenBurns) => onBackgroundConfigChange({ kenBurns })}
            />
            <ToggleRow
              label="Audio Spectrum Visualizer"
              checked={backgroundConfig.showVisualizer}
              disabled={disabled}
              onChange={(showVisualizer) => onBackgroundConfigChange({ showVisualizer })}
            />
          </div>
        </section>

        {onNextStep && (
          <div className="mt-auto pt-2">
            <button
              type="button"
              onClick={onNextStep}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-4 py-2.5 text-xs font-semibold text-zinc-200 transition hover:bg-white/[0.1]"
            >
              Next: Add Lyrics
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    );
  }

  // Style Section
  return (
    <div className="studio-scroll flex flex-1 flex-col gap-4 overflow-y-auto p-5">
      {/* Quick 1-Click Presets */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-xs font-semibold text-zinc-300">
            <Palette className="h-3.5 w-3.5 text-sky-400" />
            Quick Style Presets
          </h2>
          <button
            type="button"
            disabled={disabled}
            onClick={onResetPositions}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-zinc-400 transition hover:bg-white/5 hover:text-zinc-100 disabled:opacity-40"
          >
            <RotateCcw className="h-3 w-3" />
            Reset Positions
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {STYLE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              disabled={disabled}
              onClick={() => {
                onOriginalStyleChange(preset.original);
                onTranslationStyleChange(preset.translation);
              }}
              className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-2.5 py-2 text-xs font-medium text-zinc-300 transition hover:border-sky-400/50 hover:bg-sky-500/10 hover:text-white disabled:opacity-40"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </section>

      {/* Independent Collapsible Panel: Track 1 Original Lyrics */}
      <details
        open
        className="studio-accordion overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.025]"
      >
        <summary className="flex items-center justify-between gap-2 px-4 py-3.5 text-xs font-semibold text-zinc-100 transition hover:bg-white/[0.03]">
          <span className="flex items-center gap-2.5">
            <ChevronRight className="accordion-chevron h-4 w-4 text-sky-400" />
            <span className="h-2 w-2 rounded-full bg-sky-400" />
            <span>Original Lyrics</span>
          </span>
          <span className="font-mono text-[11px] font-normal text-zinc-400">
            {originalStyle.fontFamily} • {originalStyle.fontSize}px
          </span>
        </summary>

        <TrackStyleFields
          style={originalStyle}
          onChange={onOriginalStyleChange}
          disabled={disabled}
        />
      </details>

      {/* Independent Collapsible Panel: Track 2 Persian Translation */}
      <details className="studio-accordion overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.025]">
        <summary className="flex items-center justify-between gap-2 px-4 py-3.5 text-xs font-semibold text-zinc-100 transition hover:bg-white/[0.03]">
          <span className="flex items-center gap-2.5">
            <ChevronRight className="accordion-chevron h-4 w-4 text-amber-400" />
            <span className="h-2 w-2 rounded-full bg-amber-400" />
            <span>Persian Translation</span>
          </span>
          <span className="font-mono text-[11px] font-normal text-zinc-400">
            {translationStyle.fontFamily} • {translationStyle.fontSize}px
          </span>
        </summary>

        <TrackStyleFields
          style={translationStyle}
          onChange={onTranslationStyleChange}
          disabled={disabled}
        />
      </details>
    </div>
  );
}
