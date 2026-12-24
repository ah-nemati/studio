import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Plus,
  Subtitles,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import type {
  ParsedSubtitles,
  TextOverlay,
  TrimRange,
} from '../types/studio';
import { DEFAULT_TEXT_OVERLAY_STYLE } from '../types/studio';
import { isAllowedSubtitleFile, SUBTITLE_ACCEPT } from '../utils/mediaFormats';
import { formatTimeDisplay, resolveTextDirection } from '../utils/subtitleParser';

type SimpleTextTab = 'text' | 'subtitle';
type SubtitleTrackTab = 'original' | 'translation';

interface SubtitleEditorProps {
  originalRaw: string;
  originalParsed: ParsedSubtitles;
  translationRaw: string;
  translationParsed: ParsedSubtitles;
  textOverlays: TextOverlay[];
  selectedOverlayId: string | null;
  currentTime: number;
  audioDuration: number;
  trimRange: TrimRange;
  disabled: boolean;
  onOriginalChange: (raw: string, fileNameHint?: string) => void;
  onTranslationChange: (raw: string, fileNameHint?: string) => void;
  onAddOverlay: (overlay: TextOverlay) => void;
  onUpdateOverlay: (id: string, patch: Partial<TextOverlay>) => void;
  onDeleteOverlay: (id: string) => void;
  onSelectOverlay: (id: string | null) => void;
}

let overlaySeq = 1;
function createOverlayId(): string {
  overlaySeq += 1;
  return `ov-${Date.now().toString(36)}-${overlaySeq}`;
}

function normalizeDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/٫/g, '.')
    .replace(/،/g, ':')
    .trim();
}

function parseFlexibleTimeInput(raw: string): number | null {
  const cleaned = normalizeDigits(raw);
  if (!cleaned) return null;
  if (cleaned.includes(':')) {
    const parts = cleaned.split(':').map((p) => Number(p.trim()));
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return null;
  }
  const sec = Number(cleaned);
  return Number.isFinite(sec) && sec >= 0 ? sec : null;
}

function TimeField({
  label,
  value,
  disabled,
  onCommit,
  onSetHere,
}: {
  label: string;
  value: number;
  disabled: boolean;
  onCommit: (seconds: number) => void;
  onSetHere: () => void;
}) {
  const [draft, setDraft] = useState(() => formatTimeDisplay(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(formatTimeDisplay(value));
    }
  }, [value, focused]);

  const commitDraft = () => {
    setFocused(false);
    const parsed = parseFlexibleTimeInput(draft);
    if (parsed !== null) {
      onCommit(parsed);
      setDraft(formatTimeDisplay(parsed));
    } else {
      setDraft(formatTimeDisplay(value));
    }
  };

  return (
    <div className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/12 bg-black/40 px-2.5 py-1">
      <span className="shrink-0 text-[11px] font-medium text-zinc-400">{label}</span>
      <input
        type="text"
        inputMode="decimal"
        dir="ltr"
        disabled={disabled}
        value={draft}
        placeholder="00:00"
        aria-label={label}
        onFocus={() => setFocused(true)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commitDraft}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.currentTarget.blur();
          }
        }}
        className="font-latin-mono min-w-0 flex-1 bg-transparent text-center text-base font-semibold text-sky-200 placeholder-zinc-600 focus:outline-none sm:text-xs"
      />
      <button
        type="button"
        disabled={disabled}
        onClick={onSetHere}
        className="min-h-[32px] shrink-0 rounded-lg bg-white/10 px-2 text-[11px] font-semibold text-zinc-200 transition hover:bg-sky-500 hover:text-zinc-950"
      >
        اینجا
      </button>
    </div>
  );
}

