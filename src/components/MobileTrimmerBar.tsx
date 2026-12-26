import { useRef, useState } from 'react';
import { Film, Music, Pause, Play, RotateCcw } from 'lucide-react';
import type { TrimRange } from '../types/studio';
import { formatTimeDisplay } from '../utils/subtitleParser';
import type { SequenceClipLayoutItem } from '../utils/videoTimeline';

interface MobileTrimmerBarProps {
  hasAudio: boolean;
  hasRealAudio: boolean;
  isPlaying: boolean;
  isExporting: boolean;
  currentTime: number;
  duration: number;
  waveformPeaks: number[];
  trimRange: TrimRange;
  onTogglePlayPause: () => void;
  onSeek: (time: number) => void;
  onTrimRangeChange: (range: TrimRange) => void;
  onResetTrim: () => void;
  activeVideoClip: SequenceClipLayoutItem | null;
  activeVideoThumbnails: string[];
  onVideoClipTrimChange: (clipId: string, patch: { trimStart?: number; trimEnd?: number }) => void;
}

type DragTarget = 'start' | 'end' | 'playhead';
type TrimMode = 'song' | 'video';

const MIN_SONG_TRIM_SEC = 0.5;
const MIN_VIDEO_TRIM_SEC = 0.3;

export function MobileTrimmerBar({
  hasAudio,
  hasRealAudio,
  isPlaying,
  isExporting,
  currentTime,
  duration,
  waveformPeaks,
  trimRange,
  onTogglePlayPause,
  onSeek,
  onTrimRangeChange,
  onResetTrim,
  activeVideoClip,
  activeVideoThumbnails,
  onVideoClipTrimChange,
}: MobileTrimmerBarProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragTarget | null>(null);
  const [mode, setMode] = useState<TrimMode>('song');

  const hasVideo = Boolean(activeVideoClip && activeVideoClip.maxSafeTime > 0.3);
  const activeMode: TrimMode =
    !hasRealAudio && hasVideo ? 'video' : mode === 'video' && hasVideo ? 'video' : 'song';
  const showTrimmer = hasRealAudio || hasVideo;

  // Values for the currently selected trim bar (song vs video clip)
  const songSafeDur = Math.max(0, duration);
  const songStart = Math.max(0, Math.min(Math.max(0, songSafeDur - MIN_SONG_TRIM_SEC), trimRange.start));
  const songEnd = Math.max(
    Math.min(songSafeDur, songStart + MIN_SONG_TRIM_SEC),
    Math.min(songSafeDur, trimRange.end > 0 ? trimRange.end : songSafeDur),
  );
  const hasSongTrim =
    songSafeDur > 0 && (songStart > 0.05 || songSafeDur - songEnd > 0.05);

  const videoDur = activeVideoClip ? activeVideoClip.maxSafeTime : 0;
  const videoStart = activeVideoClip ? activeVideoClip.clipStart : 0;
  const videoEnd = activeVideoClip ? activeVideoClip.clipEnd : 0;
  const hasVideoTrim =
    Boolean(activeVideoClip) && (videoStart > 0.05 || videoDur - videoEnd > 0.08);

  const isVideoMode = activeMode === 'video' && Boolean(activeVideoClip);
  const totalDur = isVideoMode ? videoDur : songSafeDur;
  const selStart = isVideoMode ? videoStart : songStart;
  const selEnd = isVideoMode ? videoEnd : songEnd;
  const isTrimmed = isVideoMode ? hasVideoTrim : hasSongTrim;
  const selLen = Math.max(0, selEnd - selStart);

  const startPct = totalDur > 0 ? (selStart / totalDur) * 100 : 0;
  const endPct = totalDur > 0 ? (selEnd / totalDur) * 100 : 100;
  const playheadPct =
    !isVideoMode && totalDur > 0
      ? Math.max(0, Math.min(100, (currentTime / totalDur) * 100))
      : 0;

  const clientXToTime = (clientX: number): number => {
    const el = trackRef.current;
    if (!el || totalDur <= 0) return 0;
    const rect = el.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    return frac * totalDur;
  };

  const applyTime = (target: DragTarget, time: number) => {
    if (isVideoMode && activeVideoClip) {
      if (target === 'start') {
        const next = Math.max(0, Math.min(videoEnd - MIN_VIDEO_TRIM_SEC, time));
        onVideoClipTrimChange(activeVideoClip.clip.id, { trimStart: Number(next.toFixed(2)) });
      } else if (target === 'end') {
        const next = Math.min(videoDur, Math.max(videoStart + MIN_VIDEO_TRIM_SEC, time));
        onVideoClipTrimChange(activeVideoClip.clip.id, { trimEnd: Number(next.toFixed(2)) });
      }
      return;
    }

    if (target === 'playhead') {
      onSeek(time);
      return;
    }
    if (target === 'start') {
      const next = Math.max(0, Math.min(songEnd - MIN_SONG_TRIM_SEC, time));
      onTrimRangeChange({ start: Number(next.toFixed(2)), end: songEnd });
      onSeek(next);
    } else {
      const next = Math.min(songSafeDur, Math.max(songStart + MIN_SONG_TRIM_SEC, time));
      onTrimRangeChange({ start: songStart, end: Number(next.toFixed(2)) });
      onSeek(next);
    }
  };

  const startDrag = (target: DragTarget, e: React.PointerEvent<HTMLElement>) => {
    if (isExporting || totalDur <= 0) return;
    e.stopPropagation();
    dragRef.current = target;
    e.currentTarget.setPointerCapture(e.pointerId);
    applyTime(target, clientXToTime(e.clientX));
  };

  const moveDrag = (e: React.PointerEvent<HTMLElement>) => {
    if (!dragRef.current) return;
    applyTime(dragRef.current, clientXToTime(e.clientX));
  };

  const endDrag = (e: React.PointerEvent<HTMLElement>) => {
    if (!dragRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragRef.current = null;
  };

  const handleResetCurrent = () => {
    if (isVideoMode && activeVideoClip) {
      onVideoClipTrimChange(activeVideoClip.clip.id, {
        trimStart: 0,
        trimEnd: Number(videoDur.toFixed(2)),
      });
    } else {
      onResetTrim();
    }
  };

  // Minimal clean bar before real media is uploaded
  if (!showTrimmer) {
    return (
      <div className="order-2 border-b border-white/[0.07] bg-[#0c0d13] px-3 py-2.5 lg:hidden">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={!hasAudio || isExporting}
            onClick={onTogglePlayPause}
            aria-label={isPlaying ? 'توقف' : 'پخش'}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-zinc-950 shadow active:scale-95 disabled:opacity-40"
          >
            {isPlaying ? (
              <Pause className="h-4.5 w-4.5 fill-current" />
            ) : (
              <Play className="ml-0.5 h-4.5 w-4.5 fill-current" />
            )}
          </button>

          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <input
              type="range"
              dir="ltr"
              min={0}
              max={Math.max(1, songSafeDur)}
              step={0.1}
              value={Math.min(currentTime, Math.max(1, songSafeDur))}
              disabled={!hasAudio || isExporting}
              onChange={(e) => onSeek(Number(e.target.value))}
              aria-label="جابجایی زمان پخش"
              className="studio-slider w-full"
            />
            <span dir="ltr" className="font-latin-mono text-left text-[11px] tabular-nums text-zinc-400">
              {formatTimeDisplay(currentTime)} / {formatTimeDisplay(songSafeDur)}
            </span>
          </div>
        </div>
      </div>
    );
  }

  const accentBorder = isVideoMode ? 'border-sky-400' : 'border-amber-400';
  const accentBg = isVideoMode ? 'bg-sky-400' : 'bg-amber-400';
  const accentText = isVideoMode ? 'text-sky-300' : 'text-amber-300';

  return (
    <div className="order-2 space-y-2 border-b border-white/[0.07] bg-[#0c0d13] px-3 py-2.5 lg:hidden">
      {/* Top row: Play button, current time, optional Song/Video switch */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!hasAudio || isExporting}
            onClick={onTogglePlayPause}
            aria-label={isPlaying ? 'توقف' : 'پخش'}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-zinc-950 shadow active:scale-95 disabled:opacity-40"
          >
            {isPlaying ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="ml-0.5 h-4 w-4 fill-current" />
            )}
          </button>

          <div dir="ltr" className="font-latin-mono text-xs tabular-nums">
            <span className="font-bold text-white">{formatTimeDisplay(currentTime)}</span>
            <span className="mx-1 text-zinc-600">/</span>
            <span className="text-zinc-400">{formatTimeDisplay(songSafeDur)}</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {hasRealAudio && hasVideo && (
            <div className="flex rounded-xl bg-black/50 p-0.5">
              <button
                type="button"
                onClick={() => setMode('song')}
                className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition ${
                  activeMode === 'song'
                    ? 'bg-amber-400 text-zinc-950'
                    : 'text-zinc-400'
                }`}
              >
                <Music className="h-3 w-3" />
                آهنگ
              </button>
              <button
                type="button"
                onClick={() => setMode('video')}
                className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition ${
                  activeMode === 'video'
                    ? 'bg-sky-400 text-zinc-950'
                    : 'text-zinc-400'
                }`}
              >
                <Film className="h-3 w-3" />
                ویدیو
              </button>
            </div>
          )}

          {isTrimmed && (
            <button
              type="button"
              disabled={isExporting}
              onClick={handleResetCurrent}
              aria-label="بازگردانی به حالت کامل"
              className="inline-flex min-h-[32px] items-center gap-1 rounded-xl border border-white/10 bg-white/[0.06] px-2 text-[11px] font-medium text-zinc-200 active:scale-95"
            >
              <RotateCcw className="h-3 w-3" />
              کامل
            </button>
          )}
        </div>
      </div>

      {/* Big Thumb-Friendly Visual Trimmer Bar (drag left/right handles to cut effortlessly) */}
      <div
        ref={trackRef}
        dir="ltr"
        onPointerDown={(e) => {
          if (!isVideoMode) startDrag('playhead', e);
        }}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className="relative h-14 touch-none select-none overflow-hidden rounded-2xl bg-white/[0.04] ring-1 ring-white/10"
      >
        {/* Background Waveform (song) or Filmstrip (video) */}
        {isVideoMode ? (
          <div className="pointer-events-none flex h-full w-full overflow-hidden">
            {activeVideoThumbnails.length > 0 ? (
              activeVideoThumbnails.map((url, idx) => (
                <img
                  key={idx}
                  src={url}
                  alt=""
                  draggable={false}
                  className="h-full min-w-0 flex-1 object-cover"
                />
              ))
            ) : (
              <div className="h-full w-full bg-sky-500/15" />
            )}
          </div>
        ) : (
          <div className="pointer-events-none flex h-full w-full items-center gap-[2px] px-1">
            {(waveformPeaks.length > 0 ? waveformPeaks.filter((_, i) => i % 2 === 0) : []).map(
              (peak, idx) => (
                <span
                  key={idx}
                  className="flex-1 rounded-full bg-amber-300/65"
                  style={{ height: `${Math.max(16, Math.round(peak * 86))}%` }}
                />
              ),
            )}
          </div>
        )}

        {/* Dimmed cut-out sides */}
        <div
          className="pointer-events-none absolute inset-y-0 left-0 bg-black/70"
          style={{ width: `${startPct}%` }}
        />
        <div
          className="pointer-events-none absolute inset-y-0 right-0 bg-black/70"
          style={{ width: `${Math.max(0, 100 - endPct)}%` }}
        />

        {/* Selected bright window frame */}
        <div
          className={`pointer-events-none absolute inset-y-0 border-y-[3px] ${accentBorder}`}
          style={{
            left: `${startPct}%`,
            width: `${Math.max(1, endPct - startPct)}%`,
          }}
        />

        {/* Playhead indicator in song mode */}
        {!isVideoMode && (
          <div
            className="pointer-events-none absolute inset-y-0 z-10 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]"
            style={{ left: `${playheadPct}%` }}
          />
        )}

        {/* Left Handle (Start Cut) */}
        <button
          type="button"
          disabled={isExporting}
          aria-label="شروع برش"
          onPointerDown={(e) => startDrag('start', e)}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          style={{ left: `${startPct}%` }}
          className={`absolute inset-y-0 z-20 flex w-7 -translate-x-1/2 cursor-ew-resize touch-none items-center justify-center rounded-l-xl ${accentBg} shadow-lg after:absolute after:-inset-x-2 after:inset-y-0`}
        >
          <span className="h-6 w-1 rounded-full bg-zinc-950/70" />
        </button>

        {/* Right Handle (End Cut) */}
        <button
          type="button"
          disabled={isExporting}
          aria-label="پایان برش"
          onPointerDown={(e) => startDrag('end', e)}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          style={{ left: `${endPct}%` }}
          className={`absolute inset-y-0 z-20 flex w-7 -translate-x-1/2 cursor-ew-resize touch-none items-center justify-center rounded-r-xl ${accentBg} shadow-lg after:absolute after:-inset-x-2 after:inset-y-0`}
        >
          <span className="h-6 w-1 rounded-full bg-zinc-950/70" />
        </button>
      </div>

      {/* Clear Readout + One-Tap Snap Buttons (song mode) */}
      <div className="flex items-center justify-between gap-2 text-[11px]">
        {isVideoMode ? (
          <>
            <span className="inline-flex min-h-[30px] items-center gap-1.5 rounded-xl bg-white/[0.04] px-2.5 text-zinc-300">
              <span className="text-zinc-400">از</span>
              <span dir="ltr" className={`font-latin-mono font-bold ${accentText}`}>
                {formatTimeDisplay(selStart, true)}
              </span>
            </span>
            <span dir="ltr" className="font-latin-mono rounded-lg bg-black/40 px-2 py-1 text-[11px] font-semibold text-zinc-200">
              {formatTimeDisplay(selLen, true)}
            </span>
            <span className="inline-flex min-h-[30px] items-center gap-1.5 rounded-xl bg-white/[0.04] px-2.5 text-zinc-300">
              <span className="text-zinc-400">تا</span>
              <span dir="ltr" className={`font-latin-mono font-bold ${accentText}`}>
                {formatTimeDisplay(selEnd, true)}
              </span>
            </span>
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => applyTime('start', currentTime)}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-xl bg-white/[0.05] px-2.5 text-zinc-300 active:scale-95"
            >
              <span className="text-zinc-400">از اینجا</span>
              <span dir="ltr" className={`font-latin-mono font-bold ${accentText}`}>
                {formatTimeDisplay(selStart)}
              </span>
            </button>

            <span dir="ltr" className="font-latin-mono rounded-lg bg-black/40 px-2 py-1 text-[11px] font-semibold text-zinc-200">
              {formatTimeDisplay(selLen)}
            </span>

            <button
              type="button"
              disabled={isExporting}
              onClick={() => applyTime('end', currentTime)}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-xl bg-white/[0.05] px-2.5 text-zinc-300 active:scale-95"
            >
              <span className="text-zinc-400">تا اینجا</span>
              <span dir="ltr" className={`font-latin-mono font-bold ${accentText}`}>
                {formatTimeDisplay(selEnd)}
              </span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
