import type {
  BackgroundConfig,
  BoxBounds,
  SubtitleCue,
  TrackKey,
  TrackPositions,
  TrackStyle,
} from '../types/studio';
import {
  enforcePersianRTL,
  getActiveCue,
  getCueFadeOpacity,
} from './subtitleParser';

export interface BackgroundVideoFrame {
  primary: HTMLVideoElement | HTMLCanvasElement | ImageBitmap | null;
  primaryWidth?: number;
  primaryHeight?: number;
  secondary?: HTMLVideoElement | HTMLCanvasElement | ImageBitmap | null;
  secondaryWidth?: number;
  secondaryHeight?: number;
  /** 0..1 opacity of secondary drawn over primary */
  blendAlpha?: number;
}

export interface RenderFrameParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  currentTime: number;
  backgroundImage: HTMLImageElement | null;
  backgroundVideo?: BackgroundVideoFrame | null;
  backgroundConfig: BackgroundConfig;
  originalCues: SubtitleCue[];
  translationCues: SubtitleCue[];
  originalStyle: TrackStyle;
  translationStyle: TrackStyle;
  positions: TrackPositions;
  frequencyData: Uint8Array | null;
  /** Preview-only interactive state (disabled during video export) */
  interactive?: {
    hoveredTrack: TrackKey | null;
    draggingTrack: TrackKey | null;
    showCenterSnapGuide: boolean;
  };
}

