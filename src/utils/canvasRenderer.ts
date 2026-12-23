import type {
  BackgroundConfig,
  BoxBounds,
  SubtitleCue,
  TextDirection,
  TextOverlay,
  TrackPositions,
  TrackStyle,
} from '../types/studio';
import { getFontMeta, getSafeFontWeight } from '../types/studio';
import {
  enforcePersianRTL,
  getActiveCue,
  getCueFadeOpacity,
  resolveTextDirection,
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
  originalDirection?: TextDirection;
  translationDirection?: TextDirection;
  textOverlays?: TextOverlay[];
  positions: TrackPositions;
  frequencyData: Uint8Array | null;
  /** Preview-only interactive state (disabled during video export) */
  interactive?: {
    hoveredId: string | null;
    draggingId: string | null;
    showCenterSnapGuide: boolean;
  };
}

export interface RenderFrameResult {
  bounds: Record<string, BoxBounds>;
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

function applyCanvasLetterSpacing(ctx: CanvasRenderingContext2D, px: number): void {
  const spacedCtx = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if ('letterSpacing' in spacedCtx) {
    try {
      spacedCtx.letterSpacing = `${px}px`;
    } catch {
      // Older browsers ignore letterSpacing on canvas
    }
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
    const distFromCenter = Math.abs(i - (half - 0.5)) / half;
    let level = 0;

    if (frequencyData && binCount > 0) {
      const binIdx = Math.min(
        binCount - 1,
        Math.floor(Math.pow(distFromCenter, 1.25) * (binCount * 0.72)),
      );
      const raw = frequencyData[binIdx] / 255;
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

function drawStyledTextBox(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  params: {
    id: string;
    label: string;
    accentColor: string;
    text: string;
    alpha: number;
    isRTL: boolean;
    style: TrackStyle;
    normalizedPos: { x: number; y: number };
    interactive?: {
      hoveredId: string | null;
      draggingId: string | null;
    };
  },
): BoxBounds | null {
  const { id, label, accentColor, text, alpha, isRTL, style, normalizedPos, interactive } = params;
  const cleanText = text.trim();
  if (!cleanText || alpha <= 0.001) return null;

  const fontMeta = getFontMeta(style.fontFamily);
  const safeWeight = getSafeFontWeight(style.fontFamily, style.fontWeight);
  const italicPrefix = style.italic && fontMeta.supportsItalic ? 'italic ' : '';
  const fallbackStack = isRTL ? '"Vazirmatn", Tahoma, sans-serif' : '"Inter", system-ui, sans-serif';
  const fontSpec = `${italicPrefix}${safeWeight} ${style.fontSize}px "${style.fontFamily}", ${fallbackStack}`;

  // Never apply letter-spacing to connected Persian/Arabic script (would break ligatures!)
  const effectiveLetterSpacing = !isRTL && style.letterSpacing ? style.letterSpacing : 0;

  ctx.save();
  ctx.font = fontSpec;
  ctx.direction = isRTL ? 'rtl' : 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  applyCanvasLetterSpacing(ctx, effectiveLetterSpacing);

  const horizontalMargin = 24;
  const maxBoxWidth = Math.max(200, width * 0.9);
  const maxTextWidth = Math.max(120, maxBoxWidth - style.paddingX * 2);

  const rawLines = wrapTextLines(ctx, cleanText, maxTextWidth, isRTL);
  const renderLines = isRTL ? rawLines.map((line) => enforcePersianRTL(line)) : rawLines;

  let widestLine = 0;
  for (const line of renderLines) {
    const metrics = ctx.measureText(line);
    if (metrics.width > widestLine) {
      widestLine = metrics.width;
    }
  }

  const extraPadY = isRTL ? (fontMeta.extraVerticalPad ?? 0) * (style.fontSize / 48) : 0;
  const padY = style.paddingY + extraPadY;
  const baseLineMult = fontMeta.lineHeightMultiplier;
  const userLineScale = Math.max(0.8, Math.min(1.8, style.lineHeightScale ?? 1));
  const lineHeight = style.fontSize * baseLineMult * userLineScale;
  const textBlockHeight = renderLines.length * lineHeight;

  const boxWidth = Math.min(maxBoxWidth, Math.ceil(widestLine + style.paddingX * 2));
  const boxHeight = Math.ceil(textBlockHeight + padY * 2);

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

  ctx.globalAlpha = alpha;

  if (style.boxOpacity > 0) {
    const bgAlpha = Math.max(0, Math.min(100, style.boxOpacity)) / 100;
    drawRoundedRectPath(ctx, boxX, boxY, boxWidth, boxHeight, style.borderRadius);
    ctx.fillStyle = hexToRgba(style.boxColor, bgAlpha);
    ctx.fill();

    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.1 * bgAlpha).toFixed(4)})`;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  ctx.font = fontSpec;
  ctx.direction = isRTL ? 'rtl' : 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  applyCanvasLetterSpacing(ctx, effectiveLetterSpacing);

  const firstLineY = boxY + padY + lineHeight / 2;
  const glowAmount = Math.max(0, Math.min(100, style.textGlow ?? 0));

  for (let i = 0; i < renderLines.length; i++) {
    const line = renderLines[i];
    const lineY = firstLineY + i * lineHeight;

    // Optional soft colored neon/cinema glow pass behind text
    if (glowAmount > 0) {
      ctx.save();
      ctx.shadowColor = hexToRgba(style.textColor, 0.45 + glowAmount * 0.004);
      ctx.shadowBlur = Math.max(10, (style.fontSize * 0.55 * glowAmount) / 100);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
      ctx.fillStyle = style.textColor;
      ctx.fillText(line, centerX, lineY);
      ctx.restore();
    }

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

  if (interactive) {
    const isDragging = interactive.draggingId === id;
    const isHovered = interactive.hoveredId === id;

    if (isDragging || isHovered) {
      ctx.save();
      ctx.strokeStyle = accentColor;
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

      ctx.font = '600 20px "Vazirmatn", "Inter", system-ui, sans-serif';
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      const tagTextW = ctx.measureText(label).width;
      const tagW = tagTextW + 24;
      const tagH = 34;
      const tagX = Math.max(16, Math.min(width - tagW - 16, boxX + boxWidth - tagW));
      const tagY = boxY - tagH - 14 >= 16 ? boxY - tagH - 14 : boxY + boxHeight + 14;

      drawRoundedRectPath(ctx, tagX, tagY, tagW, tagH, 8);
      ctx.fillStyle = 'rgba(9, 9, 11, 0.92)';
      ctx.fill();
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = accentColor;
      ctx.fillText(label, tagX + tagW - 12, tagY + tagH / 2 + 1);
      ctx.restore();
    }
  }

  return {
    id,
    label,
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

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(cx, 0);
  ctx.lineTo(cx, height);
  ctx.stroke();

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2;
  ctx.setLineDash([14, 10]);
  ctx.beginPath();
  ctx.moveTo(cx, 0);
  ctx.lineTo(cx, height);
  ctx.stroke();
  ctx.setLineDash([]);

  const label = 'وسط تصویر';
  ctx.font = '700 20px "Vazirmatn", system-ui, sans-serif';
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const pillW = 132;
  const pillH = 38;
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
 * Pure deterministic frame renderer shared by live PreviewCanvas and synced VideoExporter.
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
    originalDirection = 'auto',
    translationDirection = 'auto',
    textOverlays = [],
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

  // 1. Background video or image
  drawBackground(ctx, width, height, currentTime, backgroundImage, backgroundVideo, backgroundConfig);

  // 2. Optional audio spectrum visualizer
  if (backgroundConfig.showVisualizer) {
    drawVisualizer(ctx, width, height, frequencyData);
  }

  const bounds: Record<string, BoxBounds> = {};

  // 3. Track 1: Original Lyrics
  const activeOriginal = getActiveCue(originalCues, currentTime);
  if (activeOriginal) {
    const origAlpha = getCueFadeOpacity(activeOriginal, currentTime, 0.15);
    const isOrigRTL = resolveTextDirection(activeOriginal.text, originalDirection, false);
    const b = drawStyledTextBox(ctx, width, height, {
      id: 'original',
      label: 'متن اصلی',
      accentColor: '#38bdf8',
      text: activeOriginal.text,
      alpha: origAlpha,
      isRTL: isOrigRTL,
      style: originalStyle,
      normalizedPos: positions.original,
      interactive,
    });
    if (b) bounds.original = b;
  }

  // 4. Track 2: Persian Translation / Subtitle
  const activeTranslation = getActiveCue(translationCues, currentTime);
  if (activeTranslation) {
    const transAlpha = getCueFadeOpacity(activeTranslation, currentTime, 0.15);
    const isTransRTL = resolveTextDirection(activeTranslation.text, translationDirection, true);
    const b = drawStyledTextBox(ctx, width, height, {
      id: 'translation',
      label: 'ترجمه / زیرنویس',
      accentColor: '#fbbf24',
      text: activeTranslation.text,
      alpha: transAlpha,
      isRTL: isTransRTL,
      style: translationStyle,
      normalizedPos: positions.translation,
      interactive,
    });
    if (b) bounds.translation = b;
  }

  // 5. Custom Text & Title Overlays
  for (let i = 0; i < textOverlays.length; i++) {
    const overlay = textOverlays[i];
    if (!overlay.visible || !overlay.text.trim()) continue;

    let alpha = 1;
    if (!overlay.alwaysVisible) {
      if (currentTime < overlay.startTime || currentTime > overlay.endTime) continue;
      alpha = getCueFadeOpacity(
        { startTime: overlay.startTime, endTime: overlay.endTime },
        currentTime,
        Math.max(0, overlay.fadeDuration),
      );
    }

    const isOverlayRTL = resolveTextDirection(overlay.text, overlay.direction, true);
    const shortText = overlay.text.trim().split('\n')[0].slice(0, 18);
    const b = drawStyledTextBox(ctx, width, height, {
      id: overlay.id,
      label: shortText || `متن ${i + 1}`,
      accentColor: '#c084fc',
      text: overlay.text,
      alpha,
      isRTL: isOverlayRTL,
      style: overlay.style,
      normalizedPos: overlay.position,
      interactive,
    });
    if (b) bounds[overlay.id] = b;
  }

  // 6. Preview-only center snap alignment guide
  if (interactive?.showCenterSnapGuide) {
    drawCenterSnapGuide(ctx, width, height);
  }

  ctx.restore();

  return { bounds };
}
