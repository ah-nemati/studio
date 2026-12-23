import { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Copy,
  Film,
  Music,
  Pause,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Scissors,
  Sparkles,
  Square,
  Trash2,
  Type,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  SubtitleCue,
  TextOverlay,
  TrimRange,
  VideoSource,
  VideoTailRepeatMode,
} from '../types/studio';
import { formatTimeDisplay } from '../utils/subtitleParser';
import {
  isAnimatedCandidateFile,
  isVideoContainerFile,
  VIDEO_AND_ANIMATED_ACCEPT,
} from '../utils/mediaFormats';
import {
  MIN_VIDEO_CLIP_SECONDS,
  type SequenceCoverageStats,
  type VideoSequenceLayout,
} from '../utils/videoTimeline';

interface TimelinePanelProps {
  isPlaying: boolean;
  isPreviewingCut: boolean;
  isExporting: boolean;
  hasAudio: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  waveformPeaks: number[];
  originalCues: SubtitleCue[];
  translationCues: SubtitleCue[];
  textOverlays: TextOverlay[];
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

  // Always-visible Video Timeline controls
  hasVideoClips: boolean;
  videoSources: VideoSource[];
  videoLayout: VideoSequenceLayout;
  videoCoverage: SequenceCoverageStats;
  videoStartOffset: number;
  videoTailRepeat: VideoTailRepeatMode;
  selectedClipId: string | null;
  onAddVideoFile: (file: File) => void;
  onSelectClip: (clipId: string) => void;
  onDuplicateClip: (clipId: string, reversed?: boolean) => void;
  onToggleClipReverse: (clipId: string) => void;
  onSplitClipAtPlayhead: () => void;
  onMoveClip: (clipId: string, delta: -1 | 1) => void;
  onReorderClip: (clipId: string, targetIndex: number) => void;
  onDeleteClip: (clipId: string) => void;
  onTrimClipEdges: (
    clipId: string,
    patch: { trimStart?: number; trimEnd?: number; gapBefore?: number; crossfadeIn?: number },
  ) => void;
  onVideoStartOffsetChange: (offset: number) => void;
  onAutoFillVideo: (boomerang: boolean) => void;
}

const MIN_SONG_RANGE_SEC = 0.5;
const ZOOM_OPTIONS = [1, 2, 4] as const;
const MAGNETIC_SNAP_SEC = 0.3;

function isAcceptedTimelineMedia(file: File): boolean {
  return (
    isVideoContainerFile(file) ||
    isAnimatedCandidateFile(file) ||
    file.type === 'image/webp' ||
    /\.webp$/i.test(file.name)
  );
}

type DragState =
  | { kind: 'playhead' }
  | { kind: 'song-start' }
  | { kind: 'song-end' }
  | {
      kind: 'clip-move';
      clipId: string;
      clipIndex: number;
      initialX: number;
      initialStartOffset: number;
      initialGapBefore: number;
      clipDuration: number;
      reorderTargetIndex: number | null;
    }
  | {
      kind: 'clip-left' | 'clip-right';
      clipId: string;
      initialX: number;
      initialTrimStart: number;
      initialTrimEnd: number;
      maxSafeTime: number;
      playbackRate: number;
      direction: 'forward' | 'reverse';
    };