export interface RenderFrameResult {
  bounds: Partial<Record<TrackKey, BoxBounds>>;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  const normalized =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);

  const r = parseInt(normalized.slice(0, 2), 16) || 0;
  const g = parseInt(normalized.slice(2, 4), 16) || 0;
  const b = parseInt(normalized.slice(4, 6), 16) || 0;
  const clampedAlpha = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${clampedAlpha.toFixed(4)})`;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  isRTL: boolean,
): string[] {
  const paragraphs = text.split('\n');
  const wrapped: string[] = [];

  for (const rawParagraph of paragraphs) {
    const paragraph = rawParagraph.trim();
    if (!paragraph) continue;

    const words = paragraph.split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      const measured = ctx.measureText(isRTL ? enforcePersianRTL(candidate) : candidate).width;

      if (measured <= maxWidth || !currentLine) {
        currentLine = candidate;
      } else {
        wrapped.push(currentLine);
        currentLine = word;
      }
    }

    if (currentLine) {
      wrapped.push(currentLine);
    }
  }

  return wrapped.length > 0 ? wrapped : [text.trim()];
}

interface ResolvedMediaSource {
  source: CanvasImageSource;
  width: number;
  height: number;
}

function resolveDrawableSource(
  raw: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement | ImageBitmap | null | undefined,
  explicitWidth?: number,
  explicitHeight?: number,
): ResolvedMediaSource | null {
  if (!raw) return null;

  if (typeof HTMLImageElement !== 'undefined' && raw instanceof HTMLImageElement) {
    if (!raw.complete || raw.naturalWidth <= 0 || raw.naturalHeight <= 0) return null;
    return { source: raw, width: raw.naturalWidth, height: raw.naturalHeight };
  }

  if (typeof HTMLVideoElement !== 'undefined' && raw instanceof HTMLVideoElement) {
    if (raw.readyState < 2 || raw.videoWidth <= 0 || raw.videoHeight <= 0) return null;
    return { source: raw, width: raw.videoWidth, height: raw.videoHeight };
  }

  const w = explicitWidth ?? (raw as HTMLCanvasElement | ImageBitmap).width;
  const h = explicitHeight ?? (raw as HTMLCanvasElement | ImageBitmap).height;
  if (!w || !h || w <= 0 || h <= 0) return null;
  return { source: raw, width: w, height: h };
}

function getKenBurnsTransform(
  width: number,
  height: number,
  currentTime: number,
  enabled: boolean,
): { scale: number; panX: number; panY: number } {
  if (!enabled) {
    return { scale: 1, panX: 0, panY: 0 };
  }
  const cycleSeconds = 28;
  const phase = (currentTime / cycleSeconds) * Math.PI * 2;
  // Smoothly oscillates between 1.00 and 1.12 without jumps
  return {
    scale: 1 + 0.06 * (1 - Math.cos(phase)),
    panX: Math.sin(phase * 0.5) * width * 0.018,
    panY: Math.cos(phase * 0.5) * height * 0.012,
  };
}

function drawFittedMedia(
  ctx: CanvasRenderingContext2D,
  media: ResolvedMediaSource,
  width: number,
  height: number,
  mode: 'cover' | 'contain',
  blurPx: number,
  kenBurns: { scale: number; panX: number; panY: number },
  alpha: number,
): void {
  if (alpha <= 0.001) return;

  const blurMargin = blurPx > 0 ? blurPx * 3 : 0;
  const targetW = mode === 'cover' ? width + blurMargin * 2 : width;
  const targetH = mode === 'cover' ? height + blurMargin * 2 : height;
  const fitScale =
    mode === 'cover'
      ? Math.max(targetW / media.width, targetH / media.height)
      : Math.min(targetW / media.width, targetH / media.height);

  const drawW = media.width * fitScale * kenBurns.scale;
  const drawH = media.height * fitScale * kenBurns.scale;
  const drawX = (width - drawW) / 2 + kenBurns.panX;
  const drawY = (height - drawH) / 2 + kenBurns.panY;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.filter = blurPx > 0 ? `blur(${blurPx}px)` : 'none';
  ctx.drawImage(media.source, drawX, drawY, drawW, drawH);
  ctx.filter = 'none';
  ctx.restore();
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  currentTime: number,
  image: HTMLImageElement | null,
  videoFrame: BackgroundVideoFrame | null | undefined,
  config: BackgroundConfig,
): void {
  ctx.save();

  const primaryVideo = resolveDrawableSource(
    videoFrame?.primary,
    videoFrame?.primaryWidth,
    videoFrame?.primaryHeight,
  );
  const secondaryVideo = primaryVideo
    ? resolveDrawableSource(
        videoFrame?.secondary,
        videoFrame?.secondaryWidth,
        videoFrame?.secondaryHeight,
      )
    : null;
  const blendAlpha = secondaryVideo ? Math.max(0, Math.min(1, videoFrame?.blendAlpha ?? 0)) : 0;

  const fallbackImage = primaryVideo ? null : resolveDrawableSource(image);
  const primaryMedia = primaryVideo ?? fallbackImage;

  if (primaryMedia) {
    const kenBurns = getKenBurnsTransform(width, height, currentTime, config.kenBurns);

    if (config.fit === 'contain') {
      // Blurred cover backdrop fills letterboxing cleanly on aspect-ratio mismatches
      const backdropBlur = Math.max(20, config.blur);
      drawFittedMedia(ctx, primaryMedia, width, height, 'cover', backdropBlur, { scale: 1.06, panX: 0, panY: 0 }, 1);
      if (secondaryVideo && blendAlpha > 0.001) {
        drawFittedMedia(
          ctx,
          secondaryVideo,
          width,
          height,
          'cover',
          backdropBlur,
          { scale: 1.06, panX: 0, panY: 0 },
          blendAlpha,
        );
      }
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.fillRect(0, 0, width, height);

      drawFittedMedia(ctx, primaryMedia, width, height, 'contain', config.blur, kenBurns, 1);
      if (secondaryVideo && blendAlpha > 0.001) {
        drawFittedMedia(ctx, secondaryVideo, width, height, 'contain', config.blur, kenBurns, blendAlpha);
      }
    } else {
      drawFittedMedia(ctx, primaryMedia, width, height, 'cover', config.blur, kenBurns, 1);
      if (secondaryVideo && blendAlpha > 0.001) {
        drawFittedMedia(ctx, secondaryVideo, width, height, 'cover', config.blur, kenBurns, blendAlpha);
      }
    }
  } else {
    // Sleek dark-mode studio backdrop fallback when no photo or video is loaded
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#09090b');
    grad.addColorStop(0.5, '#111322');
    grad.addColorStop(1, '#09090b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    const glow = ctx.createRadialGradient(
      width * 0.5,
      height * 0.38,
      0,
      width * 0.5,
      height * 0.38,
      Math.max(width, height) * 0.55,
    );
    glow.addColorStop(0, 'rgba(99, 102, 241, 0.14)');
    glow.addColorStop(1, 'rgba(9, 9, 11, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  }

  // Dim / overlay darkness (0% - 85%)
  const dimAlpha = Math.max(0, Math.min(85, config.dim)) / 100;
  if (dimAlpha > 0) {
    ctx.fillStyle = `rgba(0, 0, 0, ${dimAlpha.toFixed(4)})`;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.restore();
}

function drawVisualizer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  frequencyData: Uint8Array | null,
): void {
  const barCount = 48;
  const spanWidth = width * 0.66;
  const startX = (width - spanWidth) / 2;
  const step = spanWidth / barCount;
  const barWidth = Math.max(4, step * 0.54);
  const bottomY = height - Math.round(height * 0.032);
  const maxBarHeight = Math.round(Math.min(height * 0.12, 160));
  const minBarHeight = Math.max(4, Math.round(height * 0.004));

  ctx.save();

  const barGrad = ctx.createLinearGradient(startX, bottomY - maxBarHeight, startX + spanWidth, bottomY);
  barGrad.addColorStop(0, 'rgba(56, 189, 248, 0.62)');
  barGrad.addColorStop(0.5, 'rgba(129, 140, 248, 0.72)');
  barGrad.addColorStop(1, 'rgba(251, 191, 36, 0.62)');
  ctx.fillStyle = barGrad;

  const half = barCount / 2;
  const binCount = frequencyData ? Math.min(frequencyData.length, 64) : 0;

  for (let i = 0; i < barCount; i++) {
    // Mirror low-to-mid frequencies symmetrically from center outward for a balanced studio look
    const distFromCenter = Math.abs(i - (half - 0.5)) / half;
    let level = 0;

    if (frequencyData && binCount > 0) {
      const binIdx = Math.min(
        binCount - 1,
        Math.floor(Math.pow(distFromCenter, 1.25) * (binCount * 0.72)),
      );
      const raw = frequencyData[binIdx] / 255;
      // Shape response so bars look graceful and musical
      level = Math.pow(raw, 1.35) * (1 - distFromCenter * 0.22);
    }

    const h = Math.round(minBarHeight + level * (maxBarHeight - minBarHeight));
    const x = Math.round(startX + i * step + (step - barWidth) / 2);
    const y = bottomY - h;
    const w = Math.round(barWidth);

    ctx.globalAlpha = level > 0.01 ? 0.35 + level * 0.55 : 0.18;
    drawRoundedRectPath(ctx, x, y, w, h, w / 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawLyricBox(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  track: TrackKey,
  cue: SubtitleCue,
  currentTime: number,
  style: TrackStyle,
  normalizedPos: { x: number; y: number },
  interactive?: {
    hoveredTrack: TrackKey | null;
    draggingTrack: TrackKey | null;
  },
): BoxBounds | null {
  const fadeAlpha = getCueFadeOpacity(cue, currentTime, 0.15);
  if (fadeAlpha <= 0.001) return null;

  const isRTL = track === 'translation';
  const fontSpec = `${style.fontWeight} ${style.fontSize}px "${style.fontFamily}", ${
    isRTL ? '"Vazirmatn", Tahoma, sans-serif' : 'system-ui, sans-serif'
  }`;

  ctx.save();
  ctx.font = fontSpec;
  ctx.direction = isRTL ? 'rtl' : 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const horizontalMargin = 24;
  const maxBoxWidth = Math.max(200, width * 0.9);
  const maxTextWidth = Math.max(120, maxBoxWidth - style.paddingX * 2);

  const rawLines = wrapTextLines(ctx, cue.text, maxTextWidth, isRTL);
  const renderLines = isRTL ? rawLines.map((line) => enforcePersianRTL(line)) : rawLines;

  let widestLine = 0;
  for (const line of renderLines) {
    const metrics = ctx.measureText(line);
    if (metrics.width > widestLine) {
      widestLine = metrics.width;
    }
  }

  const lineHeight = style.fontSize * (isRTL ? 1.5 : 1.32);
  const textBlockHeight = renderLines.length * lineHeight;

  const boxWidth = Math.min(maxBoxWidth, Math.ceil(widestLine + style.paddingX * 2));
  const boxHeight = Math.ceil(textBlockHeight + style.paddingY * 2);

  // Convert normalized anchor to internal canvas pixels & softly clamp within viewport bounds
  const rawCenterX = normalizedPos.x * width;
  const rawCenterY = normalizedPos.y * height;

  const minCenterX = Math.min(width / 2, boxWidth / 2 + horizontalMargin);
  const maxCenterX = Math.max(width / 2, width - boxWidth / 2 - horizontalMargin);
  const minCenterY = Math.min(height / 2, boxHeight / 2 + horizontalMargin);
  const maxCenterY = Math.max(height / 2, height - boxHeight / 2 - horizontalMargin);

  const centerX = Math.max(minCenterX, Math.min(maxCenterX, rawCenterX));
  const centerY = Math.max(minCenterY, Math.min(maxCenterY, rawCenterY));

  const boxX = centerX - boxWidth / 2;
  const boxY = centerY - boxHeight / 2;

  ctx.globalAlpha = fadeAlpha;

  // Draw background box only when opacity > 0
  if (style.boxOpacity > 0) {
    const bgAlpha = Math.max(0, Math.min(100, style.boxOpacity)) / 100;
    drawRoundedRectPath(ctx, boxX, boxY, boxWidth, boxHeight, style.borderRadius);
    ctx.fillStyle = hexToRgba(style.boxColor, bgAlpha);
    ctx.fill();

    // Subtle hairline glass border for studio polish
    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.09 * bgAlpha).toFixed(4)})`;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Draw text lines
  ctx.font = fontSpec;
  ctx.direction = isRTL ? 'rtl' : 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const firstLineY = boxY + style.paddingY + lineHeight / 2;

  for (let i = 0; i < renderLines.length; i++) {
    const line = renderLines[i];
    const lineY = firstLineY + i * lineHeight;

    if (style.textShadow) {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.lineWidth = Math.max(2.5, style.fontSize * 0.075);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
      ctx.strokeText(line, centerX, lineY);
      ctx.restore();

      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = Math.max(8, style.fontSize * 0.24);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = Math.max(2, style.fontSize * 0.055);
    } else {
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
    }

    ctx.fillStyle = style.textColor;
    ctx.fillText(line, centerX, lineY);
  }

  ctx.restore();

  // Preview-only selection outline while hovering or dragging (never drawn during video export)
  if (interactive) {
    const isDragging = interactive.draggingTrack === track;
    const isHovered = interactive.hoveredTrack === track;

    if (isDragging || isHovered) {
      const accent = track === 'original' ? '#38bdf8' : '#fbbf24';
      const label = track === 'original' ? 'Original Lyrics' : 'Persian Translation';

      ctx.save();
      ctx.strokeStyle = accent;
      ctx.lineWidth = isDragging ? 3 : 2;
      ctx.setLineDash(isDragging ? [] : [10, 8]);
      drawRoundedRectPath(
        ctx,
        boxX - 6,
        boxY - 6,
        boxWidth + 12,
        boxHeight + 12,
        Math.max(8, style.borderRadius + 4),
      );
      ctx.stroke();
      ctx.setLineDash([]);

      // Small floating handle tag above the box
      ctx.font = '600 20px "Inter", system-ui, sans-serif';
      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const tagTextW = ctx.measureText(label).width;
      const tagW = tagTextW + 24;
      const tagH = 34;
      const tagX = Math.max(16, Math.min(width - tagW - 16, boxX));
      const tagY = boxY - tagH - 14 >= 16 ? boxY - tagH - 14 : boxY + boxHeight + 14;

      drawRoundedRectPath(ctx, tagX, tagY, tagW, tagH, 8);
      ctx.fillStyle = 'rgba(9, 9, 11, 0.9)';
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = accent;
      ctx.fillText(label, tagX + 12, tagY + tagH / 2 + 1);
      ctx.restore();
    }
  }

  return {
    track,
    x: boxX,
    y: boxY,
    width: boxWidth,
    height: boxHeight,
    centerX,
    centerY,
  };
}

