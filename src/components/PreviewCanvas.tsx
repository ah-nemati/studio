import { useCallback, useEffect, useRef, useState } from 'react';
import { Crosshair, Move, RotateCcw } from 'lucide-react';
import type {
  BackgroundConfig,
  BoxBounds,
  BoxPosition,
  LogoRegion,
  SubtitleCue,
  TextDirection,
  TextOverlay,
  TrackPositions,
  TrackStyle,
} from '../types/studio';
import { renderStudioFrame, type BackgroundVideoFrame } from '../utils/canvasRenderer';
import { ensureFontsLoadedForStyles } from '../utils/fontLoader';
import type { LogoRegionBounds } from '../utils/logoRemover';
import { getActiveCue } from '../utils/subtitleParser';

interface PreviewCanvasProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  outputDims: { width: number; height: number };
  currentTime: number;
  currentTimeRef?: React.MutableRefObject<number>;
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
  originalDirection: TextDirection;
  translationDirection: TextDirection;
  textOverlays: TextOverlay[];
  logoRegions?: LogoRegion[];
  activeLogoRegionId?: string | null;
  onSelectLogoRegion?: (id: string | null) => void;
  onUpdateLogoRegion?: (id: string, patch: Partial<LogoRegion>) => void;
  positions: TrackPositions;
  onPositionChange: (targetId: string, position: BoxPosition) => void;
  onSelectOverlay?: (overlayId: string) => void;
  onResetPositions: () => void;
}

const CENTER_SNAP_THRESHOLD = 0.016;

function hitTestBounds(
  canvasX: number,
  canvasY: number,
  bounds: Record<string, BoxBounds>,
): string | null {
  const padding = 10;
  // Hit-test topmost layers first (custom overlays -> translation -> original)
  const keys = Object.keys(bounds).reverse();
  for (const key of keys) {
    const b = bounds[key];
    if (!b) continue;
    if (
      canvasX >= b.x - padding &&
      canvasX <= b.x + b.width + padding &&
      canvasY >= b.y - padding &&
      canvasY <= b.y + b.height + padding
    ) {
      return key;
    }
  }
  return null;
}

function hitTestLogoAction(
  canvasX: number,
  canvasY: number,
  logoBounds: Record<string, LogoRegionBounds>,
): { id: string; action: 'move' | 'resize' } | null {
  const keys = Object.keys(logoBounds).reverse();
  // Test resize handles first so small boxes remain easy to resize
  for (const key of keys) {
    const b = logoBounds[key];
    if (!b) continue;
    const hitR = Math.max(18, b.handleRadius + 14);
    const dist = Math.hypot(canvasX - b.handleX, canvasY - b.handleY);
    if (dist <= hitR) {
      return { id: key, action: 'resize' };
    }
  }
  for (const key of keys) {
    const b = logoBounds[key];
    if (!b) continue;
    if (
      canvasX >= b.x - 6 &&
      canvasX <= b.x + b.width + 6 &&
      canvasY >= b.y - 6 &&
      canvasY <= b.y + b.height + 6
    ) {
      return { id: key, action: 'move' };
    }
  }
  return null;
}

