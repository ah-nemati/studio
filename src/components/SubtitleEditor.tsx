import { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Clock,
  Copy,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FileCode2,
  List,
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
  getActiveCue,
  resolveTextDirection,
  serializeCuesToSrt,
} from '../utils/subtitleParser';
import { FontPicker } from './FontPicker';

type EditorTab = 'original' | 'translation' | 'overlays';
type SubtitleEditMode = 'visual' | 'raw';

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

const DIRECTION_OPTIONS: { key: TextDirection; label: string }[] = [
  { key: 'auto', label: 'خودکار' },
  { key: 'rtl', label: 'راست‌به‌چپ' },
  { key: 'ltr', label: 'چپ‌به‌راست' },
];

function downloadSrtFile(cues: SubtitleCue[], fileName: string): void {
  const content = serializeCuesToSrt(cues);
  if (!content) return;
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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
  onDuplicateOverlay,
  onDeleteOverlay,
  onSelectOverlay,
  onSeekToTime,
  onNextStep,
}: SubtitleEditorProps) {
  const [activeTab, setActiveTab] = useState<EditorTab>('translation');
  const [editMode, setEditMode] = useState<SubtitleEditMode>('visual');
  const [showPlainPaste, setShowPlainPaste] = useState(false);
  const [plainDraft, setPlainDraft] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isOverlayTab = activeTab === 'overlays';
  const trackKey: TrackKey = activeTab === 'original' ? 'original' : 'translation';
  const isTranslation = trackKey === 'translation';
  const currentRaw = isTranslation ? translationRaw : originalRaw;
  const currentParsed = isTranslation ? translationParsed : originalParsed;
  const currentDirection = isTranslation ? translationDirection : originalDirection;
  const activeCue = getActiveCue(currentParsed.cues, currentTime);

  const safeDur = Math.max(1, audioDuration || 30);
  const rangeStart = Math.max(0, trimRange.start || 0);
  const rangeEnd = trimRange.end > rangeStart + 0.5 ? trimRange.end : safeDur;

  const updateCurrentTrackRaw = (value: string, fileNameHint?: string) => {
    if (isTranslation) {
      onTranslationChange(value, fileNameHint);
    } else {
      onOriginalChange(value, fileNameHint);
    }
  };

  const commitCues = (nextCues: SubtitleCue[]) => {
    const serialized = serializeCuesToSrt(nextCues);
    updateCurrentTrackRaw(serialized, isTranslation ? 'translation.srt' : 'original.srt');
  };

  const handleAddCueAtPlayhead = () => {
    const start = Math.max(0, Math.min(safeDur - 0.5, currentTime));
    const end = Math.min(safeDur, start + 3.5);
    const newCue: SubtitleCue = {
      id: `new-${Date.now()}`,
      index: currentParsed.cues.length + 1,
      startTime: Number(start.toFixed(2)),
      endTime: Number(Math.max(start + 0.6, end).toFixed(2)),
      text: isTranslation ? 'متن زیرنویس جدید…' : 'New lyric line…',
    };
    commitCues([...currentParsed.cues, newCue]);
  };

  const handleUpdateCue = (idx: number, patch: Partial<SubtitleCue>) => {
    const next = currentParsed.cues.map((cue, i) => {
      if (i !== idx) return cue;
      const merged = { ...cue, ...patch };
      if (merged.endTime <= merged.startTime + 0.1) {
        merged.endTime = Number((merged.startTime + 0.5).toFixed(2));
      }
      return merged;
    });
    commitCues(next);
  };

  const handleDeleteCue = (idx: number) => {
    const next = currentParsed.cues.filter((_, i) => i !== idx);
    commitCues(next);
  };

  const handleApplyPlainLyrics = () => {
    const generated = generateCuesFromPlainLines(plainDraft, rangeStart, rangeEnd);
    if (generated.length === 0) return;
    commitCues(generated);
    setPlainDraft('');
    setShowPlainPaste(false);
  };

  const handleFileRead = async (file: File) => {
    const text = await file.text();
    updateCurrentTrackRaw(text, file.name);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragOver(false);
    if (disabled) return;
    const file = event.dataTransfer.files?.[0];
    if (file) void handleFileRead(file);
  };

  const addStarterOverlay = (preset: 'title' | 'artist' | 'watermark' | 'custom') => {
    const baseStyle = { ...DEFAULT_TEXT_OVERLAY_STYLE };
    let overlay: TextOverlay;
    if (preset === 'title') {
      overlay = {
        id: createOverlayId(),
        text: 'عنوان آهنگ',
        alwaysVisible: true,
        startTime: rangeStart,
        endTime: rangeEnd,
        position: { x: 0.5, y: 0.14 },
        style: {
          ...baseStyle,
          fontFamily: 'Lalezar',
          fontSize: 68,
          fontWeight: 400,
          textColor: '#ffffff',
          textGlow: 28,
          boxOpacity: 0,
        },
        fadeDuration: 0.35,
        direction: 'auto',
        visible: true,
      };
    } else if (preset === 'artist') {
      overlay = {
        id: createOverlayId(),
        text: 'نام خواننده',
        alwaysVisible: true,
        startTime: rangeStart,
        endTime: rangeEnd,
        position: { x: 0.5, y: 0.22 },
        style: {
          ...baseStyle,
          fontFamily: 'Vazirmatn',
          fontSize: 36,
          fontWeight: 600,
          textColor: '#fde68a',
          textGlow: 0,
          boxOpacity: 0,
        },
        fadeDuration: 0.35,
        direction: 'auto',
        visible: true,
      };
    } else if (preset === 'watermark') {
      overlay = {
        id: createOverlayId(),
        text: '@yourchannel',
        alwaysVisible: true,
        startTime: rangeStart,
        endTime: rangeEnd,
        position: { x: 0.84, y: 0.08 },
        style: {
          ...baseStyle,
          fontFamily: 'Montserrat',
          fontSize: 28,
          fontWeight: 600,
          letterSpacing: 1.5,
          textColor: '#e2e8f0',
          textGlow: 0,
          boxColor: '#09090b',
          boxOpacity: 42,
          paddingX: 20,
          paddingY: 8,
          borderRadius: 999,
        },
        fadeDuration: 0.2,
        direction: 'ltr',
        visible: true,
      };
    } else {
      const start = Math.max(0, Math.min(safeDur - 0.5, currentTime));
      overlay = {
        id: createOverlayId(),
        text: 'متن دلخواه روی ویدیو',
        alwaysVisible: false,
        startTime: Number(start.toFixed(1)),
        endTime: Number(Math.min(safeDur, start + 5).toFixed(1)),
        position: { x: 0.5, y: 0.45 },
        style: {
          ...baseStyle,
          fontFamily: 'Gulzar',
          fontSize: 58,
          fontWeight: 400,
          textColor: '#fef08a',
          textGlow: 20,
          boxOpacity: 0,
        },
        fadeDuration: 0.25,
        direction: 'auto',
        visible: true,
      };
    }
    onAddOverlay(overlay);
    onSelectOverlay(overlay.id);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col p-4">
      {/* 3-Tab Switcher */}
      <div
        role="tablist"
        aria-label="بخش‌های متن و زیرنویس"
        className="grid grid-cols-3 gap-1 rounded-xl bg-white/[0.04] p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'original'}
          onClick={() => setActiveTab('original')}
          className={`flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-[11px] font-semibold transition ${
            activeTab === 'original'
              ? 'bg-sky-500/20 text-sky-300 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <span>متن اصلی</span>
          <span className="font-latin-mono rounded-full bg-black/30 px-1.5 text-[10px]">
            {originalParsed.cues.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'translation'}
          onClick={() => setActiveTab('translation')}
          className={`flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-[11px] font-semibold transition ${
            activeTab === 'translation'
              ? 'bg-amber-500/20 text-amber-300 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <span>ترجمه فارسی</span>
          <span className="font-latin-mono rounded-full bg-black/30 px-1.5 text-[10px]">
            {translationParsed.cues.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'overlays'}
          onClick={() => setActiveTab('overlays')}
          className={`flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-[11px] font-semibold transition ${
            activeTab === 'overlays'
              ? 'bg-purple-500/20 text-purple-300 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <span>متن آزاد</span>
          <span className="font-latin-mono rounded-full bg-black/30 px-1.5 text-[10px]">
            {textOverlays.length}
          </span>
        </button>
      </div>

      {/* Custom Text Overlays Tab */}
      {isOverlayTab ? (
        <div className="mt-3.5 flex min-h-0 flex-1 flex-col gap-3">
          <div className="space-y-2">
            <span className="block text-[11px] font-medium text-zinc-400">
              افزودن سریع عنوان، خواننده یا واترمارک روی ویدیو:
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={disabled}
                onClick={() => addStarterOverlay('title')}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-purple-400/35 bg-purple-500/12 px-2.5 py-2 text-xs font-semibold text-purple-200 transition hover:bg-purple-500/20 disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                عنوان آهنگ
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => addStarterOverlay('artist')}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/[0.08] disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5 text-amber-300" />
                نام خواننده
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => addStarterOverlay('watermark')}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/[0.08] disabled:opacity-40"
              >
                <Type className="h-3.5 w-3.5 text-sky-300" />
                واترمارک @id
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => addStarterOverlay('custom')}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/[0.08] disabled:opacity-40"
              >
                <Sparkles className="h-3.5 w-3.5 text-purple-300" />
                متن زمان‌دار
              </button>
            </div>
          </div>

          <div className="studio-scroll min-h-0 flex-1 space-y-2.5 overflow-y-auto pl-0.5">
            {textOverlays.length === 0 ? (
              <div className="flex h-36 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/10 px-4 text-center text-xs text-zinc-500">
                <Type className="h-6 w-6 text-zinc-600" />
                <span>هنوز متن آزادی اضافه نکرده‌اید. روی یکی از دکمه‌های بالا بزنید.</span>
              </div>
            ) : (
              textOverlays.map((ov, idx) => {
                const selected = ov.id === selectedOverlayId;
                const isRTL = resolveTextDirection(ov.text, ov.direction, true);
                return (
                  <div
                    key={ov.id}
                    onClick={() => onSelectOverlay(ov.id)}
                    className={`space-y-2.5 rounded-2xl border p-3 transition ${
                      selected
                        ? 'border-purple-400/55 bg-purple-500/[0.08]'
                        : 'border-white/[0.07] bg-white/[0.02] hover:border-white/15'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-purple-300">
                        متن #{idx + 1}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateOverlay(ov.id, { visible: !ov.visible });
                          }}
                          title={ov.visible ? 'پنهان کردن' : 'نمایش دادن'}
                          className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-zinc-100"
                        >
                          {ov.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5 text-zinc-600" />}
                        </button>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDuplicateOverlay(ov.id);
                          }}
                          title="کپی متن"
                          className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-sky-300"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteOverlay(ov.id);
                          }}
                          title="حذف متن"
                          className="rounded-lg p-1 text-zinc-400 hover:bg-rose-500/15 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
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
                      className="w-full resize-none rounded-xl border border-white/10 bg-[#0b0c10] px-3 py-2 text-xs text-zinc-100 placeholder-zinc-600 focus:border-purple-400 focus:outline-none"
                    />

                    {/* Timing Switch */}
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-1 rounded-lg bg-black/40 p-0.5 text-[11px]">
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => onUpdateOverlay(ov.id, { alwaysVisible: true })}
                          className={`rounded-md py-1 font-medium transition ${
                            ov.alwaysVisible
                              ? 'bg-purple-500 text-zinc-950 font-semibold'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          در کل ویدیو
                        </button>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => onUpdateOverlay(ov.id, { alwaysVisible: false })}
                          className={`rounded-md py-1 font-medium transition ${
                            !ov.alwaysVisible
                              ? 'bg-purple-500 text-zinc-950 font-semibold'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          بازه دلخواه
                        </button>
                      </div>

                      {!ov.alwaysVisible && (
                        <div className="grid grid-cols-2 gap-2 text-[10px]">
                          <div className="flex items-center justify-between gap-1 rounded-lg border border-white/10 bg-black/35 px-2 py-1">
                            <span className="text-zinc-400">از</span>
                            <span className="font-latin-mono text-zinc-100">
                              {formatTimeDisplay(ov.startTime, true)}
                            </span>
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() =>
                                onUpdateOverlay(ov.id, {
                                  startTime: Number(
                                    Math.min(ov.endTime - 0.3, currentTime).toFixed(2),
                                  ),
                                })
                              }
                              className="rounded bg-white/10 px-1.5 py-0.5 text-zinc-200 hover:bg-purple-400 hover:text-zinc-950"
                            >
                              اینجا
                            </button>
                          </div>
                          <div className="flex items-center justify-between gap-1 rounded-lg border border-white/10 bg-black/35 px-2 py-1">
                            <span className="text-zinc-400">تا</span>
                            <span className="font-latin-mono text-zinc-100">
                              {formatTimeDisplay(ov.endTime, true)}
                            </span>
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() =>
                                onUpdateOverlay(ov.id, {
                                  endTime: Number(
                                    Math.max(ov.startTime + 0.3, currentTime).toFixed(2),
                                  ),
                                })
                              }
                              className="rounded bg-white/10 px-1.5 py-0.5 text-zinc-200 hover:bg-purple-400 hover:text-zinc-950"
                            >
                              اینجا
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Inline Font Picker + Quick Size */}
                    <div className="grid grid-cols-3 items-end gap-2">
                      <div className="col-span-2">
                        <FontPicker
                          value={ov.style.fontFamily}
                          disabled={disabled}
                          onChange={(fontFamily) => onUpdateOverlayStyle(ov.id, { fontFamily })}
                        />
                      </div>
                      <label className="space-y-1 text-[11px] text-zinc-400">
                        <span>اندازه</span>
                        <input
                          type="number"
                          min={18}
                          max={140}
                          dir="ltr"
                          disabled={disabled}
                          value={ov.style.fontSize}
                          onChange={(e) =>
                            onUpdateOverlayStyle(ov.id, {
                              fontSize: Math.max(18, Math.min(140, Number(e.target.value) || 40)),
                            })
                          }
                          className="font-latin-mono w-full rounded-xl border border-white/10 bg-[#0b0c10] px-2.5 py-2 text-center text-xs text-zinc-100 focus:border-purple-400 focus:outline-none"
                        />
                      </label>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        /* Subtitle Track Tabs (متن اصلی & ترجمه فارسی) */
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          className={`mt-3 flex min-h-0 flex-1 flex-col gap-2.5 rounded-2xl transition ${
            isDragOver ? 'ring-2 ring-sky-400/60' : ''
          }`}
        >
          {/* Mode & File Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="inline-flex items-center gap-0.5 rounded-lg bg-black/40 p-0.5">
              <button
                type="button"
                onClick={() => setEditMode('visual')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                  editMode === 'visual'
                    ? 'bg-white/15 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <List className="h-3 w-3" />
                ساده
              </button>
              <button
                type="button"
                onClick={() => setEditMode('raw')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                  editMode === 'raw'
                    ? 'bg-white/15 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <FileCode2 className="h-3 w-3" />
                فایل SRT
              </button>
            </div>

            <div className="flex items-center gap-1">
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
                title="وارد کردن فایل زیرنویس .srt / .vtt / .lrc"
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-zinc-200 hover:border-sky-400/50 hover:bg-white/[0.08] disabled:opacity-40"
              >
                <Upload className="h-3 w-3 text-sky-400" />
                آپلود
              </button>
              {currentParsed.cues.length > 0 && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    downloadSrtFile(
                      currentParsed.cues,
                      isTranslation ? 'persian-subtitle.srt' : 'original-lyrics.srt',
                    )
                  }
                  title="دانلود فایل SRT"
                  className="inline-flex items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-zinc-300 hover:bg-white/[0.08] disabled:opacity-40"
                >
                  <Download className="h-3 w-3" />
                </button>
              )}
              <button
                type="button"
                disabled={disabled || !currentRaw.trim()}
                onClick={() => updateCurrentTrackRaw('')}
                title="پاک کردن کل متن این لاین"
                className="inline-flex items-center justify-center rounded-lg p-1.5 text-zinc-400 hover:bg-white/5 hover:text-rose-400 disabled:opacity-35"
              >
                <Eraser className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Direction Selector */}
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-zinc-500">جهت نوشتار:</span>
            <div className="flex gap-1 rounded-lg bg-black/35 p-0.5">
              {DIRECTION_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => onDirectionChange(trackKey, opt.key)}
                  className={`rounded-md px-2 py-0.5 text-[10px] font-medium transition ${
                    currentDirection === opt.key
                      ? 'bg-white/15 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {currentParsed.warnings.length > 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span className="line-clamp-2">{currentParsed.warnings[0]}</span>
            </div>
          )}

          {editMode === 'raw' ? (
            <div className="flex min-h-0 flex-1 flex-col gap-2">
              <textarea
                value={currentRaw}
                disabled={disabled}
                onChange={(e) => updateCurrentTrackRaw(e.target.value)}
                dir={isTranslation ? 'rtl' : 'ltr'}
                spellCheck={false}
                placeholder={
                  isTranslation
                    ? 'فایل SRT / VTT / LRC را بکشید یا اینجا پیست کنید...'
                    : 'Paste timed .SRT, .VTT, or .LRC lyrics here...'
                }
                className={`studio-scroll min-h-[160px] flex-1 resize-none rounded-xl border border-white/10 bg-[#0b0c10] p-3 text-xs leading-relaxed text-zinc-100 placeholder-zinc-600 focus:border-sky-500 focus:outline-none disabled:opacity-50 ${
                  isTranslation ? 'text-right' : 'font-latin-mono text-left'
                }`}
              />
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col gap-2">
              {/* Quick Actions for Simple Visual Subtitle Editing */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={handleAddCueAtPlayhead}
                  className="inline-flex items-center justify-center gap-1 rounded-xl border border-sky-400/35 bg-sky-500/12 px-2.5 py-2 text-[11px] font-semibold text-sky-200 transition hover:bg-sky-500/20 disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                  افزودن خط اینجا
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => setShowPlainPaste((p) => !p)}
                  className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2.5 py-2 text-[11px] font-medium transition disabled:opacity-40 ${
                    showPlainPaste
                      ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                      : 'border-white/10 bg-white/[0.04] text-zinc-200 hover:bg-white/[0.08]'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                  زمان‌بندی خودکار متن
                </button>
              </div>

              {showPlainPaste && (
                <div className="space-y-2 rounded-xl border border-amber-400/30 bg-amber-500/[0.06] p-3">
                  <p className="text-[11px] text-amber-100/90">
                    متن ساده شعر یا زیرنویس را خط‌به‌خط پیست کنید تا خودکار روی بازه آهنگ ({formatTimeDisplay(rangeStart)} تا {formatTimeDisplay(rangeEnd)}) پخش شود:
                  </p>
                  <textarea
                    value={plainDraft}
                    rows={4}
                    dir={isTranslation ? 'rtl' : 'auto'}
                    onChange={(e) => setPlainDraft(e.target.value)}
                    placeholder={isTranslation ? 'خط اول زیرنویس...\nخط دوم زیرنویس...' : 'Line one...\nLine two...'}
                    className="studio-scroll w-full resize-none rounded-lg border border-white/10 bg-[#0b0c10] p-2 text-xs text-zinc-100 focus:border-amber-400 focus:outline-none"
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowPlainPaste(false)}
                      className="rounded-lg px-2.5 py-1 text-[11px] text-zinc-400 hover:bg-white/5"
                    >
                      انصراف
                    </button>
                    <button
                      type="button"
                      disabled={!plainDraft.trim()}
                      onClick={handleApplyPlainLyrics}
                      className="rounded-lg bg-amber-400 px-3 py-1 text-[11px] font-semibold text-zinc-950 hover:bg-amber-300 disabled:opacity-40"
                    >
                      ساخت زیرنویس
                    </button>
                  </div>
                </div>
              )}

              {/* Scrollable Inline Cue Cards */}
              <div className="studio-scroll min-h-0 flex-1 space-y-2 overflow-y-auto pl-0.5">
                {currentParsed.cues.length === 0 ? (
                  <div className="flex h-32 flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-white/10 px-4 text-center text-xs text-zinc-500">
                    <Clock className="h-5 w-5 text-zinc-600" />
                    <span>هنوز زیرنویسی نیست. فایل آپلود کنید یا دکمه «افزودن خط اینجا» را بزنید.</span>
                  </div>
                ) : (
                  currentParsed.cues.map((cue, idx) => {
                    const isActive = activeCue?.id === cue.id;
                    const lineRTL = resolveTextDirection(cue.text, currentDirection, isTranslation);
                    return (
                      <div
                        key={`${cue.id}-${idx}`}
                        className={`space-y-2 rounded-xl border p-2.5 transition ${
                          isActive
                            ? isTranslation
                              ? 'border-amber-400/55 bg-amber-500/10'
                              : 'border-sky-400/55 bg-sky-500/10'
                            : 'border-white/[0.06] bg-white/[0.02] hover:border-white/15'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              onSeekToTime(
                                cue.startTime + Math.min(0.2, (cue.endTime - cue.startTime) * 0.4),
                              )
                            }
                            dir="ltr"
                            className="font-latin-mono rounded-md bg-black/35 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-white/10 hover:text-white"
                            title="پرش به این خط"
                          >
                            #{cue.index} • {formatTimeDisplay(cue.startTime, true)} →{' '}
                            {formatTimeDisplay(cue.endTime, true)}
                          </button>

                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => handleDeleteCue(idx)}
                            title="حذف این خط"
                            className="rounded p-1 text-zinc-500 hover:bg-rose-500/15 hover:text-rose-300"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>

                        <textarea
                          rows={2}
                          dir={lineRTL ? 'rtl' : 'ltr'}
                          disabled={disabled}
                          value={cue.text}
                          onChange={(e) => handleUpdateCue(idx, { text: e.target.value })}
                          className={`w-full resize-none rounded-lg border border-white/[0.08] bg-[#0b0c10] px-2.5 py-1.5 text-xs leading-relaxed text-zinc-100 focus:border-sky-400 focus:outline-none ${
                            lineRTL ? 'text-right' : 'text-left'
                          }`}
                        />

                        <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                          <div className="flex items-center justify-between rounded-lg bg-black/35 px-1.5 py-1">
                            <span className="text-zinc-500">شروع</span>
                            <input
                              type="number"
                              step={0.1}
                              min={0}
                              dir="ltr"
                              disabled={disabled}
                              value={Number(cue.startTime.toFixed(2))}
                              onChange={(e) =>
                                handleUpdateCue(idx, {
                                  startTime: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="font-latin-mono w-12 bg-transparent text-center text-[10px] text-zinc-200 focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() =>
                                handleUpdateCue(idx, {
                                  startTime: Number(
                                    Math.min(cue.endTime - 0.2, currentTime).toFixed(2),
                                  ),
                                })
                              }
                              className="rounded bg-white/10 px-1 py-0.5 text-zinc-300 hover:bg-sky-400 hover:text-zinc-950"
                            >
                              اینجا
                            </button>
                          </div>

                          <div className="flex items-center justify-between rounded-lg bg-black/35 px-1.5 py-1">
                            <span className="text-zinc-500">پایان</span>
                            <input
                              type="number"
                              step={0.1}
                              min={0.2}
                              dir="ltr"
                              disabled={disabled}
                              value={Number(cue.endTime.toFixed(2))}
                              onChange={(e) =>
                                handleUpdateCue(idx, {
                                  endTime: Math.max(cue.startTime + 0.2, Number(e.target.value) || 1),
                                })
                              }
                              className="font-latin-mono w-12 bg-transparent text-center text-[10px] text-zinc-200 focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() =>
                                handleUpdateCue(idx, {
                                  endTime: Number(
                                    Math.max(cue.startTime + 0.2, currentTime).toFixed(2),
                                  ),
                                })
                              }
                              className="rounded bg-white/10 px-1 py-0.5 text-zinc-300 hover:bg-amber-400 hover:text-zinc-950"
                            >
                              اینجا
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {onNextStep && (
        <div className="mt-3 pt-1">
          <button
            type="button"
            onClick={onNextStep}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-4 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-white/[0.1]"
          >
            مرحله بعد: انتخاب فونت و ظاهر
            <ArrowRight className="h-3.5 w-3.5 rotate-180" />
          </button>
        </div>
      )}
    </div>
  );
}
