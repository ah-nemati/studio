import { useRef, useState } from 'react';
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
import { formatTimeDisplay, resolveTextDirection } from '../utils/subtitleParser';

type SimpleTextTab = 'text' | 'subtitle';

interface SubtitleEditorProps {
  translationRaw: string;
  translationParsed: ParsedSubtitles;
  textOverlays: TextOverlay[];
  selectedOverlayId: string | null;
  currentTime: number;
  audioDuration: number;
  trimRange: TrimRange;
  disabled: boolean;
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

export function SubtitleEditor({
  translationRaw,
  translationParsed,
  textOverlays,
  selectedOverlayId,
  currentTime,
  audioDuration,
  trimRange,
  disabled,
  onTranslationChange,
  onAddOverlay,
  onUpdateOverlay,
  onDeleteOverlay,
  onSelectOverlay,
}: SubtitleEditorProps) {
  const [tab, setTab] = useState<SimpleTextTab>('text');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const safeDur = Math.max(1, audioDuration || 30);
  const rangeStart = Math.max(0, trimRange.start || 0);
  const rangeEnd = trimRange.end > rangeStart + 0.5 ? trimRange.end : safeDur;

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
    const content = await file.text();
    onTranslationChange(content, file.name);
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
          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition ${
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
          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition ${
            tab === 'subtitle'
              ? 'bg-amber-400 text-zinc-950 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Subtitles className="h-4 w-4" />
          <span>زیرنویس</span>
          {translationParsed.cues.length > 0 && (
            <span className="font-latin-mono rounded-full bg-black/20 px-1.5 text-[10px]">
              {translationParsed.cues.length}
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
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() =>
                            onUpdateOverlay(ov.id, {
                              startTime: Number(Math.min(ov.endTime - 0.3, currentTime).toFixed(2)),
                            })
                          }
                          className="flex min-h-[40px] items-center justify-between rounded-xl border border-white/10 bg-black/35 px-3 text-zinc-200 hover:border-sky-400/50"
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
                          className="flex min-h-[40px] items-center justify-between rounded-xl border border-white/10 bg-black/35 px-3 text-zinc-200 hover:border-sky-400/50"
                        >
                          <span className="text-zinc-400">تا اینجا</span>
                          <span dir="ltr" className="font-latin-mono text-sky-300">
                            {formatTimeDisplay(ov.endTime)}
                          </span>
                        </button>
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
          <input
            ref={fileInputRef}
            type="file"
            accept=".srt,.vtt,.lrc,text/plain"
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
              آپلود فایل زیرنویس (SRT / VTT / LRC)
            </button>

            {translationRaw.trim().length > 0 && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => onTranslationChange('')}
                aria-label="پاک کردن زیرنویس"
                className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-rose-300 hover:bg-rose-500/15"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>

          <textarea
            value={translationRaw}
            disabled={disabled}
            onChange={(e) => onTranslationChange(e.target.value)}
            dir="auto"
            spellCheck={false}
            placeholder={'زیرنویس زمان‌دار را اینجا کپی/پیست کنید...\n\nمثال:\n00:00:01,000 --> 00:00:04,000\nمتن خط اول\n\n00:00:04,500 --> 00:00:08,000\nمتن خط دوم'}
            className="studio-scroll min-h-[220px] flex-1 resize-none rounded-2xl border border-white/12 bg-[#0b0c10] p-3.5 text-base leading-relaxed text-zinc-100 placeholder-zinc-600 focus:border-amber-400 focus:outline-none disabled:opacity-50 sm:text-xs"
          />

          {translationRaw.trim().length > 0 &&
            (translationParsed.cues.length > 0 ? (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                <span>{translationParsed.cues.length} خط زیرنویس شناسایی شد</span>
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