export function PreviewCanvas({
  canvasRef,
  outputDims,
  currentTime,
  currentTimeRef,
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
  originalDirection,
  translationDirection,
  textOverlays,
  logoRegions = [],
  activeLogoRegionId = null,
  onSelectLogoRegion,
  onUpdateLogoRegion,
  positions,
  onPositionChange,
  onSelectOverlay,
  onResetPositions,
}: PreviewCanvasProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const boundsRef = useRef<Record<string, BoxBounds>>({});
  const logoBoundsRef = useRef<Record<string, LogoRegionBounds>>({});
  const dragOffsetRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const logoDragRef = useRef<{
    id: string;
    action: 'move' | 'resize';
    startX: number;
    startY: number;
    orig: LogoRegion;
  } | null>(null);

  const [displaySize, setDisplaySize] = useState<{ width: number; height: number }>({
    width: 720,
    height: 405,
  });
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [showCenterSnapGuide, setShowCenterSnapGuide] = useState(false);
  const [fontsLoadedTick, setFontsLoadedTick] = useState(0);

  const dims = outputDims;

  const overlayFontsKey = textOverlays
    .map((o) => `${o.style.fontFamily}-${o.style.fontWeight}-${o.style.italic ? 'i' : 'n'}`)
    .join('|');

  useEffect(() => {
    let active = true;
    const bump = () => {
      if (active) setFontsLoadedTick((t) => t + 1);
    };
    const stylesToLoad = [
      originalStyle,
      translationStyle,
      ...textOverlays.map((o) => o.style),
    ];
    void ensureFontsLoadedForStyles(stylesToLoad).then(bump);
    if (typeof document !== 'undefined' && document.fonts) {
      document.fonts.addEventListener('loadingdone', bump);
    }
    return () => {
      active = false;
      if (typeof document !== 'undefined' && document.fonts) {
        document.fonts.removeEventListener('loadingdone', bump);
      }
    };
  }, [
    originalStyle.fontFamily,
    originalStyle.fontWeight,
    originalStyle.italic,
    translationStyle.fontFamily,
    translationStyle.fontWeight,
    translationStyle.italic,
    overlayFontsKey,
  ]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const computeFit = () => {
      const rect = stage.getBoundingClientRect();
      const isNarrow = rect.width < 640;
      const pad = isNarrow ? 12 : 24;
      const availW = Math.max(180, rect.width - pad);
      const availH = Math.max(140, rect.height - pad);
      const ratio = dims.width / dims.height;

      let fitW = availW;
      let fitH = fitW / ratio;

      if (fitH > availH) {
        fitH = availH;
        fitW = fitH * ratio;
      }

      setDisplaySize({
        width: Math.max(140, Math.floor(fitW)),
        height: Math.max(100, Math.floor(fitH)),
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

    const liveTime = isPlaying && currentTimeRef ? currentTimeRef.current : currentTime;
    const videoFrame = getBackgroundVideoFrame
      ? getBackgroundVideoFrame(liveTime, isPlaying)
      : null;

    // Never flash the dark empty gradient while a <video> deck is momentarily mid-seek (readyState < 2)
    if (videoBadgeLabel && !videoFrame && !isExporting) {
      return;
    }

    const { bounds, logoBounds } = renderStudioFrame({
      ctx,
      width: dims.width,
      height: dims.height,
      currentTime: liveTime,
      backgroundImage,
      backgroundVideo: videoFrame,
      backgroundConfig,
      originalCues,
      translationCues,
      originalStyle,
      translationStyle,
      originalDirection,
      translationDirection,
      textOverlays,
      logoRegions,
      positions,
      interactive: {
        hoveredId,
        draggingId,
        showCenterSnapGuide,
        activeLogoId: activeLogoRegionId,
      },
    });

    boundsRef.current = bounds;
    logoBoundsRef.current = logoBounds;
  }, [
    isExporting,
    isPlaying,
    canvasRef,
    dims.width,
    dims.height,
    currentTime,
    currentTimeRef,
    backgroundImage,
    getBackgroundVideoFrame,
    backgroundConfig,
    originalCues,
    translationCues,
    originalStyle,
    translationStyle,
    originalDirection,
    translationDirection,
    textOverlays,
    logoRegions,
    activeLogoRegionId,
    positions,
    hoveredId,
    draggingId,
    showCenterSnapGuide,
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

    // Check text boxes first if user explicitly clicks a text overlay on top; otherwise check logo regions
    const textHit = hitTestBounds(x, y, boundsRef.current);
    const logoHit = hitTestLogoAction(x, y, logoBoundsRef.current);

    if (logoHit && (logoHit.action === 'resize' || !textHit)) {
      const orig = logoRegions.find((r) => r.id === logoHit.id);
      if (orig) {
        event.currentTarget.setPointerCapture(event.pointerId);
        logoDragRef.current = {
          id: logoHit.id,
          action: logoHit.action,
          startX: x,
          startY: y,
          orig: { ...orig },
        };
        onSelectLogoRegion?.(logoHit.id);
        return;
      }
    }

    const hit = textHit;
    if (!hit) return;

    const box = boundsRef.current[hit];
    if (!box) return;

    event.currentTarget.setPointerCapture(event.pointerId);
    dragOffsetRef.current = {
      dx: x - box.centerX,
      dy: y - box.centerY,
    };
    setDraggingId(hit);
    setHoveredId(hit);
    if (hit !== 'original' && hit !== 'translation') {
      onSelectOverlay?.(hit);
    }

    const posX =
      hit === 'original'
        ? positions.original.x
        : hit === 'translation'
          ? positions.translation.x
          : textOverlays.find((o) => o.id === hit)?.position.x ?? 0.5;
    setShowCenterSnapGuide(Math.abs(posX - 0.5) <= CENTER_SNAP_THRESHOLD);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (isExporting) return;
    const { x, y } = toCanvasCoords(event);

    if (logoDragRef.current && onUpdateLogoRegion) {
      const drag = logoDragRef.current;
      const dxNorm = (x - drag.startX) / dims.width;
      const dyNorm = (y - drag.startY) / dims.height;
      if (drag.action === 'move') {
        const nextX = Math.max(0, Math.min(1 - drag.orig.width, drag.orig.x + dxNorm));
        const nextY = Math.max(0, Math.min(1 - drag.orig.height, drag.orig.y + dyNorm));
        onUpdateLogoRegion(drag.id, {
          x: Number(nextX.toFixed(4)),
          y: Number(nextY.toFixed(4)),
        });
      } else {
        const nextW = Math.max(0.04, Math.min(1 - drag.orig.x, drag.orig.width + dxNorm));
        const nextH = Math.max(0.03, Math.min(1 - drag.orig.y, drag.orig.height + dyNorm));
        onUpdateLogoRegion(drag.id, {
          width: Number(nextW.toFixed(4)),
          height: Number(nextH.toFixed(4)),
        });
      }
      return;
    }

    if (draggingId) {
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

      onPositionChange(draggingId, { x: normX, y: normY });
      return;
    }

    const hit = hitTestBounds(x, y, boundsRef.current);
    if (hit !== hoveredId) {
      setHoveredId(hit);
    }
  };

  const endDrag = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (logoDragRef.current) {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      logoDragRef.current = null;
    }
    if (draggingId) {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      setDraggingId(null);
      setShowCenterSnapGuide(false);
    }
  };

  const activeOrig = getActiveCue(originalCues, currentTime);
  const activeTrans = getActiveCue(translationCues, currentTime);
  const hasVisibleOverlay = textOverlays.some(
    (o) =>
      o.visible &&
      o.text.trim() &&
      (o.alwaysVisible || (currentTime >= o.startTime && currentTime <= o.endTime)),
  );
  const inSilentGap = !activeOrig && !activeTrans && !hasVisibleOverlay;

  const cursorClass = isExporting
    ? 'cursor-wait'
    : draggingId
      ? 'cursor-grabbing'
      : hoveredId
        ? 'cursor-grab'
        : 'cursor-default';

  return (
    <section
      aria-label="پیش‌نمایش زنده ویدیو"
      className="flex min-h-0 flex-1 flex-col bg-[radial-gradient(ellipse_at_center,_rgba(30,34,54,0.4)_0%,_rgba(9,10,14,1)_72%)]"
    >
      {/* Desktop Stage Bar (hidden on mobile to maximize preview size) */}
      <div className="hidden flex-wrap items-center justify-between gap-2 px-4 pt-2.5 pb-1 text-xs lg:flex">
        <div className="flex flex-wrap items-center gap-2 text-zinc-400">
          <span dir="ltr" className="font-latin-mono inline-block text-[11px] text-zinc-500">
            {dims.width} × {dims.height}
          </span>
          {videoBadgeLabel && (
            <>
              <span className="text-zinc-700">•</span>
              <span className="rounded-md bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-300">
                {videoBadgeLabel}
              </span>
            </>
          )}
          <span className="text-zinc-700">•</span>
          {showCenterSnapGuide ? (
            <span className="inline-flex items-center gap-1 font-medium text-sky-400">
              <Crosshair className="h-3.5 w-3.5" />
              وسط قفل شد
            </span>
          ) : inSilentGap && !isExporting ? (
            <span className="text-zinc-500">لحظه بی‌متن</span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-zinc-400">
              <Move className="h-3.5 w-3.5 text-zinc-500" />
              متن‌ها را روی تصویر بکشید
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
          بازنشانی مکان
        </button>
      </div>

      {/* Hero Stage */}
      <div
        ref={stageRef}
        className="relative flex aspect-video max-h-[34dvh] w-full items-center justify-center overflow-hidden p-1.5 lg:aspect-auto lg:max-h-none lg:min-h-[220px] lg:flex-1 lg:p-3"
      >
        <div
          className="relative overflow-hidden rounded-xl bg-black shadow-[0_16px_60px_-12px_rgba(0,0,0,0.85)] ring-1 ring-white/10 transition-[width,height] duration-200 ease-out lg:rounded-2xl"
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
              if (!draggingId) setHoveredId(null);
            }}
            className={`block h-full w-full touch-none ${cursorClass}`}
          />

          {/* Compact mobile-only reset button */}
          {!isExporting && (
            <button
              type="button"
              onClick={onResetPositions}
              aria-label="بازنشانی مکان متن‌ها"
              title="بازنشانی مکان متن‌ها"
              className="absolute top-2 left-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-zinc-200 backdrop-blur-sm transition hover:bg-black/80 lg:hidden"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}

          {isExporting && (
            <div className="pointer-events-none absolute top-3.5 right-3.5 inline-flex items-center gap-2 rounded-full border border-rose-500/40 bg-zinc-950/85 px-3 py-1 text-xs font-semibold text-rose-300 backdrop-blur-sm">
              <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" />
              <span className="font-latin-mono">{exportBadgeLabel || 'REC • 30 FPS'}</span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