export function TimelinePanel({
  isPlaying,
  isPreviewingCut,
  isExporting,
  hasAudio,
  currentTime,
  duration,
  volume,
  isMuted,
  waveformPeaks,
  originalCues,
  translationCues,
  textOverlays,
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
  hasVideoClips,
  videoSources,
  videoLayout,
  videoCoverage,
  videoStartOffset,
  videoTailRepeat,
  selectedClipId,
  onAddVideoFile,
  onSelectClip,
  onDuplicateClip,
  onToggleClipReverse,
  onSplitClipAtPlayhead,
  onMoveClip,
  onReorderClip,
  onDeleteClip,
  onTrimClipEdges,
  onVideoStartOffsetChange,
  onAutoFillVideo,
}: TimelinePanelProps) {
  const trackAreaRef = useRef<HTMLDivElement | null>(null);
  const videoFileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [zoom, setZoom] = useState<1 | 2 | 4>(1);
  const [isVideoDragOver, setIsVideoDragOver] = useState(false);

  const safeDuration = duration > 0 ? duration : 0;
  const trimStart = Math.max(0, Math.min(safeDuration, trimRange.start));
  const trimEnd = Math.max(trimStart, Math.min(safeDuration, trimRange.end || safeDuration));
  const songClipDuration = Math.max(0, trimEnd - trimStart);
  const hasCustomTrim =
    safeDuration > 0 && (trimStart > 0.05 || safeDuration - trimEnd > 0.05);

  const progressPct = safeDuration > 0 ? Math.min(100, (currentTime / safeDuration) * 100) : 0;
  const trimStartPct = safeDuration > 0 ? (trimStart / safeDuration) * 100 : 0;
  const trimEndPct = safeDuration > 0 ? (trimEnd / safeDuration) * 100 : 100;

  const selectedLayoutItem =
    videoLayout.items.find((item) => item.clip.id === selectedClipId) ??
    videoLayout.items[0] ??
    null;

  const canSplitAtPlayhead = videoLayout.items.some(
    (item) => currentTime > item.timelineStart + 0.2 && currentTime < item.timelineEnd - 0.2,
  );

  const clientXToTime = (clientX: number): number => {
    const el = trackAreaRef.current;
    if (!el || safeDuration <= 0) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return ratio * safeDuration;
  };

  const beginDrag = (state: DragState, event: React.PointerEvent<HTMLElement>) => {
    if (!hasAudio || isExporting) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragState(state);

    if (state.kind === 'playhead') {
      onSeek(clientXToTime(event.clientX));
    }
  };

  const handleTrackPointerMove = (event: React.PointerEvent<HTMLElement>) => {
    if (!dragState || safeDuration <= 0) return;

    if (dragState.kind === 'playhead') {
      onSeek(clientXToTime(event.clientX));
      return;
    }

    if (dragState.kind === 'song-start') {
      const target = Math.max(0, Math.min(trimEnd - MIN_SONG_RANGE_SEC, clientXToTime(event.clientX)));
      onTrimRangeChange({ start: Number(target.toFixed(2)), end: trimEnd });
      onSeek(target);
      return;
    }

    if (dragState.kind === 'song-end') {
      const target = Math.min(
        safeDuration,
        Math.max(trimStart + MIN_SONG_RANGE_SEC, clientXToTime(event.clientX)),
      );
      onTrimRangeChange({ start: trimStart, end: Number(target.toFixed(2)) });
      onSeek(target);
      return;
    }

    const el = trackAreaRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();

    if (dragState.kind === 'clip-move') {
      const deltaPx = event.clientX - dragState.initialX;
      if (Math.abs(deltaPx) < 4) return;
      const deltaSec = (deltaPx / rect.width) * safeDuration;
      const cursorTime = clientXToTime(event.clientX);

      // Check if user dragged horizontally over another clip to reorder
      if (videoLayout.items.length > 1) {
        let candidateIdx: number | null = null;
        for (const item of videoLayout.items) {
          if (item.clipIndex === dragState.clipIndex) continue;
          const mid = (item.timelineStart + item.timelineEnd) / 2;
          if (dragState.clipIndex < item.clipIndex && cursorTime > mid) {
            candidateIdx = item.clipIndex;
          } else if (dragState.clipIndex > item.clipIndex && cursorTime < mid) {
            candidateIdx = item.clipIndex;
            break;
          }
        }
        if (candidateIdx !== dragState.reorderTargetIndex) {
          setDragState((prev) =>
            prev && prev.kind === 'clip-move'
              ? { ...prev, reorderTargetIndex: candidateIdx }
              : prev,
          );
        }
        if (candidateIdx !== null) {
          return;
        }
      }

      // Otherwise slide clip along the song timeline (with magnetic snapping!)
      if (dragState.clipIndex === 0) {
        const maxOffset = Math.max(0, safeDuration - 0.5);
        let nextOffset = Math.max(0, Math.min(maxOffset, dragState.initialStartOffset + deltaSec));
        if (Math.abs(nextOffset) <= MAGNETIC_SNAP_SEC) nextOffset = 0;
        else if (hasCustomTrim && Math.abs(nextOffset - trimStart) <= MAGNETIC_SNAP_SEC) {
          nextOffset = trimStart;
        }
        onVideoStartOffsetChange(Number(nextOffset.toFixed(2)));
      } else {
        let nextGap = Math.max(0, Math.min(safeDuration, dragState.initialGapBefore + deltaSec));
        if (nextGap <= MAGNETIC_SNAP_SEC) nextGap = 0;
        onTrimClipEdges(dragState.clipId, {
          gapBefore: Number(nextGap.toFixed(2)),
          ...(nextGap > 0.02 ? { crossfadeIn: 0 } : {}),
        });
      }
      return;
    }

    if (dragState.kind === 'clip-left' || dragState.kind === 'clip-right') {
      const deltaTimelineSec = ((event.clientX - dragState.initialX) / rect.width) * safeDuration;
      const deltaSourceSec = deltaTimelineSec * dragState.playbackRate;
      const isLeft = dragState.kind === 'clip-left';
      const isReverse = dragState.direction === 'reverse';

      if (isLeft) {
        if (!isReverse) {
          const nextStart = Math.max(
            0,
            Math.min(
              dragState.initialTrimEnd - MIN_VIDEO_CLIP_SECONDS,
              dragState.initialTrimStart + deltaSourceSec,
            ),
          );
          onTrimClipEdges(dragState.clipId, { trimStart: Number(nextStart.toFixed(2)) });
        } else {
          const nextEnd = Math.min(
            dragState.maxSafeTime,
            Math.max(
              dragState.initialTrimStart + MIN_VIDEO_CLIP_SECONDS,
              dragState.initialTrimEnd - deltaSourceSec,
            ),
          );
          onTrimClipEdges(dragState.clipId, { trimEnd: Number(nextEnd.toFixed(2)) });
        }
      } else {
        if (!isReverse) {
          const nextEnd = Math.min(
            dragState.maxSafeTime,
            Math.max(
              dragState.initialTrimStart + MIN_VIDEO_CLIP_SECONDS,
              dragState.initialTrimEnd + deltaSourceSec,
            ),
          );
          onTrimClipEdges(dragState.clipId, { trimEnd: Number(nextEnd.toFixed(2)) });
        } else {
          const nextStart = Math.max(
            0,
            Math.min(
              dragState.initialTrimEnd - MIN_VIDEO_CLIP_SECONDS,
              dragState.initialTrimStart - deltaSourceSec,
            ),
          );
          onTrimClipEdges(dragState.clipId, { trimStart: Number(nextStart.toFixed(2)) });
        }
      }
    }
  };

  const handleTrackPointerUp = (event: React.PointerEvent<HTMLElement>) => {
    if (dragState) {
      if (dragState.kind === 'clip-move' && dragState.reorderTargetIndex !== null) {
        onReorderClip(dragState.clipId, dragState.reorderTargetIndex);
      }
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      setDragState(null);
    }
  };

  const handleVideoDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsVideoDragOver(false);
    if (isExporting) return;
    const file = event.dataTransfer.files?.[0];
    if (file && isAcceptedTimelineMedia(file)) {
      onAddVideoFile(file);
    }
  };

  const tickCount = zoom === 1 ? 6 : zoom === 2 ? 10 : 14;
  const ticks =
    safeDuration > 0
      ? Array.from({ length: tickCount + 1 }, (_, i) => (safeDuration * i) / tickCount)
      : [];

  return (
    <div className="border-t border-white/[0.07] bg-[#0c0d13]/98 backdrop-blur-md">
      <input
        ref={videoFileInputRef}
        type="file"
        accept={VIDEO_AND_ANIMATED_ACCEPT}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file && isAcceptedTimelineMedia(file)) onAddVideoFile(file);
          e.target.value = '';
        }}
      />

      {/* Main Transport Controls Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!hasAudio || isExporting}
            onClick={onTogglePlayPause}
            title={isPlaying ? 'توقف (Space)' : 'پخش (Space)'}
            aria-label={isPlaying ? 'توقف پخش' : 'پخش آهنگ'}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-zinc-950 shadow-md shadow-black/40 transition hover:scale-105 hover:bg-sky-400 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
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
            title="برگشت به ابتدای بازه"
            aria-label="برگشت به ابتدا"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/5 hover:text-zinc-100 disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <div
            dir="ltr"
            className="font-latin-mono flex items-baseline gap-1 rounded-lg bg-black/40 px-2.5 py-1 text-xs tabular-nums"
          >
            <span className="font-semibold text-white">{formatTimeDisplay(currentTime, true)}</span>
            <span className="text-zinc-600">/</span>
            <span className="text-zinc-400">{formatTimeDisplay(safeDuration, true)}</span>
          </div>

          <button
            type="button"
            disabled={!hasAudio || isExporting}
            onClick={onToggleTrimOpen}
            aria-pressed={isTrimOpen}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition disabled:opacity-40 ${
              isTrimOpen || hasCustomTrim
                ? 'border-amber-400/50 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                : 'border-white/10 bg-white/[0.03] text-zinc-300 hover:border-white/20 hover:text-white'
            }`}
          >
            <Scissors className="h-3.5 w-3.5" />
            <span>
              {hasCustomTrim
                ? `بازه آهنگ: ${songClipDuration.toFixed(1)}s`
                : 'انتخاب بازه آهنگ'}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {hasAudio && (
            <div
              className="hidden items-center gap-0.5 rounded-lg bg-black/40 p-0.5 sm:flex"
              role="group"
              aria-label="زوم تایم‌لاین"
            >
              {ZOOM_OPTIONS.map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => setZoom(z)}
                  className={`font-latin-mono rounded-md px-2 py-0.5 text-[10px] font-semibold transition ${
                    zoom === z
                      ? 'bg-white/15 text-white'
                      : 'text-zinc-500 hover:text-zinc-200'
                  }`}
                >
                  {z}×
                </button>
              ))}
            </div>
          )}

          <div className="hidden items-center gap-1.5 sm:flex">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? 'وصل صدا' : 'قطع صدا'}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/5 hover:text-zinc-100"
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
              aria-label="میزان صدا"
              className="studio-slider w-16"
            />
          </div>
        </div>
      </div>

      {/* Expandable Audio Range Toolbar (از کجا تا کجای آهنگ) */}
      {isTrimOpen && hasAudio && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] bg-amber-500/[0.045] px-4 py-1.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-amber-300">بازه استفاده از آهنگ:</span>

            <div className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/40 px-2 py-0.5">
              <span className="text-[11px] text-zinc-400">از</span>
              <span dir="ltr" className="font-latin-mono text-[11px] font-medium text-zinc-100">
                {formatTimeDisplay(trimStart, true)}
              </span>
              <button
                type="button"
                disabled={isExporting}
                onClick={() => {
                  const s = Math.max(0, Math.min(trimEnd - MIN_SONG_RANGE_SEC, currentTime));
                  onTrimRangeChange({ start: Number(s.toFixed(2)), end: trimEnd });
                }}
                className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-zinc-200 transition hover:bg-amber-400 hover:text-zinc-950"
              >
                اینجا
              </button>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/40 px-2 py-0.5">
              <span className="text-[11px] text-zinc-400">تا</span>
              <span dir="ltr" className="font-latin-mono text-[11px] font-medium text-zinc-100">
                {formatTimeDisplay(trimEnd, true)}
              </span>
              <button
                type="button"
                disabled={isExporting}
                onClick={() => {
                  const e = Math.min(safeDuration, Math.max(trimStart + MIN_SONG_RANGE_SEC, currentTime));
                  onTrimRangeChange({ start: trimStart, end: Number(e.toFixed(2)) });
                }}
                className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-zinc-200 transition hover:bg-amber-400 hover:text-zinc-950"
              >
                اینجا
              </button>
            </div>

            <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-200">
              طول خروجی: <span dir="ltr" className="font-latin-mono">{songClipDuration.toFixed(1)}s</span>
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isExporting}
              onClick={isPreviewingCut ? onStopPreviewCut : onPreviewCut}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                isPreviewingCut
                  ? 'bg-amber-400 text-zinc-950'
                  : 'border border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
              }`}
            >
              {isPreviewingCut ? (
                <>
                  <Square className="h-3 w-3 fill-current" />
                  توقف
                </>
              ) : (
                <>
                  <Play className="h-3 w-3 fill-current" />
                  پخش این بازه
                </>
              )}
            </button>

            {hasCustomTrim && (
              <button
                type="button"
                disabled={isExporting}
                onClick={onResetTrim}
                className="rounded-lg px-2 py-1 text-[11px] text-zinc-400 transition hover:bg-white/5 hover:text-zinc-100"
              >
                کل آهنگ
              </button>
            )}
          </div>
        </div>
      )}

      {/* Selected Video Clip Action Strip (always shown when clips exist) */}
      {hasVideoClips && videoLayout.items.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] bg-sky-500/[0.04] px-4 py-1.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {selectedLayoutItem && (
              <>
                <span className="ml-1 text-[11px] font-semibold text-sky-300">
                  کلیپ #{selectedLayoutItem.clipIndex + 1}
                  <span dir="ltr" className="font-latin-mono mr-1.5 font-normal text-zinc-400">
                    {formatTimeDisplay(selectedLayoutItem.timelineStart, true)}→
                    {formatTimeDisplay(selectedLayoutItem.timelineEnd, true)} (
                    {selectedLayoutItem.timelineDuration.toFixed(1)}s)
                  </span>
                </span>

                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => onDuplicateClip(selectedLayoutItem.clip.id, false)}
                  title="ساخت یک کپی از این کلیپ (Ctrl+D)"
                  className="inline-flex items-center gap-1 rounded-lg border border-sky-400/35 bg-sky-500/15 px-2 py-1 text-[11px] font-semibold text-sky-200 transition hover:bg-sky-500/25 disabled:opacity-40"
                >
                  <Copy className="h-3 w-3" />
                  کپی
                </button>

                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => onDuplicateClip(selectedLayoutItem.clip.id, true)}
                  title="کپی معکوس (رفت‌وبرگشتی بدون پرش)"
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-400/30 bg-indigo-500/15 px-2 py-1 text-[11px] font-medium text-indigo-200 transition hover:bg-indigo-500/25 disabled:opacity-40"
                >
                  <ArrowLeftRight className="h-3 w-3" />
                  کپی معکوس
                </button>

                <button
                  type="button"
                  disabled={isExporting || !canSplitAtPlayhead}
                  onClick={onSplitClipAtPlayhead}
                  title="برش کلیپ در محل مکان‌نما (S)"
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] text-zinc-200 transition hover:bg-white/10 disabled:opacity-35"
                >
                  <Scissors className="h-3 w-3" />
                  برش
                </button>

                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => onToggleClipReverse(selectedLayoutItem.clip.id)}
                  title="پخش معکوس این کلیپ"
                  aria-pressed={selectedLayoutItem.clip.direction === 'reverse'}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] transition disabled:opacity-40 ${
                    selectedLayoutItem.clip.direction === 'reverse'
                      ? 'border-purple-400/50 bg-purple-500/20 text-purple-200'
                      : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10'
                  }`}
                >
                  <RotateCcw className="h-3 w-3" />
                  معکوس
                </button>

                {selectedLayoutItem.effectiveGapBefore > 0.05 && (
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() => onTrimClipEdges(selectedLayoutItem.clip.id, { gapBefore: 0 })}
                    title="چسباندن این کلیپ به کلیپ قبلی"
                    className="rounded-lg border border-amber-400/35 bg-amber-500/15 px-2 py-1 text-[11px] text-amber-200 hover:bg-amber-500/25"
                  >
                    چسباندن
                  </button>
                )}

                {videoLayout.items.length > 1 && (
                  <div className="inline-flex items-center gap-0.5 rounded-lg border border-white/10 bg-black/30 p-0.5" dir="ltr">
                    <button
                      type="button"
                      disabled={isExporting || selectedLayoutItem.clipIndex === 0}
                      onClick={() => onMoveClip(selectedLayoutItem.clip.id, -1)}
                      title="انتقال به چپ (زودتر)"
                      className="rounded p-1 text-zinc-300 hover:bg-white/10 disabled:opacity-30"
                    >
                      <ArrowLeft className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={
                        isExporting ||
                        selectedLayoutItem.clipIndex >= videoLayout.items.length - 1
                      }
                      onClick={() => onMoveClip(selectedLayoutItem.clip.id, 1)}
                      title="انتقال به راست (دیرتر)"
                      className="rounded p-1 text-zinc-300 hover:bg-white/10 disabled:opacity-30"
                    >
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => videoFileInputRef.current?.click()}
                  title="افزودن ویدیو جدید به تایم‌لاین"
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] text-zinc-200 hover:bg-white/10"
                >
                  <Plus className="h-3 w-3 text-sky-400" />
                  ویدیو
                </button>

                {videoLayout.items.length > 1 && (
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() => onDeleteClip(selectedLayoutItem.clip.id)}
                    title="حذف این کلیپ (Delete)"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-rose-500/15 hover:text-rose-300 disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {!videoCoverage.isCovered && videoTailRepeat === 'hold' ? (
              <>
                <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                  {videoCoverage.summaryLabel}
                </span>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => onAutoFillVideo(false)}
                  className="inline-flex items-center gap-1 rounded-lg bg-sky-500 px-2.5 py-1 text-[11px] font-semibold text-zinc-950 transition hover:bg-sky-400 disabled:opacity-40"
                >
                  <Repeat className="h-3 w-3" />
                  تکرار تا پایان
                </button>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => onAutoFillVideo(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-sky-400/40 bg-sky-500/15 px-2 py-1 text-[11px] font-medium text-sky-200 transition hover:bg-sky-500/25 disabled:opacity-40"
                >
                  <Sparkles className="h-3 w-3" />
                  بومرنگ
                </button>
              </>
            ) : (
              <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                {videoCoverage.summaryLabel}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Always-Visible 3-Track Visual Timeline (runs strictly LTR for standard video editing) */}
      <div className="flex items-stretch px-3 py-2.5" dir="ltr">
        {/* Track Labels Column */}
        <div
          className="flex w-16 shrink-0 flex-col justify-start gap-1.5 pt-4 pr-2 text-[10px] font-medium text-zinc-500"
          dir="rtl"
        >
          <div className="flex h-8 items-center gap-1 text-amber-300/90">
            <Music className="h-3 w-3 shrink-0" />
            <span>آهنگ</span>
          </div>
          <div className="flex h-11 items-center gap-1 text-sky-300/90">
            <Film className="h-3 w-3 shrink-0" />
            <span>ویدیو</span>
          </div>
          <div className="flex h-5 items-center gap-1 text-purple-300/90">
            <Type className="h-3 w-3 shrink-0" />
            <span>متن</span>
          </div>
        </div>

        {/* Scrollable Zoomable Track Canvas */}
        <div className="studio-scroll min-w-0 flex-1 overflow-x-auto px-2 pb-1">
          <div
            ref={trackAreaRef}
            onPointerMove={handleTrackPointerMove}
            onPointerUp={handleTrackPointerUp}
            onPointerCancel={handleTrackPointerUp}
            className="relative select-none"
            style={{ width: `${zoom * 100}%`, minWidth: '100%' }}
          >
            {/* Time Ruler (click/drag to scrub) */}
            <div
              role="slider"
              aria-label="خط‌کش زمان"
              aria-valuemin={0}
              aria-valuemax={safeDuration || 1}
              aria-valuenow={Math.round(currentTime * 10) / 10}
              tabIndex={0}
              onPointerDown={(e) => beginDrag({ kind: 'playhead' }, e)}
              className="relative h-4 cursor-ew-resize touch-none border-b border-white/[0.06]"
            >
              {ticks.map((t, i) => {
                const pct = safeDuration > 0 ? (t / safeDuration) * 100 : 0;
                return (
                  <span
                    key={i}
                    className="font-latin-mono pointer-events-none absolute top-0 -translate-x-1/2 text-[9px] text-zinc-500 first:translate-x-0 last:-translate-x-full"
                    style={{ left: `${pct}%` }}
                  >
                    {formatTimeDisplay(t)}
                  </span>
                );
              })}
            </div>

            <div className="relative space-y-1.5 pt-1">
              {/* Row 1: Song Waveform Track + Draggable In/Out Handles */}
              <div
                onPointerDown={(e) => beginDrag({ kind: 'playhead' }, e)}
                className="relative h-8 cursor-pointer overflow-hidden rounded-lg bg-white/[0.04] ring-1 ring-white/[0.06]"
              >
                <div className="pointer-events-none flex h-full w-full items-center gap-[1px] px-0.5">
                  {waveformPeaks.length > 0 ? (
                    waveformPeaks.map((peak, idx) => (
                      <span
                        key={idx}
                        className="flex-1 rounded-full bg-amber-300/45"
                        style={{ height: `${Math.max(12, Math.round(peak * 92))}%` }}
                      />
                    ))
                  ) : (
                    <div className="h-1.5 w-full rounded-full bg-amber-400/20" />
                  )}
                </div>

                {(isTrimOpen || hasCustomTrim) && (
                  <>
                    <div
                      className="pointer-events-none absolute inset-y-0 left-0 bg-black/70"
                      style={{ width: `${trimStartPct}%` }}
                    />
                    <div
                      className="pointer-events-none absolute inset-y-0 right-0 bg-black/70"
                      style={{ width: `${Math.max(0, 100 - trimEndPct)}%` }}
                    />
                    <div
                      className="pointer-events-none absolute inset-y-0 rounded-sm border-y-2 border-amber-400/90 bg-amber-400/10"
                      style={{
                        left: `${trimStartPct}%`,
                        width: `${Math.max(0.5, trimEndPct - trimStartPct)}%`,
                      }}
                    />
                  </>
                )}

                {safeDuration > 0 && (isTrimOpen || hasCustomTrim) && (
                  <button
                    type="button"
                    disabled={isExporting}
                    onPointerDown={(e) => beginDrag({ kind: 'song-start' }, e)}
                    aria-label="شروع بازه آهنگ"
                    title="بکشید تا شروع آهنگ مشخص شود"
                    style={{ left: `${trimStartPct}%` }}
                    className="absolute inset-y-0 z-20 flex w-2.5 -translate-x-1/2 cursor-ew-resize touch-none items-center justify-center rounded-l bg-amber-400 text-zinc-950 shadow hover:bg-amber-300"
                  >
                    <span className="h-3.5 w-0.5 rounded-full bg-zinc-950/75" />
                  </button>
                )}

                {safeDuration > 0 && (isTrimOpen || hasCustomTrim) && (
                  <button
                    type="button"
                    disabled={isExporting}
                    onPointerDown={(e) => beginDrag({ kind: 'song-end' }, e)}
                    aria-label="پایان بازه آهنگ"
                    title="بکشید تا پایان آهنگ مشخص شود"
                    style={{ left: `${trimEndPct}%` }}
                    className="absolute inset-y-0 z-20 flex w-2.5 -translate-x-1/2 cursor-ew-resize touch-none items-center justify-center rounded-r bg-amber-400 text-zinc-950 shadow hover:bg-amber-300"
                  >
                    <span className="h-3.5 w-0.5 rounded-full bg-zinc-950/75" />
                  </button>
                )}
              </div>

              {/* Row 2: Always-Visible Video Clips Timeline (Drag, Trim, Extend, Reorder, Copy, Drop Upload) */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsVideoDragOver(true);
                }}
                onDragLeave={() => setIsVideoDragOver(false)}
                onDrop={handleVideoDrop}
                className={`relative h-11 overflow-hidden rounded-lg transition ring-1 ${
                  isVideoDragOver
                    ? 'bg-sky-500/20 ring-sky-400'
                    : 'bg-white/[0.03] ring-white/[0.07]'
                }`}
              >
                {!hasVideoClips || videoLayout.items.length === 0 ? (
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() => videoFileInputRef.current?.click()}
                    dir="rtl"
                    className="flex h-full w-full items-center justify-center gap-2 border border-dashed border-sky-400/25 rounded-lg text-[11px] font-medium text-sky-300/85 transition hover:border-sky-400/60 hover:bg-sky-500/[0.07] hover:text-sky-200 disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>
                      افزودن ویدیو یا GIF به تایم‌لاین (
                      <span dir="ltr" className="font-latin-mono text-[10px]">
                        MP4, WebM, MOV, MKV, GIF
                      </span>
                      ) — برای جابجایی، برش و کپی
                    </span>
                  </button>
                ) : (
                  <>
                    {/* Faint auto-repeat tail preview indicator */}
                    {videoTailRepeat !== 'hold' && safeDuration > videoLayout.endTime + 0.1 && (
                      <div
                        className="pointer-events-none absolute inset-y-0.5 flex items-center justify-center rounded-md border border-dashed border-sky-400/35 bg-sky-500/[0.06] text-[10px] font-medium text-sky-300/75"
                        style={{
                          left: `${Math.min(100, (videoLayout.endTime / safeDuration) * 100)}%`,
                          width: `${Math.max(
                            0,
                            Math.min(100, ((safeDuration - videoLayout.endTime) / safeDuration) * 100),
                          )}%`,
                        }}
                      >
                        <span className="truncate px-1" dir="rtl">
                          {videoTailRepeat === 'pingpong' ? '⟲ بومرنگ خودکار' : '↻ تکرار خودکار'}
                        </span>
                      </div>
                    )}

                    {/* Active Video Clip Blocks */}
                    {safeDuration > 0 &&
                      videoLayout.items.map((item) => {
                        const leftPct = Math.max(
                          0,
                          Math.min(100, (item.timelineStart / safeDuration) * 100),
                        );
                        const rawWidthPct = (item.timelineDuration / safeDuration) * 100;
                        const widthPct = Math.max(1.5, Math.min(100 - leftPct, rawWidthPct));
                        const isSelected = selectedLayoutItem?.clip.id === item.clip.id;
                        const isReverse = item.clip.direction === 'reverse';
                        const isMoving =
                          dragState?.kind === 'clip-move' && dragState.clipId === item.clip.id;
                        const isDropTarget =
                          dragState?.kind === 'clip-move' &&
                          dragState.reorderTargetIndex === item.clipIndex;

                        const src = videoSources.find((s) => s.id === item.clip.sourceId);
                        const thumbs = src?.thumbnails ?? [];

                        return (
                          <div
                            key={item.clip.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectClip(item.clip.id);
                            }}
                            onPointerDown={(e) => {
                              onSelectClip(item.clip.id);
                              beginDrag(
                                {
                                  kind: 'clip-move',
                                  clipId: item.clip.id,
                                  clipIndex: item.clipIndex,
                                  initialX: e.clientX,
                                  initialStartOffset: videoStartOffset,
                                  initialGapBefore: item.effectiveGapBefore,
                                  clipDuration: item.timelineDuration,
                                  reorderTargetIndex: null,
                                },
                                e,
                              );
                            }}
                            title="بکشید تا جابجا شود • لبه‌ها را بکشید تا کم یا زیاد شود"
                            style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                            className={`group absolute inset-y-0.5 flex touch-none items-center justify-center overflow-hidden rounded-md border px-2 text-[10px] font-semibold transition-colors ${
                              isMoving ? 'z-20 cursor-grabbing opacity-90' : 'cursor-grab'
                            } ${
                              isDropTarget
                                ? 'border-amber-300 ring-2 ring-amber-400/70'
                                : isSelected
                                  ? 'z-10 border-sky-300 bg-sky-500/30 text-white shadow-[0_0_0_1px_rgba(56,189,248,0.45)]'
                                  : isReverse
                                    ? 'border-purple-400/45 bg-purple-500/20 text-purple-100 hover:border-purple-300'
                                    : 'border-sky-400/35 bg-sky-500/18 text-sky-100 hover:border-sky-300'
                            }`}
                          >
                            {/* Real Filmstrip Thumbnails */}
                            {thumbs.length > 0 && (
                              <div className="pointer-events-none absolute inset-0 flex overflow-hidden opacity-45">
                                {thumbs.map((thumbUrl, ti) => (
                                  <img
                                    key={ti}
                                    src={thumbUrl}
                                    alt=""
                                    draggable={false}
                                    className="h-full min-w-0 flex-1 object-cover"
                                  />
                                ))}
                                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-black/55" />
                              </div>
                            )}

                            {/* Crossfade wedge */}
                            {item.effectiveCrossfadeIn > 0.02 && (
                              <span
                                className="pointer-events-none absolute inset-y-0 left-0 bg-gradient-to-r from-indigo-400/70 to-transparent"
                                style={{
                                  width: `${Math.min(
                                    45,
                                    (item.effectiveCrossfadeIn / item.timelineDuration) * 100,
                                  )}%`,
                                }}
                              />
                            )}

                            {/* Clip Badge */}
                            <div className="font-latin-mono pointer-events-none relative z-10 flex min-w-0 items-center gap-1 truncate drop-shadow">
                              <span className="rounded bg-black/55 px-1 py-0.5 text-[9px] text-white">
                                #{item.clipIndex + 1}
                              </span>
                              {src?.mediaKind === 'gif' && (
                                <span className="rounded bg-purple-500/75 px-1 py-0.5 text-[8px] font-bold text-white">
                                  GIF
                                </span>
                              )}
                              {isReverse && <span className="text-purple-200">⟲</span>}
                              {Math.abs(item.playbackRate - 1) > 0.04 && (
                                <span className="rounded bg-black/55 px-1 text-[9px] text-amber-200">
                                  {item.playbackRate.toFixed(1)}×
                                </span>
                              )}
                              <span className="hidden rounded bg-black/45 px-1 text-[9px] text-white/90 sm:inline">
                                {item.timelineDuration.toFixed(1)}s
                              </span>
                            </div>

                            {/* Left edge trim/extend handle */}
                            <button
                              type="button"
                              disabled={isExporting}
                              aria-label={`تغییر شروع کلیپ ${item.clipIndex + 1}`}
                              title="بکشید تا شروع کلیپ کم یا زیاد شود"
                              onPointerDown={(e) => {
                                onSelectClip(item.clip.id);
                                beginDrag(
                                  {
                                    kind: 'clip-left',
                                    clipId: item.clip.id,
                                    initialX: e.clientX,
                                    initialTrimStart: item.clipStart,
                                    initialTrimEnd: item.clipEnd,
                                    maxSafeTime: item.maxSafeTime,
                                    playbackRate: item.playbackRate,
                                    direction: item.clip.direction,
                                  },
                                  e,
                                );
                              }}
                              className={`absolute inset-y-0 left-0 z-20 flex w-2.5 cursor-ew-resize touch-none items-center justify-center transition ${
                                isSelected
                                  ? 'bg-sky-300/85 hover:bg-sky-200'
                                  : 'bg-white/0 group-hover:bg-white/35'
                              }`}
                            >
                              {isSelected && <span className="h-4 w-0.5 rounded-full bg-zinc-950/75" />}
                            </button>

                            {/* Right edge trim/extend handle */}
                            <button
                              type="button"
                              disabled={isExporting}
                              aria-label={`تغییر پایان کلیپ ${item.clipIndex + 1}`}
                              title="بکشید تا پایان کلیپ کم یا زیاد شود"
                              onPointerDown={(e) => {
                                onSelectClip(item.clip.id);
                                beginDrag(
                                  {
                                    kind: 'clip-right',
                                    clipId: item.clip.id,
                                    initialX: e.clientX,
                                    initialTrimStart: item.clipStart,
                                    initialTrimEnd: item.clipEnd,
                                    maxSafeTime: item.maxSafeTime,
                                    playbackRate: item.playbackRate,
                                    direction: item.clip.direction,
                                  },
                                  e,
                                );
                              }}
                              className={`absolute inset-y-0 right-0 z-20 flex w-2.5 cursor-ew-resize touch-none items-center justify-center transition ${
                                isSelected
                                  ? 'bg-sky-300/85 hover:bg-sky-200'
                                  : 'bg-white/0 group-hover:bg-white/35'
                              }`}
                            >
                              {isSelected && <span className="h-4 w-0.5 rounded-full bg-zinc-950/75" />}
                            </button>
                          </div>
                        );
                      })}
                  </>
                )}
              </div>

              {/* Row 3: Subtitles & Custom Text Bars */}
              <div
                onPointerDown={(e) => beginDrag({ kind: 'playhead' }, e)}
                className="relative h-5 cursor-pointer overflow-hidden rounded-md bg-white/[0.03] ring-1 ring-white/[0.05]"
              >
                {safeDuration > 0 &&
                  originalCues.map((cue) => {
                    const left = Math.max(0, Math.min(100, (cue.startTime / safeDuration) * 100));
                    const width = Math.max(
                      0.5,
                      Math.min(100 - left, ((cue.endTime - cue.startTime) / safeDuration) * 100),
                    );
                    return (
                      <span
                        key={cue.id}
                        title={cue.text}
                        className="absolute top-0.5 h-[42%] rounded-sm bg-sky-400/60"
                        style={{ left: `${left}%`, width: `${width}%` }}
                      />
                    );
                  })}

                {safeDuration > 0 &&
                  translationCues.map((cue) => {
                    const left = Math.max(0, Math.min(100, (cue.startTime / safeDuration) * 100));
                    const width = Math.max(
                      0.5,
                      Math.min(100 - left, ((cue.endTime - cue.startTime) / safeDuration) * 100),
                    );
                    return (
                      <span
                        key={cue.id}
                        title={cue.text}
                        className="absolute bottom-0.5 h-[42%] rounded-sm bg-amber-400/65"
                        style={{ left: `${left}%`, width: `${width}%` }}
                      />
                    );
                  })}

                {safeDuration > 0 &&
                  textOverlays
                    .filter((o) => o.visible && o.text.trim())
                    .map((ov) => {
                      const start = ov.alwaysVisible ? 0 : ov.startTime;
                      const end = ov.alwaysVisible ? safeDuration : ov.endTime;
                      const left = Math.max(0, Math.min(100, (start / safeDuration) * 100));
                      const width = Math.max(
                        0.8,
                        Math.min(100 - left, ((end - start) / safeDuration) * 100),
                      );
                      return (
                        <span
                          key={ov.id}
                          title={ov.text}
                          className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-purple-400/80"
                          style={{ left: `${left}%`, width: `${width}%` }}
                        />
                      );
                    })}
              </div>

              {/* Continuous Vertical Playhead Line */}
              <div
                className="pointer-events-none absolute -top-4 bottom-0 z-30 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_8px_rgba(255,255,255,0.8)]"
                style={{ left: `${progressPct}%` }}
              >
                <span className="absolute -top-0.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full border-2 border-[#0c0d13] bg-white shadow" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
