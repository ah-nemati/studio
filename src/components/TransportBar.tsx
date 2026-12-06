import { useRef, useState } from 'react';
import {
  Pause,
  Play,
  RotateCcw,
  Scissors,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { SubtitleCue, TrimRange } from '../types/studio';
import { formatTimeDisplay } from '../utils/subtitleParser';

interface TransportBarProps {
  isPlaying: boolean;
  isPreviewingCut: boolean;
  isExporting: boolean;
  hasAudio: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  originalCues: SubtitleCue[];
  translationCues: SubtitleCue[];
  trimRange: TrimRange;
  isTrimOpen: boolean;
  onToggleTrimOpen: () => void;
  onTrimRangeChange: (next: TrimRange) => void;
  onResetTrim: () => void;
  onPreviewCut: () => void;
  onStopPreviewCut: () => void;
  onTogglePlayPause: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
}

const MIN_CLIP_SECONDS = 0.5;

export function TransportBar({
  isPlaying,
  isPreviewingCut,
  isExporting,
  hasAudio,
  currentTime,
  duration,
  volume,
  isMuted,
  originalCues,
  translationCues,
  trimRange,
  isTrimOpen,
  onToggleTrimOpen,
  onTrimRangeChange,
  onResetTrim,
  onPreviewCut,
  onStopPreviewCut,
  onTogglePlayPause,
  onSeek,
  onVolumeChange,
  onToggleMute,
}: TransportBarProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [draggingHandle, setDraggingHandle] = useState<'start' | 'end' | null>(null);

  const safeDuration = duration > 0 ? duration : 0;
  const trimStart = Math.max(0, Math.min(safeDuration, trimRange.start));
  const trimEnd = Math.max(trimStart, Math.min(safeDuration, trimRange.end || safeDuration));
  const clipDuration = Math.max(0, trimEnd - trimStart);
  const hasCustomTrim =
    safeDuration > 0 && (trimStart > 0.05 || safeDuration - trimEnd > 0.05);

  const progressPercent = safeDuration > 0 ? Math.min(100, (currentTime / safeDuration) * 100) : 0;
  const trimStartPercent = safeDuration > 0 ? (trimStart / safeDuration) * 100 : 0;
  const trimEndPercent = safeDuration > 0 ? (trimEnd / safeDuration) * 100 : 100;

  const clientXToTime = (clientX: number): number => {
    const el = trackRef.current;
    if (!el || safeDuration <= 0) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return ratio * safeDuration;
  };

  const handleHandlePointerDown = (
    handle: 'start' | 'end',
    event: React.PointerEvent<HTMLButtonElement>,
  ) => {
    if (!hasAudio || isExporting) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDraggingHandle(handle);
  };

  const handleHandlePointerMove = (
    handle: 'start' | 'end',
    event: React.PointerEvent<HTMLButtonElement>,
  ) => {
    if (draggingHandle !== handle || safeDuration <= 0) return;
    const targetSec = clientXToTime(event.clientX);

    if (handle === 'start') {
      const clampedStart = Math.max(0, Math.min(trimEnd - MIN_CLIP_SECONDS, targetSec));
      onTrimRangeChange({ start: clampedStart, end: trimEnd });
      onSeek(clampedStart);
    } else {
      const clampedEnd = Math.min(safeDuration, Math.max(trimStart + MIN_CLIP_SECONDS, targetSec));
      onTrimRangeChange({ start: trimStart, end: clampedEnd });
      onSeek(clampedEnd);
    }
  };

  const handleHandlePointerUp = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (draggingHandle) {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      setDraggingHandle(null);
    }
  };

  const setInAtPlayhead = () => {
    if (safeDuration <= 0) return;
    const clampedStart = Math.max(0, Math.min(trimEnd - MIN_CLIP_SECONDS, currentTime));
    onTrimRangeChange({ start: clampedStart, end: trimEnd });
  };

  const setOutAtPlayhead = () => {
    if (safeDuration <= 0) return;
    const clampedEnd = Math.min(safeDuration, Math.max(trimStart + MIN_CLIP_SECONDS, currentTime));
    onTrimRangeChange({ start: trimStart, end: clampedEnd });
  };

  return (
    <div className="border-t border-white/[0.06] bg-[#0d0e14]/95 backdrop-blur-md">
      {/* Collapsible Trim / Cut Toolbar */}
      {isTrimOpen && hasAudio && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] bg-amber-500/[0.04] px-5 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
              <Scissors className="h-3.5 w-3.5" />
              Cut Range
            </span>

            {/* Start point */}
            <div className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-black/35 px-2 py-1">
              <span className="text-[10px] uppercase text-zinc-500">In</span>
              <span className="font-mono text-[11px] tabular-nums text-zinc-200">
                {formatTimeDisplay(trimStart, true)}
              </span>
              <button
                type="button"
                disabled={isExporting}
                onClick={setInAtPlayhead}
                title="Set cut start to current playhead"
                className="ml-1 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-zinc-200 transition hover:bg-amber-400 hover:text-zinc-950 disabled:opacity-40"
              >
                Set here
              </button>
            </div>

            {/* End point */}
            <div className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-black/35 px-2 py-1">
              <span className="text-[10px] uppercase text-zinc-500">Out</span>
              <span className="font-mono text-[11px] tabular-nums text-zinc-200">
                {formatTimeDisplay(trimEnd, true)}
              </span>
              <button
                type="button"
                disabled={isExporting}
                onClick={setOutAtPlayhead}
                title="Set cut end to current playhead"
                className="ml-1 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-zinc-200 transition hover:bg-amber-400 hover:text-zinc-950 disabled:opacity-40"
              >
                Set here
              </button>
            </div>

            <span className="rounded-md bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-amber-300">
              {clipDuration.toFixed(1)}s selected
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isExporting}
              onClick={isPreviewingCut ? onStopPreviewCut : onPreviewCut}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition disabled:opacity-40 ${
                isPreviewingCut
                  ? 'bg-amber-400 text-zinc-950'
                  : 'border border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
              }`}
            >
              {isPreviewingCut ? (
                <>
                  <Square className="h-3 w-3 fill-current" />
                  Stop Preview
                </>
              ) : (
                <>
                  <Play className="h-3 w-3 fill-current" />
                  Preview Cut
                </>
              )}
            </button>

            {hasCustomTrim && (
              <button
                type="button"
                disabled={isExporting}
                onClick={onResetTrim}
                className="rounded-lg px-2 py-1 text-xs text-zinc-400 transition hover:bg-white/5 hover:text-zinc-100 disabled:opacity-40"
              >
                Full Song
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Transport Strip */}
      <div className="px-5 py-3">
        <div className="mx-auto flex items-center gap-3.5">
          {/* Play/Pause + Restart + Trim Toggle */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!hasAudio || isExporting}
              onClick={onTogglePlayPause}
              title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
              aria-label={isPlaying ? 'Pause playback' : 'Play audio'}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-zinc-950 shadow-lg shadow-black/40 transition hover:scale-105 hover:bg-sky-400 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="ml-0.5 h-4 w-4 fill-current" />
              )}
            </button>

            <button
              type="button"
              disabled={!hasAudio || isExporting}
              onClick={() => onSeek(hasCustomTrim ? trimStart : 0)}
              title={hasCustomTrim ? 'Jump to cut start' : 'Restart from 00:00'}
              aria-label="Restart playback"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/5 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              disabled={!hasAudio || isExporting}
              onClick={onToggleTrimOpen}
              aria-pressed={isTrimOpen}
              title="Trim / Cut a segment of the video"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
                isTrimOpen || hasCustomTrim
                  ? 'border-amber-400/50 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                  : 'border-white/10 bg-white/[0.03] text-zinc-300 hover:border-white/20 hover:text-white'
              }`}
            >
              <Scissors className="h-3.5 w-3.5" />
              <span>{hasCustomTrim ? `${clipDuration.toFixed(1)}s` : 'Cut'}</span>
            </button>
          </div>

          {/* Cue-Mapped Seekable Timeline + Interactive Trim Brackets */}
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="w-12 shrink-0 text-right font-mono text-xs tabular-nums text-zinc-300">
              {formatTimeDisplay(currentTime)}
            </span>

            <div ref={trackRef} className="relative flex h-9 flex-1 items-center">
              {/* Base Track */}
              <div className="pointer-events-none relative h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                {safeDuration > 0 &&
                  originalCues.map((cue) => {
                    const left = Math.max(0, Math.min(100, (cue.startTime / safeDuration) * 100));
                    const width = Math.max(
                      0.4,
                      Math.min(100 - left, ((cue.endTime - cue.startTime) / safeDuration) * 100),
                    );
                    return (
                      <span
                        key={cue.id}
                        className="absolute top-0 h-[50%] bg-sky-400/45"
                        style={{ left: `${left}%`, width: `${width}%` }}
                      />
                    );
                  })}

                {safeDuration > 0 &&
                  translationCues.map((cue) => {
                    const left = Math.max(0, Math.min(100, (cue.startTime / safeDuration) * 100));
                    const width = Math.max(
                      0.4,
                      Math.min(100 - left, ((cue.endTime - cue.startTime) / safeDuration) * 100),
                    );
                    return (
                      <span
                        key={cue.id}
                        className="absolute bottom-0 h-[50%] bg-amber-400/45"
                        style={{ left: `${left}%`, width: `${width}%` }}
                      />
                    );
                  })}

                {/* Played progress fill */}
                <div
                  className="absolute inset-y-0 left-0 bg-gradient-to-r from-sky-400/75 to-indigo-400/75"
                  style={{ width: `${progressPercent}%` }}
                />

                {/* Dimmed regions outside active trim range */}
                {(isTrimOpen || hasCustomTrim) && (
                  <>
                    <div
                      className="absolute inset-y-0 left-0 bg-black/75"
                      style={{ width: `${trimStartPercent}%` }}
                    />
                    <div
                      className="absolute inset-y-0 right-0 bg-black/75"
                      style={{ width: `${Math.max(0, 100 - trimEndPercent)}%` }}
                    />
                  </>
                )}
              </div>

              {/* Active Trim Frame Highlight */}
              {(isTrimOpen || hasCustomTrim) && (
                <div
                  className="pointer-events-none absolute h-4 rounded border-y-2 border-amber-400/90 bg-amber-400/10"
                  style={{
                    left: `${trimStartPercent}%`,
                    width: `${Math.max(0.5, trimEndPercent - trimStartPercent)}%`,
                  }}
                />
              )}

              {/* Accessible Seek Slider */}
              <input
                type="range"
                min={0}
                max={safeDuration || 1}
                step={0.01}
                value={Math.min(currentTime, safeDuration || 1)}
                disabled={!hasAudio || isExporting}
                onChange={(e) => onSeek(Number(e.target.value))}
                aria-label="Audio timeline scrubber"
                className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
              />

              {/* Playhead Dot */}
              <div
                className="pointer-events-none absolute top-1/2 z-10 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#0d0e14] bg-white shadow"
                style={{ left: `${progressPercent}%` }}
              />

              {/* Draggable Left Trim Handle (In) */}
              {isTrimOpen && safeDuration > 0 && (
                <button
                  type="button"
                  disabled={isExporting}
                  onPointerDown={(e) => handleHandlePointerDown('start', e)}
                  onPointerMove={(e) => handleHandlePointerMove('start', e)}
                  onPointerUp={handleHandlePointerUp}
                  onPointerCancel={handleHandlePointerUp}
                  aria-label={`Trim start handle (${formatTimeDisplay(trimStart, true)})`}
                  title="Drag to set cut start"
                  style={{ left: `${trimStartPercent}%` }}
                  className="absolute top-1/2 z-20 flex h-6 w-3.5 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize touch-none items-center justify-center rounded-l-md bg-amber-400 text-zinc-950 shadow-md ring-1 ring-black/40 transition hover:scale-110 hover:bg-amber-300"
                >
                  <span className="h-3 w-0.5 rounded-full bg-zinc-950/75" />
                </button>
              )}

              {/* Draggable Right Trim Handle (Out) */}
              {isTrimOpen && safeDuration > 0 && (
                <button
                  type="button"
                  disabled={isExporting}
                  onPointerDown={(e) => handleHandlePointerDown('end', e)}
                  onPointerMove={(e) => handleHandlePointerMove('end', e)}
                  onPointerUp={handleHandlePointerUp}
                  onPointerCancel={handleHandlePointerUp}
                  aria-label={`Trim end handle (${formatTimeDisplay(trimEnd, true)})`}
                  title="Drag to set cut end"
                  style={{ left: `${trimEndPercent}%` }}
                  className="absolute top-1/2 z-20 flex h-6 w-3.5 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize touch-none items-center justify-center rounded-r-md bg-amber-400 text-zinc-950 shadow-md ring-1 ring-black/40 transition hover:scale-110 hover:bg-amber-300"
                >
                  <span className="h-3 w-0.5 rounded-full bg-zinc-950/75" />
                </button>
              )}
            </div>

            <span className="w-12 shrink-0 font-mono text-xs tabular-nums text-zinc-500">
              {formatTimeDisplay(safeDuration)}
            </span>
          </div>

          {/* Volume Control */}
          <div className="hidden items-center gap-2 sm:flex">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/5 hover:text-zinc-100"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="h-4 w-4 text-zinc-500" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </button>

            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={isMuted ? 0 : volume}
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              aria-label="Audio volume"
              className="studio-slider w-16"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
