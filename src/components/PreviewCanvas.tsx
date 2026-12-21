import { useCallback, useEffect, useRef, useState } from 'react';
import { Crosshair, Move, RotateCcw } from 'lucide-react';
import type {
  AspectRatioKey,
  BackgroundConfig,
  BoxBounds,
  BoxPosition,
  SubtitleCue,
  TrackKey,
  TrackPositions,
  TrackStyle,
} from '../types/studio';
import { ASPECT_RATIOS } from '../types/studio';
import { renderStudioFrame, type BackgroundVideoFrame } from '../utils/canvasRenderer';
import { getActiveCue } from '../utils/subtitleParser';

interface PreviewCanvasProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  aspectRatio: AspectRatioKey;
  currentTime: number;
  isPlaying: boolean;
  isExporting: boolean;
  exportBadgeLabel?: string;
  backgroundImage: HTMLImageElement | null;
  getBackgroundVideoFrame?: (songTime: number, isPlaying: boolean) => BackgroundVideoFrame | null;
  videoFrameRevision?: number;
  videoBadgeLabel?: string | null;
  backgroundConfig: BackgroundConfig;
  originalCues: SubtitleCue[];
  translationCues: SubtitleCue[];
  originalStyle: TrackStyle;
  translationStyle: TrackStyle;
  positions: TrackPositions;
  getFrequencyData: () => Uint8Array | null;
  onPositionChange: (track: TrackKey, position: BoxPosition) => void;
  onResetPositions: () => void;
}

const CENTER_SNAP_THRESHOLD = 0.016;

function hitTestBounds(
  canvasX: number,
  canvasY: number,
  bounds: Partial<Record<TrackKey, BoxBounds>>,
): TrackKey | null {
  const padding = 10;
  const order: TrackKey[] = ['translation', 'original'];
  for (const track of order) {
    const b = bounds[track];
    if (!b) continue;
    if (
      canvasX >= b.x - padding &&
      canvasX <= b.x + b.width + padding &&
      canvasY >= b.y - padding &&
      canvasY <= b.y + b.height + padding
    ) {
      return track;
    }
  }
  return null;
}

