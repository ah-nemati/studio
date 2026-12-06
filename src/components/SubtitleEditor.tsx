import { useRef, useState } from 'react';
import {
  AlertCircle,
  Clock,
  Eraser,
  FileText,
  Languages,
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
}: SubtitleEditorProps) {
  const [activeTab, setActiveTab] = useState<TrackKey>('original');
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isTranslation = activeTab === 'translation';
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
    <aside
      aria-label="Dual-track subtitle editor"
      className="flex w-full shrink-0 flex-col border-t border-zinc-800/80 bg-zinc-950/90 lg:w-[345px] lg:border-t-0 lg:border-l xl:w-[380px]"
    >
      {/* Dual-Track Tabs */}
      <div className="border-b border-zinc-800/80 p-2.5">
        <div
          role="tablist"
          aria-label="Subtitle tracks"
          className="grid grid-cols-2 gap-1.5 rounded-xl bg-zinc-900 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'original'}
            onClick={() => setActiveTab('original')}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition ${
              activeTab === 'original'
                ? 'bg-zinc-800 text-sky-300 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <FileText className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Track 1: Original</span>
            <span className="rounded-full bg-sky-500/15 px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
              {originalParsed.cues.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'translation'}
            onClick={() => setActiveTab('translation')}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition ${
              activeTab === 'translation'
                ? 'bg-zinc-800 text-amber-300 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Languages className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Track 2: Persian</span>
            <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
              {translationParsed.cues.length}
            </span>
          </button>
        </div>
      </div>

      {/* Upload & Toolbar */}
      <div className="flex items-center justify-between gap-2 border-b border-zinc-800/60 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".srt,.vtt,.lrc,text/plain"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                void handleFileRead(file);
              }
              e.target.value = '';
            }}
          />

          <button
            type="button"
            disabled={disabled}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700/80 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-sky-500/50 hover:bg-zinc-800 disabled:opacity-40"
          >
            <Upload className="h-3.5 w-3.5 text-sky-400" />
            Upload .SRT / .VTT / .LRC
          </button>

          {currentParsed.format !== 'unknown' && (
            <span className="rounded-md border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-zinc-400">
              {currentParsed.format}
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={disabled || !currentRaw.trim()}
          onClick={() => updateCurrentTrack('')}
          title="Clear track lyrics"
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-zinc-400 transition hover:bg-zinc-800 hover:text-rose-400 disabled:opacity-40"
        >
          <Eraser className="h-3.5 w-3.5" />
          Clear
        </button>
      </div>

      {/* Multi-line Live Subtitle Input */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDrop}
        className={`relative border-b border-zinc-800/80 p-3 transition ${
          isDragOver ? 'bg-sky-500/10' : ''
        }`}
      >
        <div className="mb-1.5 flex items-center justify-between text-[11px] text-zinc-400">
          <span>
            {isTranslation
              ? 'Persian Translation (RTL enforced with RLM \\u200F)'
              : 'Original Timed Lyrics (SRT, VTT, or LRC)'}
          </span>
          {isTranslation && (
            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
              RTL
            </span>
          )}
        </div>

        <textarea
          value={currentRaw}
          disabled={disabled}
          onChange={(e) => updateCurrentTrack(e.target.value)}
          dir={isTranslation ? 'rtl' : 'ltr'}
          spellCheck={false}
          rows={7}
          placeholder={
            isTranslation
              ? 'متن زیرنویس فارسی را با فرمت SRT، VTT یا LRC اینجا وارد کنید یا فایل را بکشید...'
              : 'Paste timed .SRT, .VTT, or .LRC lyrics here, or drop a subtitle file...'
          }
          className={`studio-scroll min-h-[145px] w-full resize-y rounded-xl border border-zinc-800 bg-zinc-900/90 p-3 text-xs leading-relaxed text-zinc-100 placeholder-zinc-600 focus:border-sky-500 focus:outline-none disabled:opacity-50 ${
            isTranslation ? 'font-persian text-right' : 'font-mono'
          }`}
        />

        {currentParsed.warnings.length > 0 && (
          <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-200">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span className="line-clamp-2">{currentParsed.warnings[0]}</span>
          </div>
        )}
      </div>

      {/* Synced Cue List */}
      <div className="flex min-h-[180px] flex-1 flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-zinc-800/60 px-3.5 py-2 text-[11px] text-zinc-400">
          <span className="flex items-center gap-1.5 font-medium">
            <Clock className="h-3 w-3 text-zinc-500" />
            Synced Cues ({currentParsed.cues.length})
          </span>
          <span className="text-[10px] text-zinc-500">Click cue to seek</span>
        </div>

        <div className="studio-scroll flex-1 space-y-1.5 overflow-y-auto p-2.5">
          {currentParsed.cues.length === 0 ? (
            <div className="flex h-full min-h-[120px] flex-col items-center justify-center rounded-xl border border-dashed border-zinc-800/80 px-4 text-center text-xs text-zinc-500">
              <p>No timed cues parsed yet.</p>
              <p className="mt-1 text-[11px] text-zinc-600">
                Upload an .srt, .vtt, or .lrc file or paste timestamps above.
              </p>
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
                  className={`w-full rounded-xl border px-3 py-2 text-left transition disabled:opacity-50 ${
                    isActive
                      ? isTranslation
                        ? 'border-amber-500/60 bg-amber-500/12 shadow-sm'
                        : 'border-sky-500/60 bg-sky-500/12 shadow-sm'
                      : 'border-zinc-800/70 bg-zinc-900/40 hover:border-zinc-700 hover:bg-zinc-900/90'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between gap-2 font-mono text-[10px] tabular-nums">
                    <span
                      className={
                        isActive
                          ? isTranslation
                            ? 'font-semibold text-amber-300'
                            : 'font-semibold text-sky-300'
                          : 'text-zinc-500'
                      }
                    >
                      #{cue.index} • {formatTimeDisplay(cue.startTime, true)} →{' '}
                      {formatTimeDisplay(cue.endTime, true)}
                    </span>
                    {isActive && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                          isTranslation
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-sky-500/20 text-sky-300'
                        }`}
                      >
                        Live
                      </span>
                    )}
                  </div>
                  <p
                    dir={isTranslation ? 'rtl' : 'ltr'}
                    className={`whitespace-pre-line text-xs leading-relaxed ${
                      isTranslation ? 'font-persian text-right' : 'text-left'
                    } ${isActive ? 'text-zinc-100' : 'text-zinc-300'}`}
                  >
                    {cue.text}
                  </p>
                </button>
              );
            })
          )}
        </div>
      </div>
    </aside>
  );
}
