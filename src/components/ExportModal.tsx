import { useEffect, useId, useRef } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Film,
  Instagram,
  Loader2,
  Scissors,
  Sliders,
  X,
  Youtube,
} from 'lucide-react';
import type {
  AspectRatioKey,
  ExportCompressionMode,
  ExportFps,
  ExportProgress,
  ExportQualityKey,
  ExportSettings,
  MotionLevel,
  TrimRange,
} from '../types/studio';
import {
  EXPORT_QUALITIES,
  getExportDimensions,
  getTargetAudioBitrate,
  getTargetVideoBitrate,
} from '../types/studio';
import { formatDurationMs, formatTimeDisplay } from '../utils/subtitleParser';

interface ExportModalProps {
  isOpen: boolean;
  progress: ExportProgress;
  aspectRatio: AspectRatioKey;
  motionLevel: MotionLevel;
  videoSummaryLabel?: string | null;
  audioDuration: number;
  trimRange: TrimRange;
  settings: ExportSettings;
  onSettingsChange: (patch: Partial<ExportSettings>) => void;
  onTrimRangeChange: (next: TrimRange) => void;
  onStartExport: () => void;
  onReconfigure: () => void;
  onCancel: () => void;
  onClose: () => void;
}

function formatBytes(bytes: number | null): string {
  if (!bytes || bytes <= 0) return '0 MB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function estimateSizeMb(
  quality: ExportQualityKey,
  fps: ExportFps,
  compression: ExportCompressionMode,
  motionLevel: MotionLevel,
  durationSec: number,
): string {
  if (durationSec <= 0) return '0 MB';
  const videoBps = getTargetVideoBitrate(quality, fps, compression, motionLevel);
  const audioBps = getTargetAudioBitrate(quality, compression);
  const bytes = ((videoBps + audioBps) / 8) * durationSec;
  return `~${Math.max(0.2, bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const QUALITY_ORDER: ExportQualityKey[] = ['480p', '720p', '1080p', '1440p'];

const COMPRESSION_OPTIONS: { key: ExportCompressionMode; label: string }[] = [
  { key: 'compact', label: 'فشرده' },
  { key: 'balanced', label: 'متعادل' },
  { key: 'high', label: 'حداکثر' },
];

export function ExportModal({
  isOpen,
  progress,
  aspectRatio,
  motionLevel,
  videoSummaryLabel,
  audioDuration,
  trimRange,
  settings,
  onSettingsChange,
  onTrimRangeChange,
  onStartExport,
  onReconfigure,
  onCancel,
  onClose,
}: ExportModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  const isConfigure = progress.status === 'configure';
  const isActiveRender =
    progress.status === 'preparing' ||
    progress.status === 'rendering' ||
    progress.status === 'finalizing';

  const safeDur = Math.max(0, audioDuration);
  const activeStart = settings.useTrim ? Math.max(0, Math.min(safeDur - 0.5, trimRange.start)) : 0;
  const activeEnd = settings.useTrim
    ? Math.max(activeStart + 0.5, Math.min(safeDur, trimRange.end || safeDur))
    : safeDur;
  const activeClipDuration = Math.max(0, activeEnd - activeStart);

  const selectedDims = getExportDimensions(aspectRatio, settings.quality);
  const targetMbps = (
    getTargetVideoBitrate(settings.quality, settings.fps, settings.compression, motionLevel) /
    1_000_000
  ).toFixed(1);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) dialog.showModal();
    else if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleCancel = (event: Event) => {
      if (isActiveRender) event.preventDefault();
      else onClose();
    };
    const handleClose = () => {
      if (!isActiveRender && isOpen) onClose();
    };
    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
    };
  }, [isActiveRender, isOpen, onClose]);

  const codecLabel =
    progress.encoderLabel ||
    (progress.fileExtension === 'mp4' ? 'MP4 (H.264 High / AAC)' : 'WebM (VP9 / Opus)');

  const nudgeTrim = (edge: 'start' | 'end', delta: number) => {
    if (safeDur <= 0.5) return;
    if (edge === 'start') {
      const nextStart = Math.max(0, Math.min(activeEnd - 0.5, activeStart + delta));
      onTrimRangeChange({ start: Number(nextStart.toFixed(1)), end: activeEnd });
    } else {
      const nextEnd = Math.min(safeDur, Math.max(activeStart + 0.5, activeEnd + delta));
      onTrimRangeChange({ start: activeStart, end: Number(nextEnd.toFixed(1)) });
    }
  };

  const isInstagramPreset =
    settings.quality === '1080p' && settings.fps === 30 && settings.compression === 'compact';
  const isYoutubePreset =
    settings.quality === '1080p' && settings.fps === 30 && settings.compression === 'balanced';

  return (
    <dialog
      ref={dialogRef}
      className="studio-dialog"
      aria-labelledby={titleId}
      {...({ closedby: isActiveRender ? 'none' : 'closerequest' } as Record<string, string>)}
    >
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#12131a] shadow-2xl shadow-black/80">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
                progress.status === 'completed'
                  ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-400'
                  : progress.status === 'error'
                    ? 'border-rose-500/30 bg-rose-500/15 text-rose-400'
                    : 'border-sky-500/30 bg-sky-500/15 text-sky-400'
              }`}
            >
              {progress.status === 'completed' ? (
                <CheckCircle2 className="h-5 w-5" />
              ) : progress.status === 'error' ? (
                <AlertTriangle className="h-5 w-5" />
              ) : (
                <Film className="h-5 w-5" />
              )}
            </div>
            <div>
              <h1 id={titleId} className="text-base font-semibold text-zinc-100">
                {isConfigure
                  ? 'تنظیمات خروجی ویدیو'
                  : progress.status === 'completed'
                    ? 'ویدیو آماده شد!'
                    : progress.status === 'error'
                      ? 'خطا در ساخت ویدیو'
                      : progress.status === 'finalizing'
                        ? 'در حال نهایی‌سازی فایل…'
                        : 'در حال ساخت ویدیو…'}
              </h1>
              <p dir="ltr" className="font-latin-mono text-right text-xs text-zinc-400">
                {isConfigure
                  ? `${selectedDims.width}×${selectedDims.height} • ${settings.fps} FPS • ${targetMbps} Mbps`
                  : `${progress.width}×${progress.height} • ${progress.fps} FPS • ${codecLabel}`}
              </p>
            </div>
          </div>

          {!isActiveRender && (
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن پنجره"
              className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/5 hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="space-y-4 p-5">
          {isConfigure ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onSettingsChange({ quality: '1080p', fps: 30, compression: 'compact' })
                  }
                  className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-right transition ${
                    isInstagramPreset
                      ? 'border-pink-400/60 bg-pink-500/15 text-white'
                      : 'border-white/[0.08] bg-white/[0.025] text-zinc-300 hover:border-white/20'
                  }`}
                >
                  <Instagram className="h-4 w-4 shrink-0 text-pink-400" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold">بهینه برای اینستاگرام</div>
                    <div className="text-[10px] text-zinc-400">1080p • کم‌حجم MP4</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onSettingsChange({ quality: '1080p', fps: 30, compression: 'balanced' })
                  }
                  className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-right transition ${
                    isYoutubePreset
                      ? 'border-sky-400/60 bg-sky-500/15 text-white'
                      : 'border-white/[0.08] bg-white/[0.025] text-zinc-300 hover:border-white/20'
                  }`}
                >
                  <Youtube className="h-4 w-4 shrink-0 text-rose-400" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold">بهینه برای یوتیوب</div>
                    <div className="text-[10px] text-zinc-400">1080p • کیفیت متعادل</div>
                  </div>
                </button>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-zinc-200">وضوح (کیفیت)</span>
                  <span className="text-[11px] font-semibold text-sky-400">
                    حجم تقریبی:{' '}
                    <span className="font-latin-mono">
                      {estimateSizeMb(
                        settings.quality,
                        settings.fps,
                        settings.compression,
                        motionLevel,
                        activeClipDuration,
                      )}
                    </span>
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-2" dir="ltr">
                  {QUALITY_ORDER.map((qKey) => {
                    const q = EXPORT_QUALITIES[qKey];
                    const d = getExportDimensions(aspectRatio, qKey);
                    const active = settings.quality === qKey;
                    return (
                      <button
                        key={qKey}
                        type="button"
                        onClick={() => onSettingsChange({ quality: qKey })}
                        className={`flex flex-col items-start rounded-xl border px-2.5 py-2 text-left transition ${
                          active
                            ? 'border-sky-400/70 bg-sky-500/15 text-white'
                            : 'border-white/[0.08] bg-white/[0.025] text-zinc-300 hover:border-white/20 hover:bg-white/[0.05]'
                        }`}
                      >
                        <span className="text-sm font-bold">{q.label}</span>
                        <span className="font-latin-mono mt-0.5 text-[10px] text-zinc-400">
                          {d.width}×{d.height}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="space-y-1.5 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                  <div className="text-[11px] font-semibold text-zinc-300">حجم و فشرده‌سازی</div>
                  <div className="grid grid-cols-3 gap-1 rounded-lg bg-black/40 p-1">
                    {COMPRESSION_OPTIONS.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => onSettingsChange({ compression: opt.key })}
                        className={`rounded-md py-1 text-[11px] font-semibold transition ${
                          settings.compression === opt.key
                            ? 'bg-sky-500 text-zinc-950'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                  <div className="text-[11px] font-semibold text-zinc-300">نرخ فریم (FPS)</div>
                  <div className="grid grid-cols-3 gap-1 rounded-lg bg-black/40 p-1" dir="ltr">
                    {([24, 30, 60] as ExportFps[]).map((fpsOpt) => (
                      <button
                        key={fpsOpt}
                        type="button"
                        onClick={() => onSettingsChange({ fps: fpsOpt })}
                        className={`font-latin-mono rounded-md py-1 text-[11px] font-semibold transition ${
                          settings.fps === fpsOpt
                            ? 'bg-sky-500 text-zinc-950'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {fpsOpt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                    <Scissors className="h-3.5 w-3.5 text-amber-400" />
                    بازه آهنگ در خروجی
                  </span>

                  <div className="flex gap-1 rounded-lg bg-black/40 p-1">
                    <button
                      type="button"
                      onClick={() => onSettingsChange({ useTrim: false })}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                        !settings.useTrim
                          ? 'bg-white font-semibold text-zinc-950'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      کل آهنگ
                    </button>
                    <button
                      type="button"
                      onClick={() => onSettingsChange({ useTrim: true })}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                        settings.useTrim
                          ? 'bg-amber-400 font-semibold text-zinc-950'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      بازه انتخابی
                    </button>
                  </div>
                </div>

                {settings.useTrim ? (
                  <div className="space-y-3 border-t border-white/[0.06] pt-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-zinc-400">از</span>
                          <span className="font-latin-mono text-amber-300">
                            {formatTimeDisplay(activeStart, true)}
                          </span>
                        </div>
                        <input
                          type="range"
                          dir="ltr"
                          min={0}
                          max={Math.max(0, activeEnd - 0.5)}
                          step={0.1}
                          value={activeStart}
                          onChange={(e) =>
                            onTrimRangeChange({ start: Number(e.target.value), end: activeEnd })
                          }
                          aria-label="شروع بازه خروجی"
                          className="studio-slider w-full"
                        />
                        <div className="flex gap-1" dir="ltr">
                          <button
                            type="button"
                            onClick={() => nudgeTrim('start', -0.5)}
                            className="font-latin-mono flex-1 rounded-md bg-white/[0.06] py-0.5 text-[10px] text-zinc-300 hover:bg-white/10"
                          >
                            -0.5s
                          </button>
                          <button
                            type="button"
                            onClick={() => nudgeTrim('start', 0.5)}
                            className="font-latin-mono flex-1 rounded-md bg-white/[0.06] py-0.5 text-[10px] text-zinc-300 hover:bg-white/10"
                          >
                            +0.5s
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-zinc-400">تا</span>
                          <span className="font-latin-mono text-amber-300">
                            {formatTimeDisplay(activeEnd, true)}
                          </span>
                        </div>
                        <input
                          type="range"
                          dir="ltr"
                          min={Math.min(safeDur, activeStart + 0.5)}
                          max={safeDur}
                          step={0.1}
                          value={activeEnd}
                          onChange={(e) =>
                            onTrimRangeChange({ start: activeStart, end: Number(e.target.value) })
                          }
                          aria-label="پایان بازه خروجی"
                          className="studio-slider w-full"
                        />
                        <div className="flex gap-1" dir="ltr">
                          <button
                            type="button"
                            onClick={() => nudgeTrim('end', -0.5)}
                            className="font-latin-mono flex-1 rounded-md bg-white/[0.06] py-0.5 text-[10px] text-zinc-300 hover:bg-white/10"
                          >
                            -0.5s
                          </button>
                          <button
                            type="button"
                            onClick={() => nudgeTrim('end', 0.5)}
                            className="font-latin-mono flex-1 rounded-md bg-white/[0.06] py-0.5 text-[10px] text-zinc-300 hover:bg-white/10"
                          >
                            +0.5s
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between rounded-lg bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200">
                      <span dir="ltr" className="font-latin-mono">
                        {formatTimeDisplay(activeStart, true)} → {formatTimeDisplay(activeEnd, true)}
                      </span>
                      <span className="font-latin-mono font-semibold">
                        {activeClipDuration.toFixed(1)}s
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-zinc-400">
                    کل آهنگ (<span className="font-latin-mono text-zinc-200">00:00</span> تا{' '}
                    <span className="font-latin-mono text-zinc-200">{formatTimeDisplay(safeDur)}</span>).
                    {videoSummaryLabel && (
                      <>
                        {' '}
                        <span className="text-sky-300">{videoSummaryLabel}.</span>
                      </>
                    )}
                  </p>
                )}
              </div>
            </>
          ) : progress.status === 'error' ? (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">
              {progress.errorMessage || 'امکان ساخت ویدیو در این مرورگر وجود ندارد.'}
            </div>
          ) : (
            <>
              <div className="space-y-2.5">
                <div className="flex items-baseline justify-between text-xs">
                  <span className="flex items-center gap-2 font-medium text-zinc-300">
                    {isActiveRender && <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />}
                    {progress.status === 'preparing'
                      ? 'در حال آماده‌سازی صدا، ویدیو و فونت‌ها…'
                      : progress.status === 'finalizing'
                        ? 'در حال بسته‌بندی فایل MP4…'
                        : progress.status === 'completed'
                          ? 'دانلود فایل به‌صورت خودکار آغاز شد'
                          : `رندر ثانیه ${formatTimeDisplay(progress.currentTime, true)} از ${formatTimeDisplay(progress.clipEnd, true)}`}
                  </span>
                  <span className="font-latin-mono text-sm font-semibold tabular-nums text-sky-400">
                    {progress.percent}%
                  </span>
                </div>

                <div className="relative h-3 overflow-hidden rounded-full bg-white/10" dir="ltr">
                  <div
                    className={`h-full rounded-full transition-[width] duration-150 ${
                      progress.status === 'completed'
                        ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                        : 'bg-gradient-to-r from-sky-500 via-indigo-500 to-amber-400'
                    }`}
                    style={{ width: `${Math.max(2, progress.percent)}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-white/[0.07] bg-black/30 px-3.5 py-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500">
                    <Clock className="h-3 w-3" />
                    زمان گذشته
                  </div>
                  <div className="font-latin-mono mt-1 text-sm font-semibold tabular-nums text-zinc-200">
                    {formatDurationMs(progress.elapsedMs)}
                  </div>
                </div>

                <div className="rounded-xl border border-white/[0.07] bg-black/30 px-3.5 py-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500">
                    <Clock className="h-3 w-3" />
                    باقیمانده
                  </div>
                  <div className="font-latin-mono mt-1 text-sm font-semibold tabular-nums text-zinc-200">
                    {progress.status === 'completed' ? '00:00' : formatDurationMs(progress.remainingMs)}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-white/[0.07] bg-black/25 px-3.5 py-2.5 text-xs text-zinc-400">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-latin-mono truncate text-zinc-200" title={progress.fileName}>
                    {progress.fileName}
                  </span>
                  {progress.fileSizeBytes !== null && (
                    <span className="font-latin-mono shrink-0 rounded-md bg-white/10 px-2 py-0.5 text-[11px] text-zinc-200">
                      {formatBytes(progress.fileSizeBytes)}
                    </span>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-white/[0.07] bg-black/25 px-5 py-3.5">
          {isConfigure ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-zinc-300 transition hover:bg-white/[0.08]"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={onStartExport}
                autoFocus
                className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-zinc-950 shadow-lg shadow-sky-500/20 transition hover:bg-sky-400"
              >
                <Download className="h-3.5 w-3.5" />
                شروع خروجی ({EXPORT_QUALITIES[settings.quality].label})
              </button>
            </>
          ) : isActiveRender ? (
            <button
              type="button"
              onClick={onCancel}
              autoFocus
              className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/25"
            >
              توقف ساخت ویدیو
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onReconfigure}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-zinc-300 transition hover:bg-white/[0.08]"
              >
                <Sliders className="h-3.5 w-3.5" />
                تغییر کیفیت / بازه
              </button>

              {progress.status === 'completed' && progress.downloadUrl && (
                <a
                  href={progress.downloadUrl}
                  download={progress.fileName}
                  className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-sky-400"
                >
                  <Download className="h-3.5 w-3.5" />
                  دانلود دوباره
                </a>
              )}

              <button
                type="button"
                onClick={onClose}
                autoFocus
                className="rounded-xl border border-white/10 bg-white/[0.08] px-4 py-2 text-xs font-semibold text-zinc-100 transition hover:bg-white/15"
              >
                بستن
              </button>
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}
