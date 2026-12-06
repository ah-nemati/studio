import { useEffect, useId, useRef } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Film,
  Loader2,
  X,
} from 'lucide-react';
import type { AspectRatioKey, ExportProgress } from '../types/studio';
import { ASPECT_RATIOS } from '../types/studio';
import { formatDurationMs, formatTimeDisplay } from '../utils/subtitleParser';

interface ExportModalProps {
  isOpen: boolean;
  progress: ExportProgress;
  aspectRatio: AspectRatioKey;
  onCancel: () => void;
  onClose: () => void;
}

function formatBytes(bytes: number | null): string {
  if (!bytes || bytes <= 0) return '0 MB';
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ExportModal({
  isOpen,
  progress,
  aspectRatio,
  onCancel,
  onClose,
}: ExportModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const dims = ASPECT_RATIOS[aspectRatio];

  const isActiveRender =
    progress.status === 'preparing' ||
    progress.status === 'rendering' ||
    progress.status === 'finalizing';

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Prevent accidental Esc dismissal while rendering; allow normal close once done/error/cancelled
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleCancel = (event: Event) => {
      if (isActiveRender) {
        event.preventDefault();
      } else {
        onClose();
      }
    };

    const handleClose = () => {
      if (!isActiveRender && isOpen) {
        onClose();
      }
    };

    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
    };
  }, [isActiveRender, isOpen, onClose]);

  const codecLabel = progress.fileExtension === 'mp4' ? 'MP4 (H.264 / AAC)' : 'WebM (VP9 / Opus)';

  return (
    <dialog
      ref={dialogRef}
      className="studio-dialog"
      aria-labelledby={titleId}
      {...({ closedby: isActiveRender ? 'none' : 'closerequest' } as Record<string, string>)}
    >
      <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/95 shadow-2xl shadow-black/70">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800/80 px-5 py-4">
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
                {progress.status === 'completed'
                  ? 'Export Complete'
                  : progress.status === 'error'
                    ? 'Export Failed'
                    : progress.status === 'finalizing'
                      ? 'Finalizing Video File…'
                      : 'Rendering Lyric Video'}
              </h1>
              <p className="text-xs text-zinc-400">
                {dims.width}×{dims.height} • 30 FPS • {codecLabel}
              </p>
            </div>
          </div>

          {!isActiveRender && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close export modal"
              className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="space-y-5 p-5">
          {progress.status === 'error' ? (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">
              {progress.errorMessage || 'Unable to export video in this browser.'}
            </div>
          ) : (
            <>
              {/* Progress Bar */}
              <div className="space-y-2.5">
                <div className="flex items-baseline justify-between text-xs">
                  <span className="flex items-center gap-2 font-medium text-zinc-300">
                    {isActiveRender && <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />}
                    {progress.status === 'preparing'
                      ? 'Initializing audio & 30 FPS canvas stream…'
                      : progress.status === 'finalizing'
                        ? 'Encoding final container chunks…'
                        : progress.status === 'completed'
                          ? 'Download started automatically'
                          : `Recording ${formatTimeDisplay(progress.currentTime)} / ${formatTimeDisplay(progress.totalDuration)}`}
                  </span>
                  <span className="font-mono text-sm font-semibold tabular-nums text-sky-400">
                    {progress.percent}%
                  </span>
                </div>

                <div className="relative h-3 overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className={`h-full rounded-full transition-[width] duration-150 ${
                      progress.status === 'completed'
                        ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                        : 'bg-gradient-to-r from-sky-500 via-indigo-500 to-amber-400'
                    }`}
                    style={{ width: `${Math.max(2, progress.percent)}%` }}
                  />
                </div>
                <progress
                  className="sr-only"
                  max={100}
                  value={progress.percent}
                  aria-label="Video export progress"
                />
              </div>

              {/* Telemetry Stats */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 px-3.5 py-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                    <Clock className="h-3 w-3" />
                    Elapsed
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-zinc-200">
                    {formatDurationMs(progress.elapsedMs)}
                  </div>
                </div>

                <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 px-3.5 py-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                    <Clock className="h-3 w-3" />
                    Remaining
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-zinc-200">
                    {progress.status === 'completed'
                      ? '00:00'
                      : formatDurationMs(progress.remainingMs)}
                  </div>
                </div>
              </div>

              {/* Output Info */}
              <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/50 px-3.5 py-2.5 text-xs text-zinc-400">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-zinc-300" title={progress.fileName}>
                    {progress.fileName}
                  </span>
                  {progress.fileSizeBytes !== null && (
                    <span className="shrink-0 rounded-md bg-zinc-800 px-2 py-0.5 font-mono text-[11px] text-zinc-300">
                      {formatBytes(progress.fileSizeBytes)}
                    </span>
                  )}
                </div>
                {isActiveRender && (
                  <p className="mt-1.5 text-[11px] text-zinc-500">
                    Real-time Web Audio + Canvas capture is running. Keep this browser tab active for
                    smooth 30 FPS synchronization.
                  </p>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2.5 border-t border-zinc-800/80 bg-zinc-950/50 px-5 py-3.5">
          {isActiveRender ? (
            <button
              type="button"
              onClick={onCancel}
              autoFocus
              className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/25"
            >
              Cancel Render
            </button>
          ) : (
            <>
              {progress.status === 'completed' && progress.downloadUrl && (
                <a
                  href={progress.downloadUrl}
                  download={progress.fileName}
                  className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-sky-400"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Again
                </a>
              )}
              <button
                type="button"
                onClick={onClose}
                autoFocus
                className="rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2 text-xs font-semibold text-zinc-100 transition hover:bg-zinc-700"
              >
                Close
              </button>
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}
