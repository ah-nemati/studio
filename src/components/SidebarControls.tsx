import { useRef } from 'react';
import {
  ArrowRight,
  AudioWaveform,
  ChevronRight,
  Image as ImageIcon,
  Music,
  Palette,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  BackgroundConfig,
  FontFamilyOption,
  MediaFileInfo,
  TrackStyle,
} from '../types/studio';
import {
  DEFAULT_ORIGINAL_STYLE,
  DEFAULT_TRANSLATION_STYLE,
  FONT_OPTIONS,
} from '../types/studio';
import { formatTimeDisplay } from '../utils/subtitleParser';

export type InspectorSection = 'media' | 'style';

interface SidebarControlsProps {
  section: InspectorSection;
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

export function SidebarControls({
  section,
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
  onNextStep,
  disabled,
}: SidebarControlsProps) {
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  if (section === 'media') {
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

        {/* Background Image Card */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
              <ImageIcon className="h-4 w-4 text-sky-400" />
              Background Image
            </h2>
            {backgroundInfo && (
              <button
                type="button"
                disabled={disabled}
                onClick={onBackgroundRemove}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-zinc-400 transition hover:bg-white/5 hover:text-rose-400 disabled:opacity-40"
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
                {backgroundInfo ? backgroundInfo.name : 'Choose a background photo'}
              </div>
              <div className="mt-0.5 text-xs text-zinc-400">
                {backgroundInfo?.isDemo
                  ? 'Demo artwork (click to replace)'
                  : 'JPG, PNG, or WebP'}
              </div>
            </div>
          </button>
        </section>

        {/* Clean Visual Adjustments */}
        <section className="space-y-4 rounded-2xl border border-white/[0.06] bg-white/[0.025] p-4">
          <h3 className="text-xs font-semibold text-zinc-300">Background &amp; Motion</h3>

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
