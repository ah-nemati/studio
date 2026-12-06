import { useRef } from 'react';
import {
  AudioWaveform,
  ChevronRight,
  Image as ImageIcon,
  Monitor,
  Music,
  RotateCcw,
  Sliders,
  Smartphone,
  Sparkles,
  Square,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import type {
  AspectRatioKey,
  BackgroundConfig,
  FontFamilyOption,
  MediaFileInfo,
  TrackStyle,
} from '../types/studio';
import { ASPECT_RATIOS, FONT_OPTIONS } from '../types/studio';
import { formatTimeDisplay } from '../utils/subtitleParser';

interface SidebarControlsProps {
  aspectRatio: AspectRatioKey;
  onAspectRatioChange: (ratio: AspectRatioKey) => void;
  backgroundInfo: MediaFileInfo | null;
  backgroundPreviewUrl: string | null;
  backgroundConfig: BackgroundConfig;
  onBackgroundUpload: (file: File) => void;
  onBackgroundRemove: () => void;
  onBackgroundConfigChange: (patch: Partial<BackgroundConfig>) => void;
  audioInfo: MediaFileInfo | null;
  audioDuration: number;
  onAudioUpload: (file: File) => void;
  onLoadDemoProject: () => void;
  originalStyle: TrackStyle;
  translationStyle: TrackStyle;
  onOriginalStyleChange: (patch: Partial<TrackStyle>) => void;
  onTranslationStyleChange: (patch: Partial<TrackStyle>) => void;
  onResetPositions: () => void;
  disabled: boolean;
}

interface ToggleRowProps {
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

function ToggleRow({ label, description, checked, disabled, onChange }: ToggleRowProps) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-3 py-2 transition hover:border-zinc-700/80">
      <span className="min-w-0">
        <span className="block text-xs font-medium text-zinc-200">{label}</span>
        {description && <span className="block text-[11px] text-zinc-500">{description}</span>}
      </span>
      <span className="relative inline-flex shrink-0 items-center">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="peer sr-only"
        />
        <span className="h-5 w-9 rounded-full bg-zinc-700 transition peer-checked:bg-sky-500 peer-focus-visible:ring-2 peer-focus-visible:ring-sky-400 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-zinc-950" />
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
    <div className="space-y-3.5 border-t border-zinc-800/70 px-3.5 py-3.5">
      {/* Font Family */}
      <div className="space-y-1.5">
        <label className="block text-xs text-zinc-400">
          Font Family
          <select
            value={style.fontFamily}
            disabled={disabled}
            onChange={(e) => onChange({ fontFamily: e.target.value as FontFamilyOption })}
            className="mt-1.5 w-full rounded-lg border border-zinc-700/80 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
          >
            {FONT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label} — {opt.hint}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Font Weight */}
      <div className="space-y-1.5">
        <span className="block text-xs text-zinc-400">Font Weight</span>
        <div className="grid grid-cols-3 gap-1.5">
          {([400, 600, 700] as const).map((w) => (
            <button
              key={w}
              type="button"
              disabled={disabled}
              onClick={() => onChange({ fontWeight: w })}
              className={`rounded-lg border py-1 text-xs transition ${
                style.fontWeight === w
                  ? 'border-sky-500/60 bg-sky-500/15 font-semibold text-sky-300'
                  : 'border-zinc-800 bg-zinc-950/70 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
              }`}
            >
              {w === 400 ? 'Regular' : w === 600 ? 'SemiBold' : 'Bold'}
            </button>
          ))}
        </div>
      </div>

      {/* Font Size */}
      <SliderRow
        label="Font Size"
        valueLabel={`${style.fontSize}px`}
        value={style.fontSize}
        min={24}
        max={110}
        disabled={disabled}
        onChange={(fontSize) => onChange({ fontSize })}
      />

      {/* Colors Row */}
      <div className="grid grid-cols-2 gap-2.5">
        <label className="space-y-1 text-xs text-zinc-400">
          <span>Text Color</span>
          <div className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1.5">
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
          <div className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1.5">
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

      {/* Text Shadow / Outline */}
      <ToggleRow
        label="Text Shadow & Outline"
        description="High-contrast drop shadow + crisp edge stroke"
        checked={style.textShadow}
        disabled={disabled}
        onChange={(textShadow) => onChange({ textShadow })}
      />

      {/* Box Opacity */}
      <SliderRow
        label="Box Opacity"
        valueLabel={`${style.boxOpacity}%`}
        value={style.boxOpacity}
        min={0}
        max={100}
        disabled={disabled}
        onChange={(boxOpacity) => onChange({ boxOpacity })}
      />

      {/* Padding X & Y */}
      <div className="grid grid-cols-2 gap-3">
        <SliderRow
          label="Padding X"
          valueLabel={`${style.paddingX}px`}
          value={style.paddingX}
          min={0}
          max={80}
          disabled={disabled}
          onChange={(paddingX) => onChange({ paddingX })}
        />
        <SliderRow
          label="Padding Y"
          valueLabel={`${style.paddingY}px`}
          value={style.paddingY}
          min={0}
          max={50}
          disabled={disabled}
          onChange={(paddingY) => onChange({ paddingY })}
        />
      </div>

      {/* Border Radius */}
      <SliderRow
        label="Border Radius"
        valueLabel={`${style.borderRadius}px`}
        value={style.borderRadius}
        min={0}
        max={40}
        disabled={disabled}
        onChange={(borderRadius) => onChange({ borderRadius })}
      />
    </div>
  );
}

