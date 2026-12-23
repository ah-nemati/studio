import { useRef, useState } from 'react';
import {
  ChevronLeft,
  Eye,
  EyeOff,
  Plus,
  Sparkles,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import type {
  ParsedSubtitles,
  SubtitleCue,
  TextDirection,
  TextOverlay,
  TrackKey,
  TrimRange,
} from '../types/studio';
import { DEFAULT_TEXT_OVERLAY_STYLE } from '../types/studio';
import {
  formatTimeDisplay,
  generateCuesFromPlainLines,
  resolveTextDirection,
  serializeCuesToSrt,
} from '../utils/subtitleParser';
import { FontPicker } from './FontPicker';

interface SubtitleEditorProps {
  originalRaw: string;
  translationRaw: string;
  originalParsed: ParsedSubtitles;
  translationParsed: ParsedSubtitles;
  originalDirection: TextDirection;
  translationDirection: TextDirection;
  textOverlays: TextOverlay[];
  selectedOverlayId: string | null;
  currentTime: number;
  audioDuration: number;
  trimRange: TrimRange;
  disabled: boolean;
  onOriginalChange: (raw: string, fileNameHint?: string) => void;
  onTranslationChange: (raw: string, fileNameHint?: string) => void;
  onDirectionChange: (track: TrackKey, dir: TextDirection) => void;
  onAddOverlay: (overlay: TextOverlay) => void;
  onUpdateOverlay: (id: string, patch: Partial<TextOverlay>) => void;
  onUpdateOverlayStyle: (id: string, patch: Partial<TextOverlay['style']>) => void;
  onDuplicateOverlay: (id: string) => void;
  onDeleteOverlay: (id: string) => void;
  onSelectOverlay: (id: string | null) => void;
  onSeekToTime: (seconds: number) => void;
  onNextStep?: () => void;
}

let overlaySeq = 1;
function createOverlayId(): string {
  overlaySeq += 1;
  return `ov-${Date.now().toString(36)}-${overlaySeq}`;
}

export function SubtitleEditor({
  originalRaw,
  translationRaw,
  originalParsed,
  translationParsed,
  originalDirection,
  translationDirection,
  textOverlays,
  selectedOverlayId,
  currentTime,
  audioDuration,
  trimRange,
  disabled,
  onOriginalChange,
  onTranslationChange,
  onDirectionChange,
  onAddOverlay,
  onUpdateOverlay,
  onUpdateOverlayStyle,
  onDeleteOverlay,
  onSelectOverlay,
  onSeekToTime,
}: SubtitleEditorProps) {
  const [showPlainPaste, setShowPlainPaste] = useState(false);
  const [plainDraft, setPlainDraft] = useState('');
  const [srtTarget, setSrtTarget] = useState<TrackKey>('translation');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const safeDur = Math.max(1, audioDuration || 30);
  const rangeStart = Math.max(0, trimRange.start || 0);
  const rangeEnd = trimRange.end > rangeStart + 0.5 ? trimRange.end : safeDur;

  const commitTranslationCues = (nextCues: SubtitleCue[]) => {
    onTranslationChange(serializeCuesToSrt(nextCues), 'subtitle.srt');
  };

  const commitOriginalCues = (nextCues: SubtitleCue[]) => {
    onOriginalChange(serializeCuesToSrt(nextCues), 'original.srt');
  };

  const handleAddSimpleText = () => {
    const offsetY = Math.min(0.84, 0.72 - (textOverlays.length % 3) * 0.14);
    const overlay: TextOverlay = {
      id: createOverlayId(),
      text: '',
      alwaysVisible: true,
      startTime: rangeStart,
      endTime: rangeEnd,
      position: { x: 0.5, y: Math.max(0.18, offsetY) },
      style: {
        ...DEFAULT_TEXT_OVERLAY_STYLE,
        fontFamily: 'Vazirmatn',
        fontSize: 42,
        fontWeight: 700,
        textColor: '#ffffff',
        boxOpacity: 50,
      },
      fadeDuration: 0.3,
      direction: 'auto',
      visible: true,
    };
    onAddOverlay(overlay);
  };

  const handleAddTimedLine = () => {
    const start = Math.max(0, Math.min(safeDur - 0.6, currentTime));
    const end = Math.min(safeDur, start + 3.5);
    const nextCue: SubtitleCue = {
      id: `cue-${Date.now()}`,
      index: translationParsed.cues.length + 1,
      startTime: Number(start.toFixed(2)),
      endTime: Number(Math.max(start + 0.6, end).toFixed(2)),
      text: '',
    };
    commitTranslationCues([...translationParsed.cues, nextCue]);
  };

  const handleUpdateCue = (track: TrackKey, idx: number, patch: Partial<SubtitleCue>) => {
    const list = track === 'translation' ? translationParsed.cues : originalParsed.cues;
    const next = list.map((cue, i) => {
      if (i !== idx) return cue;
      const merged = { ...cue, ...patch };
      if (merged.endTime <= merged.startTime + 0.1) {
        merged.endTime = Number((merged.startTime + 0.5).toFixed(2));
      }
      return merged;
    });
    if (track === 'translation') commitTranslationCues(next);
    else commitOriginalCues(next);
  };

  const handleDeleteCue = (track: TrackKey, idx: number) => {
    const list = track === 'translation' ? translationParsed.cues : originalParsed.cues;
    const next = list.filter((_, i) => i !== idx);
    if (track === 'translation') commitTranslationCues(next);
    else commitOriginalCues(next);
  };

  const handleApplyPlainLyrics = () => {
    const generated = generateCuesFromPlainLines(plainDraft, rangeStart, rangeEnd);
    if (generated.length === 0) return;
    commitTranslationCues(generated);
    setPlainDraft('');
    setShowPlainPaste(false);
  };

  const handleSrtFile = async (file: File) => {
    const text = await file.text();
    if (srtTarget === 'translation') onTranslationChange(text, file.name);
    else onOriginalChange(text, file.name);
  };

  const hasAnyText =
    textOverlays.length > 0 ||
    translationParsed.cues.length > 0 ||
    originalParsed.cues.length > 0;

  return (
    <div className="studio-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3.5 sm:p-4">
      {/* Two Crystal-Clear Primary Actions */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={handleAddSimpleText}
          className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl bg-sky-500 px-3 py-2.5 text-xs font-bold text-zinc-950 shadow-lg shadow-sky-500/20 transition hover:bg-sky-400 active:scale-[0.98] disabled:opacity-40"
        >
          <Plus className="h-4 w-4 shrink-0" />
          افزودن متن
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={handleAddTimedLine}
          className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl border border-amber-400/40 bg-amber-500/12 px-3 py-2.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/20 active:scale-[0.98] disabled:opacity-40"
        >
          <Plus className="h-4 w-4 shrink-0" />
          خط زمان‌دار
        </button>
      </div>

      {/* Simple Unified List of Texts */}
      {!hasAnyText ? (
        <div className="flex min-h-[120px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/12 bg-white/[0.015] px-4 py-6 text-center">
          <Type className="h-6 w-6 text-zinc-500" />
          <p className="text-xs font-medium text-zinc-300">هنوز متنی روی ویدیو نیست</p>
          <p className="text-[11px] text-zinc-500">
            برای نوشتن روی کل ویدیو «افزودن متن» را بزنید.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {/* Static / Custom Text Overlays */}
          {textOverlays.map((ov, idx) => {
            const selected = ov.id === selectedOverlayId;
            const isRTL = resolveTextDirection(ov.text, ov.direction, true);
            return (
              <div
                key={ov.id}
                onClick={() => onSelectOverlay(ov.id)}
                className={`space-y-2.5 rounded-2xl border p-3 transition ${
                  selected
                    ? 'border-sky-400/55 bg-sky-500/[0.06]'
                    : 'border-white/[0.08] bg-white/[0.025]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-sky-300">متن #{idx + 1}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateOverlay(ov.id, { visible: !ov.visible });
                      }}
                      aria-label={ov.visible ? 'مخفی کردن' : 'نمایش'}
                      className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-400 hover:bg-white/10 hover:text-zinc-100"
                    >
                      {ov.visible ? (
                        <Eye className="h-4 w-4" />
                      ) : (
                        <EyeOff className="h-4 w-4 text-zinc-600" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteOverlay(ov.id);
                      }}
                      aria-label="حذف متن"
                      className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-400 hover:bg-rose-500/15 hover:text-rose-300"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <textarea
                  value={ov.text}
                  disabled={disabled}
                  rows={2}
                  dir={isRTL ? 'rtl' : 'ltr'}
                  onChange={(e) => onUpdateOverlay(ov.id, { text: e.target.value })}
                  placeholder="متن خود را بنویسید…"
                  className="w-full resize-none rounded-xl border border-white/10 bg-[#0b0c10] px-3 py-2.5 text-base text-zinc-100 placeholder-zinc-500 focus:border-sky-400 focus:outline-none sm:text-xs"
                />

                {/* Always vs Timed Toggle */}
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/40 p-1 text-[11px]">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onUpdateOverlay(ov.id, { alwaysVisible: true })}
                    className={`min-h-[36px] rounded-lg font-semibold transition ${
                      ov.alwaysVisible
                        ? 'bg-sky-500 text-zinc-950'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    همیشه نمایش
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onUpdateOverlay(ov.id, { alwaysVisible: false })}
                    className={`min-h-[36px] rounded-lg font-semibold transition ${
                      !ov.alwaysVisible
                        ? 'bg-sky-500 text-zinc-950'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    زمان دلخواه
                  </button>
                </div>

                {!ov.alwaysVisible && (
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() =>
                        onUpdateOverlay(ov.id, {
                          startTime: Number(Math.min(ov.endTime - 0.3, currentTime).toFixed(2)),
                        })
                      }
                      className="flex min-h-[38px] items-center justify-between rounded-xl border border-white/10 bg-black/35 px-2.5 text-zinc-200 hover:border-sky-400/50"
                    >
                      <span className="text-zinc-400">از اینجا</span>
                      <span dir="ltr" className="font-latin-mono text-sky-300">
                        {formatTimeDisplay(ov.startTime)}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() =>
                        onUpdateOverlay(ov.id, {
                          endTime: Number(Math.max(ov.startTime + 0.3, currentTime).toFixed(2)),
                        })
                      }
                      className="flex min-h-[38px] items-center justify-between rounded-xl border border-white/10 bg-black/35 px-2.5 text-zinc-200 hover:border-sky-400/50"
                    >
                      <span className="text-zinc-400">تا اینجا</span>
                      <span dir="ltr" className="font-latin-mono text-sky-300">
                        {formatTimeDisplay(ov.endTime)}
                      </span>
                    </button>
                  </div>
                )}

                <FontPicker
                  label="فونت"
                  value={ov.style.fontFamily}
                  disabled={disabled}
                  onChange={(fontFamily) => onUpdateOverlayStyle(ov.id, { fontFamily })}
                />
              </div>
            );
          })}

          {/* Timed Subtitle Lines (Persian primary track) */}
          {translationParsed.cues.map((cue, idx) => {
            const lineRTL = resolveTextDirection(cue.text, translationDirection, true);
            return (
              <div
                key={`tr-${cue.id}-${idx}`}
                className="space-y-2 rounded-2xl border border-amber-400/20 bg-amber-500/[0.04] p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSeekToTime(cue.startTime + 0.05)}
                    dir="ltr"
                    className="font-latin-mono inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-black/35 px-2 text-[11px] text-amber-200"
                  >
                    <span>#{idx + 1}</span>
                    <span>•</span>
                    <span>{formatTimeDisplay(cue.startTime)}</span>
                    <span>→</span>
                    <span>{formatTimeDisplay(cue.endTime)}</span>
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleDeleteCue('translation', idx)}
                    aria-label="حذف خط"
                    className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-400 hover:bg-rose-500/15 hover:text-rose-300"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <textarea
                  rows={2}
                  dir={lineRTL ? 'rtl' : 'ltr'}
                  disabled={disabled}
                  value={cue.text}
                  onChange={(e) => handleUpdateCue('translation', idx, { text: e.target.value })}
                  placeholder="متن زیرنویس…"
                  className="w-full resize-none rounded-xl border border-white/10 bg-[#0b0c10] px-3 py-2 text-base text-zinc-100 placeholder-zinc-500 focus:border-amber-400 focus:outline-none sm:text-xs"
                />

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      handleUpdateCue('translation', idx, {
                        startTime: Number(Math.min(cue.endTime - 0.3, currentTime).toFixed(2)),
                      })
                    }
                    className="flex min-h-[38px] items-center justify-between rounded-xl bg-black/35 px-2.5 text-zinc-200 hover:bg-amber-400/20"
                  >
                    <span className="text-zinc-400">شروع اینجا</span>
                    <span dir="ltr" className="font-latin-mono">
                      {formatTimeDisplay(cue.startTime)}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      handleUpdateCue('translation', idx, {
                        endTime: Number(Math.max(cue.startTime + 0.3, currentTime).toFixed(2)),
                      })
                    }
                    className="flex min-h-[38px] items-center justify-between rounded-xl bg-black/35 px-2.5 text-zinc-200 hover:bg-amber-400/20"
                  >
                    <span className="text-zinc-400">پایان اینجا</span>
                    <span dir="ltr" className="font-latin-mono">
                      {formatTimeDisplay(cue.endTime)}
                    </span>
                  </button>
                </div>
              </div>
            );
          })}

          {/* Original Track Cues (only shown when imported) */}
          {originalParsed.cues.map((cue, idx) => {
            const lineRTL = resolveTextDirection(cue.text, originalDirection, false);
            return (
              <div
                key={`orig-${cue.id}-${idx}`}
                className="space-y-2 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSeekToTime(cue.startTime + 0.05)}
                    dir="ltr"
                    className="font-latin-mono inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-black/35 px-2 text-[11px] text-sky-200"
                  >
                    <span>{formatTimeDisplay(cue.startTime)}</span>
                    <span>→</span>
                    <span>{formatTimeDisplay(cue.endTime)}</span>
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleDeleteCue('original', idx)}
                    aria-label="حذف خط"
                    className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-400 hover:bg-rose-500/15 hover:text-rose-300"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <textarea
                  rows={2}
                  dir={lineRTL ? 'rtl' : 'ltr'}
                  disabled={disabled}
                  value={cue.text}
                  onChange={(e) => handleUpdateCue('original', idx, { text: e.target.value })}
                  className="w-full resize-none rounded-xl border border-white/10 bg-[#0b0c10] px-3 py-2 text-base text-zinc-100 focus:border-sky-400 focus:outline-none sm:text-xs"
                />
              </div>
            );
          })}
        </div>
      )}

      {/* Optional Collapsed Section for Full Lyrics Paste or SRT Upload */}
      <details className="studio-accordion rounded-2xl border border-white/[0.07] bg-white/[0.02]">
        <summary className="flex min-h-[44px] items-center justify-between px-3.5 py-2 text-xs font-medium text-zinc-300">
          <span>شعر کامل یا فایل زیرنویس (SRT)</span>
          <ChevronLeft className="accordion-chevron h-3.5 w-3.5 text-zinc-500" />
        </summary>
        <div className="space-y-3 border-t border-white/[0.06] p-3.5">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={disabled}
              onClick={() => setShowPlainPaste((p) => !p)}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-2.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/20"
            >
              <Sparkles className="h-3.5 w-3.5" />
              چسباندن شعر
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".srt,.vtt,.lrc,text/plain"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleSrtFile(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setSrtTarget('translation');
                fileInputRef.current?.click();
              }}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.08]"
            >
              <Upload className="h-3.5 w-3.5 text-sky-400" />
              فایل SRT
            </button>
          </div>

          {showPlainPaste && (
            <div className="space-y-2 rounded-xl border border-amber-400/25 bg-black/30 p-2.5">
              <textarea
                value={plainDraft}
                rows={4}
                dir="auto"
                onChange={(e) => setPlainDraft(e.target.value)}
                placeholder="هر مصرع یا جمله در یک خط…"
                className="studio-scroll w-full resize-none rounded-lg border border-white/10 bg-[#0b0c10] p-2.5 text-base text-zinc-100 placeholder-zinc-500 focus:border-amber-400 focus:outline-none sm:text-xs"
              />
              <button
                type="button"
                disabled={!plainDraft.trim()}
                onClick={handleApplyPlainLyrics}
                className="min-h-[40px] w-full rounded-xl bg-amber-400 text-xs font-bold text-zinc-950 hover:bg-amber-300 disabled:opacity-40"
              >
                ساخت زیرنویس خودکار
              </button>
            </div>
          )}

          {(translationRaw.trim() || originalRaw.trim()) && (
            <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5">
              <div className="flex gap-1 rounded-lg bg-black/40 p-0.5 text-[10px]">
                {(['auto', 'rtl', 'ltr'] as TextDirection[]).map((dir) => (
                  <button
                    key={dir}
                    type="button"
                    onClick={() => onDirectionChange('translation', dir)}
                    className={`min-h-[30px] rounded px-2 font-medium ${
                      translationDirection === dir
                        ? 'bg-white/15 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {dir === 'auto' ? 'خودکار' : dir === 'rtl' ? 'راست' : 'چپ'}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  onTranslationChange('');
                  onOriginalChange('');
                }}
                className="min-h-[32px] rounded-lg px-2.5 text-[11px] font-medium text-rose-300 hover:bg-rose-500/15"
              >
                پاک کردن همه
              </button>
            </div>
          )}
        </div>
      </details>
    </div>
  );
}