export function PreviewCanvas({
  canvasRef,
  aspectRatio,
  currentTime,
  isPlaying,
  isExporting,
  exportBadgeLabel,
  backgroundImage,
  getBackgroundVideoFrame,
  videoFrameRevision = 0,
  videoBadgeLabel,
  backgroundConfig,
  originalCues,
  translationCues,
  originalStyle,
  translationStyle,
  positions,
  getFrequencyData,
  onPositionChange,
  onResetPositions,
}: PreviewCanvasProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const boundsRef = useRef<Partial<Record<TrackKey, BoxBounds>>>({});
  const dragOffsetRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });

  const [displaySize, setDisplaySize] = useState<{ width: number; height: number }>({
    width: 720,
    height: 405,
  });
  const [hoveredTrack, setHoveredTrack] = useState<TrackKey | null>(null);
  const [draggingTrack, setDraggingTrack] = useState<TrackKey | null>(null);
  const [showCenterSnapGuide, setShowCenterSnapGuide] = useState(false);
  const [fontsLoadedTick, setFontsLoadedTick] = useState(0);

  const dims = ASPECT_RATIOS[aspectRatio];

  useEffect(() => {
    let active = true;
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (active) setFontsLoadedTick((t) => t + 1);
      });
    }
    return () => {
      active = false;
    };
  }, [originalStyle.fontFamily, translationStyle.fontFamily]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const computeFit = () => {
      const rect = stage.getBoundingClientRect();
      const pad = 32;
      const availW = Math.max(200, rect.width - pad);
      const availH = Math.max(200, rect.height - pad);
      const ratio = dims.width / dims.height;

      let fitW = availW;
      let fitH = fitW / ratio;

      if (fitH > availH) {
        fitH = availH;
        fitW = fitH * ratio;
      }

      setDisplaySize({
        width: Math.max(160, Math.floor(fitW)),
        height: Math.max(160, Math.floor(fitH)),
      });
    };

    computeFit();
    const observer = new ResizeObserver(computeFit);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [dims.width, dims.height]);

  const drawNow = useCallback(() => {
    if (isExporting) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (canvas.width !== dims.width) canvas.width = dims.width;
    if (canvas.height !== dims.height) canvas.height = dims.height;

    const freqData = backgroundConfig.showVisualizer ? getFrequencyData() : null;
    const videoFrame = getBackgroundVideoFrame
      ? getBackgroundVideoFrame(currentTime, isPlaying)
      : null;

    const { bounds } = renderStudioFrame({
      ctx,
      width: dims.width,
      height: dims.height,
      currentTime,
      backgroundImage,
      backgroundVideo: videoFrame,
      backgroundConfig,
      originalCues,
      translationCues,
      originalStyle,
      translationStyle,
      positions,
      frequencyData: freqData,
      interactive: {
        hoveredTrack,
        draggingTrack,
        showCenterSnapGuide,
      },
    });

    boundsRef.current = bounds;
  }, [
    isExporting,
    isPlaying,
    canvasRef,
    dims.width,
    dims.height,
    currentTime,
    backgroundImage,
    getBackgroundVideoFrame,
    backgroundConfig,
    originalCues,
    translationCues,
    originalStyle,
    translationStyle,
    positions,
    hoveredTrack,
    draggingTrack,
    showCenterSnapGuide,
    getFrequencyData,
  ]);

  useEffect(() => {
    drawNow();
  }, [drawNow, fontsLoadedTick, videoFrameRevision]);

  useEffect(() => {
    if (!isPlaying || isExporting) return;
    let rafId = 0;

    const loop = () => {
      drawNow();
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, isExporting, drawNow]);

  const toCanvasCoords = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * dims.width,
      y: ((event.clientY - rect.top) / rect.height) * dims.height,
    };
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (isExporting) return;
    const { x, y } = toCanvasCoords(event);
    const hit = hitTestBounds(x, y, boundsRef.current);
    if (!hit) return;

    const box = boundsRef.current[hit];
    if (!box) return;

    event.currentTarget.setPointerCapture(event.pointerId);
    dragOffsetRef.current = {
      dx: x - box.centerX,
      dy: y - box.centerY,
    };
    setDraggingTrack(hit);
    setHoveredTrack(hit);
    setShowCenterSnapGuide(Math.abs(positions[hit].x - 0.5) <= CENTER_SNAP_THRESHOLD);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (isExporting) return;
    const { x, y } = toCanvasCoords(event);

    if (draggingTrack) {
      const targetCenterX = x - dragOffsetRef.current.dx;
      const targetCenterY = y - dragOffsetRef.current.dy;

      let normX = Math.max(0.05, Math.min(0.95, targetCenterX / dims.width));
      const normY = Math.max(0.05, Math.min(0.95, targetCenterY / dims.height));

      if (Math.abs(normX - 0.5) <= CENTER_SNAP_THRESHOLD) {
        normX = 0.5;
        setShowCenterSnapGuide(true);
      } else {
        setShowCenterSnapGuide(false);
      }

      onPositionChange(draggingTrack, { x: normX, y: normY });
      return;
    }

    const hit = hitTestBounds(x, y, boundsRef.current);
    if (hit !== hoveredTrack) {
      setHoveredTrack(hit);
    }
  };

  const endDrag = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (draggingTrack) {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      setDraggingTrack(null);
      setShowCenterSnapGuide(false);
    }
  };

  const activeOrig = getActiveCue(originalCues, currentTime);
  const activeTrans = getActiveCue(translationCues, currentTime);
  const inSilentGap = !activeOrig && !activeTrans;

  const cursorClass = isExporting
    ? 'cursor-wait'
    : draggingTrack
      ? 'cursor-grabbing'
      : hoveredTrack
        ? 'cursor-grab'
        : 'cursor-default';

  return (
    <section
      aria-label="Live video preview canvas"
      className="flex min-h-0 flex-1 flex-col bg-[radial-gradient(ellipse_at_center,_rgba(30,34,54,0.38)_0%,_rgba(9,10,14,1)_72%)]"
    >
      {/* Minimal Calm Stage Subbar */}
      <div className="flex items-center justify-between gap-2 px-5 pt-3.5 pb-1 text-xs">
        <div className="flex items-center gap-2.5 text-zinc-400">
          <span className="font-mono text-[11px] text-zinc-500">
            {dims.width} × {dims.height}
          </span>
          {videoBadgeLabel && (
            <>
              <span className="text-zinc-700">•</span>
              <span className="rounded-md bg-sky-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-300">
                {videoBadgeLabel}
              </span>
            </>
          )}
          <span className="text-zinc-700">•</span>
          {showCenterSnapGuide ? (
            <span className="inline-flex items-center gap-1 font-medium text-sky-400">
              <Crosshair className="h-3.5 w-3.5" />
              Snapped to center
            </span>
          ) : inSilentGap && !isExporting ? (
            <span className="text-zinc-500">Silent gap — lyrics hidden</span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-zinc-400">
              <Move className="h-3.5 w-3.5 text-zinc-500" />
              Drag text directly on preview
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={isExporting}
          onClick={onResetPositions}
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-zinc-400 transition hover:bg-white/5 hover:text-zinc-100 disabled:opacity-40"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Positions
        </button>
      </div>

      {/* Hero Video Stage */}
      <div
        ref={stageRef}
        className="relative flex min-h-[280px] flex-1 items-center justify-center overflow-hidden p-4"
      >
        <div
          className="relative overflow-hidden rounded-2xl bg-black shadow-[0_24px_80px_-12px_rgba(0,0,0,0.85)] ring-1 ring-white/10 transition-[width,height] duration-200 ease-out"
          style={{
            width: `${displaySize.width}px`,
            height: `${displaySize.height}px`,
          }}
        >
          <canvas
            ref={canvasRef}
            width={dims.width}
            height={dims.height}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onPointerLeave={() => {
              if (!draggingTrack) setHoveredTrack(null);
            }}
            className={`block h-full w-full touch-none ${cursorClass}`}
          />

          {isExporting && (
            <div className="pointer-events-none absolute top-3.5 left-3.5 inline-flex items-center gap-2 rounded-full border border-rose-500/40 bg-zinc-950/85 px-3 py-1 text-xs font-semibold text-rose-300 backdrop-blur-sm">
              <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" />
              {exportBadgeLabel || 'REC • 30 FPS'}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