export function SidebarControls({
  aspectRatio,
  onAspectRatioChange,
  backgroundInfo,
  backgroundPreviewUrl,
  backgroundConfig,
  onBackgroundUpload,
  onBackgroundRemove,
  onBackgroundConfigChange,
  audioInfo,
  audioDuration,
  onAudioUpload,
  onLoadDemoProject,
  originalStyle,
  translationStyle,
  onOriginalStyleChange,
  onTranslationStyleChange,
  onResetPositions,
  disabled,
}: SidebarControlsProps) {
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  const ratioIcons: Record<AspectRatioKey, typeof Monitor> = {
    '16:9': Monitor,
    '9:16': Smartphone,
    '1:1': Square,
  };

  return (
    <aside
      aria-label="Media and styling controls"
      className="studio-scroll flex w-full shrink-0 flex-col gap-4 overflow-y-auto border-b border-zinc-800/80 bg-zinc-950/90 p-3.5 lg:w-[325px] lg:border-r lg:border-b-0 xl:w-[348px]"
    >
      {/* 1. Aspect Ratio Switcher */}
      <section className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-3.5">
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-300">
            <Sliders className="h-3.5 w-3.5 text-sky-400" />
            Aspect Ratio
          </h2>
          <span className="font-mono text-[11px] text-zinc-500">
            {ASPECT_RATIOS[aspectRatio].width}×{ASPECT_RATIOS[aspectRatio].height}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {(Object.keys(ASPECT_RATIOS) as AspectRatioKey[]).map((key) => {
            const cfg = ASPECT_RATIOS[key];
            const Icon = ratioIcons[key];
            const active = aspectRatio === key;
            return (
              <button
                key={key}
                type="button"
                disabled={disabled}
                onClick={() => onAspectRatioChange(key)}
                className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-2.5 text-center transition disabled:opacity-50 ${
                  active
                    ? 'border-sky-500/70 bg-sky-500/15 text-sky-300 shadow-inner shadow-sky-500/10'
                    : 'border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="text-xs font-semibold">{cfg.label}</span>
                <span className="text-[10px] leading-tight text-zinc-500">{cfg.platform}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Background Image & Visual Effects */}
      <section className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-3.5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-300">
            <ImageIcon className="h-3.5 w-3.5 text-sky-400" />
            Background Media
          </h2>
          {backgroundInfo && (
            <button
              type="button"
              disabled={disabled}
              onClick={onBackgroundRemove}
              title="Remove background image"
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-zinc-400 transition hover:bg-zinc-800 hover:text-rose-400 disabled:opacity-40"
            >
              <Trash2 className="h-3 w-3" />
              Remove
            </button>
          )}
        </div>

        <input
          ref={imageInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onBackgroundUpload(file);
            e.target.value = '';
          }}
        />

        <button
          type="button"
          disabled={disabled}
          onClick={() => imageInputRef.current?.click()}
          className="group flex w-full items-center gap-3 rounded-xl border border-dashed border-zinc-700/90 bg-zinc-950/60 p-2.5 text-left transition hover:border-sky-500/60 hover:bg-zinc-900/80 disabled:opacity-50"
        >
          {backgroundPreviewUrl ? (
            <img
              src={backgroundPreviewUrl}
              alt="Background preview"
              className="h-11 w-16 shrink-0 rounded-lg border border-zinc-800 object-cover"
            />
          ) : (
            <div className="flex h-11 w-16 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-500 group-hover:text-sky-400">
              <Upload className="h-4 w-4" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-medium text-zinc-200">
              {backgroundInfo ? backgroundInfo.name : 'Upload Background Image'}
            </div>
            <div className="text-[11px] text-zinc-500">
              {backgroundInfo?.isDemo
                ? 'Demo backdrop • Click to replace (JPG/PNG/WebP)'
                : 'JPG, PNG, or WebP'}
            </div>
          </div>
        </button>

        <SliderRow
          label="Dim / Overlay Darkness"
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

        <div className="space-y-2 pt-0.5">
          <ToggleRow
            label="Ken Burns Slow Zoom"
            description="Subtle cinematic drift across the song"
            checked={backgroundConfig.kenBurns}
            disabled={disabled}
            onChange={(kenBurns) => onBackgroundConfigChange({ kenBurns })}
          />

          <ToggleRow
            label="Audio Spectrum Visualizer"
            description="Live Web Audio frequency bars"
            checked={backgroundConfig.showVisualizer}
            disabled={disabled}
            onChange={(showVisualizer) => onBackgroundConfigChange({ showVisualizer })}
          />
        </div>
      </section>

      {/* 3. Audio Track */}
      <section className="space-y-2.5 rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-3.5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-300">
            <Music className="h-3.5 w-3.5 text-sky-400" />
            Audio Track
          </h2>
          <button
            type="button"
            disabled={disabled}
            onClick={onLoadDemoProject}
            className="inline-flex items-center gap-1 rounded-md border border-zinc-700/80 bg-zinc-800/70 px-2 py-0.5 text-[11px] font-medium text-zinc-300 transition hover:border-sky-500/50 hover:text-sky-300 disabled:opacity-40"
          >
            <Sparkles className="h-3 w-3" />
            Demo Track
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
          className="group flex w-full items-center gap-3 rounded-xl border border-dashed border-zinc-700/90 bg-zinc-950/60 p-2.5 text-left transition hover:border-sky-500/60 hover:bg-zinc-900/80 disabled:opacity-50"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-sky-400">
            <AudioWaveform className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-medium text-zinc-200">
              {audioInfo ? audioInfo.name : 'Upload Audio File'}
            </div>
            <div className="text-[11px] text-zinc-500">
              {audioInfo
                ? `${formatTimeDisplay(audioDuration)} • ${
                    audioInfo.isDemo ? 'Synthesized demo — click to upload' : 'Ready to sync'
                  }`
                : 'MP3, WAV, M4A, or OGG'}
            </div>
          </div>
        </button>
      </section>

      {/* 4. Independent Collapsible Typography & Box Styling */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-300">
            <Type className="h-3.5 w-3.5 text-sky-400" />
            Typography & Boxes
          </h2>
          <button
            type="button"
            disabled={disabled}
            onClick={onResetPositions}
            className="inline-flex items-center gap-1 text-[11px] text-zinc-400 transition hover:text-sky-300 disabled:opacity-40"
          >
            <RotateCcw className="h-3 w-3" />
            Reset Positions
          </button>
        </div>

        {/* Track 1: Original Lyrics Collapsible Panel */}
        <details
          open
          className="studio-accordion overflow-hidden rounded-xl border border-zinc-800/80 bg-zinc-900/50"
        >
          <summary className="flex items-center justify-between gap-2 px-3.5 py-3 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-800/50">
            <span className="flex items-center gap-2">
              <ChevronRight className="accordion-chevron h-3.5 w-3.5 text-sky-400" />
              <span className="h-2 w-2 rounded-full bg-sky-400" />
              <span>Original Lyrics (Track 1)</span>
            </span>
            <span className="font-mono text-[10px] font-normal text-zinc-500">
              {originalStyle.fontFamily} • {originalStyle.fontSize}px
            </span>
          </summary>

          <TrackStyleFields
            style={originalStyle}
            onChange={onOriginalStyleChange}
            disabled={disabled}
          />
        </details>

        {/* Track 2: Persian Translation Collapsible Panel */}
        <details className="studio-accordion overflow-hidden rounded-xl border border-zinc-800/80 bg-zinc-900/50">
          <summary className="flex items-center justify-between gap-2 px-3.5 py-3 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-800/50">
            <span className="flex items-center gap-2">
              <ChevronRight className="accordion-chevron h-3.5 w-3.5 text-amber-400" />
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              <span>Persian Translation (Track 2)</span>
            </span>
            <span className="font-mono text-[10px] font-normal text-zinc-500">
              {translationStyle.fontFamily} • {translationStyle.fontSize}px
            </span>
          </summary>

          <TrackStyleFields
            style={translationStyle}
            onChange={onTranslationStyleChange}
            disabled={disabled}
          />
        </details>
      </section>
    </aside>
  );
}