export function SubtitleEditor({
  originalRaw,
  originalParsed,
  translationRaw,
  translationParsed,
  textOverlays,
  selectedOverlayId,
  currentTime,
  audioDuration,
  trimRange,
  disabled,
  onOriginalChange,
  onTranslationChange,
  onAddOverlay,
  onUpdateOverlay,
  onDeleteOverlay,
  onSelectOverlay,
}: SubtitleEditorProps) {
  const [tab, setTab] = useState<SimpleTextTab>('text');
  const [subTrack, setSubTrack] = useState<SubtitleTrackTab>('original');
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const safeDur = Math.max(1, audioDuration || 30);
  const rangeStart = Math.max(0, trimRange.start || 0);
  const rangeEnd = trimRange.end > rangeStart + 0.5 ? trimRange.end : safeDur;

  const isTranslation = subTrack === 'translation';
  const activeRaw = isTranslation ? translationRaw : originalRaw;
  const activeParsed = isTranslation ? translationParsed : originalParsed;
  const setActiveRaw = isTranslation ? onTranslationChange : onOriginalChange;

  const totalSubtitleCount = originalParsed.cues.length + translationParsed.cues.length;

  const handleAddText = () => {
    const offsetY = Math.min(0.84, 0.72 - (textOverlays.length % 3) * 0.14);
    onAddOverlay({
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
    });
  };

  const handleSubtitleFile = async (file: File) => {
    if (!isAllowedSubtitleFile(file)) {
      setFileError('فقط فایل زیرنویس با فرمت SRT، VTT یا LRC مجاز است.');
      return;
    }
    setFileError(null);
    const content = await file.text();
    setActiveRaw(content, file.name);
  };

  return (
    <div className="studio-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3.5 sm:p-4">
      {/* Strictly 2 clean sections: Text vs Timed Subtitles */}
      <div
        role="tablist"
        aria-label="متن و زیرنویس"
        className="grid grid-cols-2 gap-1 rounded-2xl bg-black/40 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'text'}
          onClick={() => setTab('text')}
          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition ${
            tab === 'text'
              ? 'bg-sky-500 text-zinc-950 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Type className="h-4 w-4" />
          <span>متن</span>
          {textOverlays.length > 0 && (
            <span className="font-latin-mono rounded-full bg-black/20 px-1.5 text-[10px]">
              {textOverlays.length}
            </span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === 'subtitle'}
          onClick={() => setTab('subtitle')}
          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition ${
            tab === 'subtitle'
              ? 'bg-amber-400 text-zinc-950 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Subtitles className="h-4 w-4" />
          <span>زیرنویس</span>
          {totalSubtitleCount > 0 && (
            <span className="font-latin-mono rounded-full bg-black/20 px-1.5 text-[10px]">
              {totalSubtitleCount}
            </span>
          )}
        </button>
      </div>

      {tab === 'text' ? (
        <div className="flex flex-1 flex-col gap-3">
          <button
            type="button"
            disabled={disabled}
            onClick={handleAddText}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-2xl bg-sky-500 px-4 py-2.5 text-sm font-bold text-zinc-950 shadow-lg shadow-sky-500/20 transition hover:bg-sky-400 active:scale-[0.98] disabled:opacity-40"
          >
            <Plus className="h-4.5 w-4.5" />
            افزودن متن
          </button>

          {textOverlays.length === 0 ? (
            <div className="flex min-h-[120px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/12 bg-white/[0.015] px-4 py-6 text-center text-xs text-zinc-400">
              <Type className="h-5 w-5 text-zinc-500" />
              <span>برای نوشتن متن روی ویدیو «افزودن متن» را بزنید.</span>
            </div>
          ) : (
            <div className="space-y-2.5">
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

                    <textarea
                      value={ov.text}
                      disabled={disabled}
                      rows={2}
                      dir={isRTL ? 'rtl' : 'ltr'}
                      onChange={(e) => onUpdateOverlay(ov.id, { text: e.target.value })}
                      placeholder="متن خود را بنویسید…"
                      className="w-full resize-none rounded-xl border border-white/10 bg-[#0b0c10] px-3 py-2.5 text-base text-zinc-100 placeholder-zinc-500 focus:border-sky-400 focus:outline-none sm:text-sm"
                    />

                    <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/40 p-1 text-xs">
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onUpdateOverlay(ov.id, { alwaysVisible: true })}
                        className={`min-h-[38px] rounded-lg font-semibold transition ${
                          ov.alwaysVisible
                            ? 'bg-sky-500 text-zinc-950'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        همیشه
                      </button>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onUpdateOverlay(ov.id, { alwaysVisible: false })}
                        className={`min-h-[38px] rounded-lg font-semibold transition ${
                          !ov.alwaysVisible
                            ? 'bg-sky-500 text-zinc-950'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        زمان دلخواه
                      </button>
                    </div>

                    {!ov.alwaysVisible && (
                      <div className="grid grid-cols-2 gap-2">
                        <TimeField
                          label="از"
                          value={ov.startTime}
                          disabled={disabled}
                          onCommit={(sec) => {
                            const maxStart = Math.max(0, safeDur - 0.3);
                            const nextStart = Math.max(0, Math.min(maxStart, sec));
                            const nextEnd =
                              ov.endTime <= nextStart + 0.2
                                ? Math.min(safeDur, nextStart + 3)
                                : ov.endTime;
                            onUpdateOverlay(ov.id, {
                              startTime: Number(nextStart.toFixed(2)),
                              endTime: Number(nextEnd.toFixed(2)),
                            });
                          }}
                          onSetHere={() => {
                            const nextStart = Math.max(0, Math.min(safeDur - 0.3, currentTime));
                            const nextEnd =
                              ov.endTime <= nextStart + 0.2
                                ? Math.min(safeDur, nextStart + 3)
                                : ov.endTime;
                            onUpdateOverlay(ov.id, {
                              startTime: Number(nextStart.toFixed(2)),
                              endTime: Number(nextEnd.toFixed(2)),
                            });
                          }}
                        />
                        <TimeField
                          label="تا"
                          value={ov.endTime}
                          disabled={disabled}
                          onCommit={(sec) => {
                            const minEnd = Math.min(safeDur, ov.startTime + 0.3);
                            const nextEnd = Math.max(minEnd, Math.min(safeDur, sec));
                            onUpdateOverlay(ov.id, { endTime: Number(nextEnd.toFixed(2)) });
                          }}
                          onSetHere={() => {
                            const minEnd = Math.min(safeDur, ov.startTime + 0.3);
                            const nextEnd = Math.max(minEnd, Math.min(safeDur, currentTime));
                            onUpdateOverlay(ov.id, { endTime: Number(nextEnd.toFixed(2)) });
                          }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-3">
          {/* Clean 2-pill selector for Original Subtitle vs Translation */}
          <div
            role="tablist"
            aria-label="خط زیرنویس"
            className="grid grid-cols-2 gap-1.5 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subTrack === 'original'}
              onClick={() => {
                setSubTrack('original');
                setFileError(null);
              }}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition ${
                subTrack === 'original'
                  ? 'bg-white/15 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <span>زیرنویس اصلی</span>
              {originalParsed.cues.length > 0 && (
                <span className="font-latin-mono rounded-full bg-emerald-500/25 px-1.5 text-[10px] text-emerald-300">
                  {originalParsed.cues.length}
                </span>
              )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={subTrack === 'translation'}
              onClick={() => {
                setSubTrack('translation');
                setFileError(null);
              }}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition ${
                subTrack === 'translation'
                  ? 'bg-amber-400/20 text-amber-200'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <span>ترجمه زیرنویس</span>
              {translationParsed.cues.length > 0 && (
                <span className="font-latin-mono rounded-full bg-amber-400/25 px-1.5 text-[10px] text-amber-200">
                  {translationParsed.cues.length}
                </span>
              )}
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept={SUBTITLE_ACCEPT}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleSubtitleFile(file);
              e.target.value = '';
            }}
          />

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={disabled}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-2xl border border-amber-400/40 bg-amber-500/12 px-4 py-2.5 text-xs font-bold text-amber-200 transition hover:bg-amber-500/20 disabled:opacity-40"
            >
              <Upload className="h-4 w-4" />
              {isTranslation ? 'آپلود فایل ترجمه (SRT / VTT / LRC)' : 'آپلود فایل زیرنویس (SRT / VTT / LRC)'}
            </button>

            {activeRaw.trim().length > 0 && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  setActiveRaw('');
                  setFileError(null);
                }}
                aria-label="پاک کردن"
                className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-rose-300 hover:bg-rose-500/15"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>

          {fileError && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{fileError}</span>
            </div>
          )}

          <textarea
            value={activeRaw}
            disabled={disabled}
            onChange={(e) => {
              setActiveRaw(e.target.value);
              if (fileError) setFileError(null);
            }}
            dir="auto"
            spellCheck={false}
            placeholder={
              isTranslation
                ? 'ترجمه زمان‌دار را اینجا کپی/پیست کنید...\n\nمثال:\n00:00:01,000 --> 00:00:04,000\nترجمه خط اول'
                : 'زیرنویس زمان‌دار را اینجا کپی/پیست کنید...\n\nمثال:\n00:00:01,000 --> 00:00:04,000\nمتن خط اول'
            }
            className="studio-scroll min-h-[190px] flex-1 resize-none rounded-2xl border border-white/12 bg-[#0b0c10] p-3.5 text-base leading-relaxed text-zinc-100 placeholder-zinc-600 focus:border-amber-400 focus:outline-none disabled:opacity-50 sm:text-xs"
          />

          {activeRaw.trim().length > 0 &&
            (activeParsed.cues.length > 0 ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span>{activeParsed.cues.length} خط شناسایی شد</span>
                </span>
                {!isTranslation && translationParsed.cues.length === 0 && (
                  <button
                    type="button"
                    onClick={() => setSubTrack('translation')}
                    className="rounded-lg bg-amber-400/20 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-400/30"
                  >
                    + افزودن ترجمه
                  </button>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
                <span>فرمت زمان‌بندی (SRT / VTT / LRC) پیدا نشد</span>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
