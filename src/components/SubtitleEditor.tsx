import { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Clock,
  Eraser,
  Upload,
} from 'lucide-react';
import type { ParsedSubtitles, TrackKey } from '../types/studio';
import { formatTimeDisplay, getActiveCue } from '../utils/subtitleParser';

interface SubtitleEditorProps {
  originalRaw: string;
  translationRaw: string;
  originalParsed: ParsedSubtitles;
  translationParsed: ParsedSubtitles;
  currentTime: number;
  disabled: boolean;
  onOriginalChange: (raw: string, fileNameHint?: string) => void;
  onTranslationChange: (raw: string, fileNameHint?: string) => void;
  onSeekToTime: (seconds: number) => void;
  onNextStep?: () => void;
}

export function SubtitleEditor({
  originalRaw,
  translationRaw,
  originalParsed,
  translationParsed,
  currentTime,
  disabled,
  onOriginalChange,
  onTranslationChange,
  onSeekToTime,
  onNextStep,
}: SubtitleEditorProps) {
  const [activeTrack, setActiveTrack] = useState<TrackKey>('original');
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isTranslation = activeTrack === 'translation';
  const currentRaw = isTranslation ? translationRaw : originalRaw;
  const currentParsed = isTranslation ? translationParsed : originalParsed;
  const activeCue = getActiveCue(currentParsed.cues, currentTime);

  const updateCurrentTrack = (value: string, fileNameHint?: string) => {
    if (isTranslation) {
      onTranslationChange(value, fileNameHint);
    } else {
      onOriginalChange(value, fileNameHint);
    }
  };

  const handleFileRead = async (file: File) => {
    const text = await file.text();
    updateCurrentTrack(text, file.name);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragOver(false);
    if (disabled) return;
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void handleFileRead(file);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col p-5">
      {/* Track Switcher Pill */}
      <div
        role="tablist"
        aria-label="Subtitle language tracks"
        className="grid grid-cols-2 gap-1.5 rounded-xl bg-white/[0.04] p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTrack === 'original'}
          onClick={() => setActiveTrack('original')}
          className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition ${
            activeTrack === 'original'
              ? 'bg-sky-500/20 text-sky-300 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <span>Original Lyrics</span>
          <span className="rounded-full bg-black/30 px-1.5 py-0.5 font-mono text-[10px]">
            {originalParsed.cues.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTrack === 'translation'}
          onClick={() => setActiveTrack('translation')}
          className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition ${
            activeTrack === 'translation'
              ? 'bg-amber-500/20 text-amber-300 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <span>Persian (فارسی)</span>
          <span className="rounded-full bg-black/30 px-1.5 py-0.5 font-mono text-[10px]">
            {translationParsed.cues.length}
          </span>
        </button>
      </div>

      {/* Upload & Live Text Editor */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDrop}
        className={`mt-4 space-y-2.5 rounded-2xl transition ${isDragOver ? 'ring-2 ring-sky-400/60' : ''}`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".srt,.vtt,.lrc,text/plain"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFileRead(file);
                e.target.value = '';
              }}
            />

            <button
              type="button"
              disabled={disabled}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-sky-400/50 hover:bg-white/[0.08] disabled:opacity-40"
            >
              <Upload className="h-3.5 w-3.5 text-sky-400" />
              Upload .SRT / .VTT / .LRC
            </button>

            {currentParsed.format !== 'unknown' && (
              <span className="rounded-md bg-white/[0.06] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-zinc-400">
                {currentParsed.format}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={disabled || !currentRaw.trim()}
            onClick={() => updateCurrentTrack('')}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-zinc-400 transition hover:bg-white/5 hover:text-rose-400 disabled:opacity-35"
          >
            <Eraser className="h-3.5 w-3.5" />
            Clear
          </button>
        </div>

        <textarea
          value={currentRaw}
          disabled={disabled}
          onChange={(e) => updateCurrentTrack(e.target.value)}
          dir={isTranslation ? 'rtl' : 'ltr'}
          spellCheck={false}
          rows={6}
          placeholder={
            isTranslation
              ? 'فایل SRT / VTT / LRC فارسی را بکشید یا اینجا پیست کنید...'
              : 'Paste timed .SRT, .VTT, or .LRC lyrics here, or drop a file...'
          }
          className={`studio-scroll min-h-[135px] w-full resize-y rounded-xl border border-white/10 bg-[#0b0c10] p-3 text-xs leading-relaxed text-zinc-100 placeholder-zinc-600 focus:border-sky-500 focus:outline-none disabled:opacity-50 ${
            isTranslation ? 'font-persian text-right' : 'font-mono'
          }`}
        />

        {currentParsed.warnings.length > 0 && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span className="line-clamp-2">{currentParsed.warnings[0]}</span>
          </div>
        )}
      </div>

      {/* Synced Cue Jump List */}
      <div className="mt-4 flex min-h-0 flex-1 flex-col">
        <div className="mb-2 flex items-center justify-between text-[11px] text-zinc-400">
          <span className="flex items-center gap-1.5 font-medium">
            <Clock className="h-3.5 w-3.5 text-zinc-500" />
            Synced Lines ({currentParsed.cues.length})
          </span>
          <span className="text-zinc-500">Click to preview line</span>
        </div>

        <div className="studio-scroll flex-1 space-y-2 overflow-y-auto pr-1">
          {currentParsed.cues.length === 0 ? (
            <div className="flex h-28 flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 text-center text-xs text-zinc-500">
              No timed lines yet — upload or paste lyrics above.
            </div>
          ) : (
            currentParsed.cues.map((cue) => {
              const isActive = activeCue?.id === cue.id;
              return (
                <button
                  key={cue.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    const seekTarget =
                      cue.startTime + Math.min(0.25, (cue.endTime - cue.startTime) * 0.5);
                    onSeekToTime(seekTarget);
                  }}
                  className={`w-full rounded-xl border px-3.5 py-2.5 text-left transition disabled:opacity-50 ${
                    isActive
                      ? isTranslation
                        ? 'border-amber-400/50 bg-amber-500/12'
                        : 'border-sky-400/50 bg-sky-500/12'
                      : 'border-white/[0.06] bg-white/[0.02] hover:border-white/15 hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between font-mono text-[10px] tabular-nums">
                    <span
                      className={
                        isActive
                          ? isTranslation
                            ? 'font-semibold text-amber-300'
                            : 'font-semibold text-sky-300'
                          : 'text-zinc-500'
                      }
                    >
                      {formatTimeDisplay(cue.startTime, true)} → {formatTimeDisplay(cue.endTime, true)}
                    </span>
                    {isActive && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                          isTranslation
                            ? 'bg-amber-400/20 text-amber-300'
                            : 'bg-sky-400/20 text-sky-300'
                        }`}
                      >
                        Active
                      </span>
                    )}
                  </div>
                  <p
                    dir={isTranslation ? 'rtl' : 'ltr'}
                    className={`whitespace-pre-line text-xs leading-relaxed ${
                      isTranslation ? 'font-persian text-right' : 'text-left'
                    } ${isActive ? 'text-white' : 'text-zinc-300'}`}
                  >
                    {cue.text}
                  </p>
                </button>
              );
            })
          )}
        </div>
      </div>

      {onNextStep && (
        <div className="mt-4 pt-1">
          <button
            type="button"
            onClick={onNextStep}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-4 py-2.5 text-xs font-semibold text-zinc-200 transition hover:bg-white/[0.1]"
          >
            Next: Customize Style
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