function drawCenterSnapGuide(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const cx = Math.round(width / 2) + 0.5;
  ctx.save();

  // Subtle glow behind line
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(cx, 0);
  ctx.lineTo(cx, height);
  ctx.stroke();

  // Crisp dashed center guide
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2;
  ctx.setLineDash([14, 10]);
  ctx.beginPath();
  ctx.moveTo(cx, 0);
  ctx.lineTo(cx, height);
  ctx.stroke();
  ctx.setLineDash([]);

  // Center pill indicator at top
  const label = 'CENTER';
  ctx.font = '700 20px "Inter", system-ui, sans-serif';
  ctx.direction = 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const pillW = 114;
  const pillH = 36;
  const pillX = width / 2 - pillW / 2;
  const pillY = 24;

  drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, 999);
  ctx.fillStyle = 'rgba(14, 165, 233, 0.92)';
  ctx.fill();

  ctx.fillStyle = '#09090b';
  ctx.fillText(label, width / 2, pillY + pillH / 2 + 1);

  ctx.restore();
}

/**
 * Pure deterministic frame renderer shared by both live PreviewCanvas and synced VideoExporter.
 */
export function renderStudioFrame(params: RenderFrameParams): RenderFrameResult {
  const {
    ctx,
    width,
    height,
    currentTime,
    backgroundImage,
    backgroundVideo,
    backgroundConfig,
    originalCues,
    translationCues,
    originalStyle,
    translationStyle,
    positions,
    frequencyData,
    interactive,
  } = params;

  const scaleX = ctx.canvas.width / width;
  const scaleY = ctx.canvas.height / height;

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.scale(scaleX, scaleY);

  // 1. Background video or image (cover/contain + Ken Burns + blur + dim overlay)
  drawBackground(ctx, width, height, currentTime, backgroundImage, backgroundVideo, backgroundConfig);

  // 2. Optional subtle audio frequency bar visualizer
  if (backgroundConfig.showVisualizer) {
    drawVisualizer(ctx, width, height, frequencyData);
  }

  const bounds: Partial<Record<TrackKey, BoxBounds>> = {};

  // 3. Track 1: Original Lyrics (STRICT timestamp check — hidden completely during silent gaps)
  const activeOriginal = getActiveCue(originalCues, currentTime);
  if (activeOriginal) {
    const originalBounds = drawLyricBox(
      ctx,
      width,
      height,
      'original',
      activeOriginal,
      currentTime,
      originalStyle,
      positions.original,
      interactive,
    );
    if (originalBounds) {
      bounds.original = originalBounds;
    }
  }

  // 4. Track 2: Persian Translation (STRICT timestamp check + RTL enforced with \u200F)
  const activeTranslation = getActiveCue(translationCues, currentTime);
  if (activeTranslation) {
    const translationBounds = drawLyricBox(
      ctx,
      width,
      height,
      'translation',
      activeTranslation,
      currentTime,
      translationStyle,
      positions.translation,
      interactive,
    );
    if (translationBounds) {
      bounds.translation = translationBounds;
    }
  }

  // 5. Preview-only vertical center snap alignment guide
  if (interactive?.showCenterSnapGuide) {
    drawCenterSnapGuide(ctx, width, height);
  }

  ctx.restore();

  return { bounds };
}
