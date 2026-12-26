import type {
  BackgroundConfig,
  BoxBounds,
  LogoRegion,
  SubtitleCue,
  TextDirection,
  TextOverlay,
  TrackPositions,
  TrackStyle,
} from '../types/studio';
import { getFontMeta, getSafeFontWeight } from '../types/studio';
import {
  applyLogoRemovals,
  drawLogoRegionGuides,
  type LogoRegionBounds,
} from './logoRemover';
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
  logoRegions?: LogoRegion[];
  positions: TrackPositions;
  /** Preview-only interactive state (disabled during video export) */
  interactive?: {
    hoveredId: string | null;
    draggingId: string | null;
    showCenterSnapGuide: boolean;
    activeLogoId?: string | null;
  };
}

export interface RenderFrameResult {
  bounds: Record<string, BoxBounds>;
  logoBounds: Record<string, LogoRegionBounds>;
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

/**
 * Renders the exact full photo, video frame, or GIF frame with ZERO cropping and ZERO blurred sides.
 * Output dimensions automatically match the primary media's exact aspect ratio, so it fills the
 * frame edge-to-edge cleanly. If a secondary clip in a mixed-ratio timeline has a different aspect
 * ratio, it is shown 100% uncropped centered over solid black (no blur, no crop).
 */
export function drawMediaFullscreenNoCrop(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  width: number,
  height: number,
  blurPx = 0,
  alpha = 1,
): void {
  if (alpha <= 0.001 || srcWidth <= 0 || srcHeight <= 0 || width <= 0 || height <= 0) return;

  const srcAspect = srcWidth / srcHeight;
  const dstAspect = width / height;
  const aspectDiff = Math.abs(srcAspect / dstAspect - 1);

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (aspectDiff < 0.02) {
    // Exact native aspect match: fill edge-to-edge directly with zero crop and zero blur bars
    const blurMargin = blurPx > 0 ? blurPx * 3 : 0;
    const targetW = width + blurMargin * 2;
    const targetH = height + blurMargin * 2;
    const scale = Math.max(targetW / srcWidth, targetH / srcHeight);
    const dw = srcWidth * scale;
    const dh = srcHeight * scale;
    ctx.filter = blurPx > 0 ? `blur(${blurPx}px)` : 'none';
    ctx.drawImage(source, (width - dw) / 2, (height - dh) / 2, dw, dh);
    ctx.filter = 'none';
    ctx.restore();
    return;
  }

  // Secondary clip with a different ratio than clip #1: show 100% uncropped over clean black
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);

  const containScale = Math.min(width / srcWidth, height / srcHeight);
  const drawW = srcWidth * containScale;
  const drawH = srcHeight * containScale;
  const drawX = (width - drawW) / 2;
  const drawY = (height - drawH) / 2;

  if (blurPx > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(drawX, drawY, drawW, drawH);
    ctx.clip();
    const fgPad = blurPx * 2;
    const fgScale = Math.max((drawW + fgPad * 2) / srcWidth, (drawH + fgPad * 2) / srcHeight);
    const fw = srcWidth * fgScale;
    const fh = srcHeight * fgScale;
    ctx.filter = `blur(${blurPx}px)`;
    ctx.drawImage(source, (width - fw) / 2, (height - fh) / 2, fw, fh);
    ctx.filter = 'none';
    ctx.restore();
  } else {
    ctx.drawImage(source, drawX, drawY, drawW, drawH);
  }

  ctx.restore();
}

function drawFittedMedia(
  ctx: CanvasRenderingContext2D,
  media: ResolvedMediaSource,
  width: number,
  height: number,
  blurPx: number,
  alpha: number,
): void {
  drawMediaFullscreenNoCrop(ctx, media.source, media.width, media.height, width, height, blurPx, alpha);
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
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
    // Always fill full-screen edge-to-edge (no borders/letterbox bars)
    drawFittedMedia(ctx, primaryMedia, width, height, config.blur, 1);
    if (secondaryVideo && blendAlpha > 0.001) {
      drawFittedMedia(ctx, secondaryVideo, width, height, config.blur, blendAlpha);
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

    ctx.save();
    const refScale = Math.min(width, height) / 1080;
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(244, 244, 245, 0.8)';
    ctx.font = `700 ${Math.max(20, Math.round(36 * refScale))}px "Vazirmatn", system-ui, sans-serif`;
    ctx.fillText('عکس یا ویدیو را انتخاب کنید', width / 2, height / 2 - 20 * refScale);
    ctx.fillStyle = 'rgba(161, 161, 170, 0.72)';
    ctx.font = `400 ${Math.max(14, Math.round(22 * refScale))}px "Vazirmatn", system-ui, sans-serif`;
    ctx.fillText('خروجی دقیقاً هم‌اندازه فایل شما و بدون برش', width / 2, height / 2 + 28 * refScale);
    ctx.restore();
  }

  const dimAlpha = Math.max(0, Math.min(85, config.dim)) / 100;
  if (dimAlpha > 0) {
    ctx.fillStyle = `rgba(0, 0, 0, ${dimAlpha.toFixed(4)})`;
    ctx.fillRect(0, 0, width, height);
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

  // Scale text proportionally so subtitles look equally balanced on portrait, square & landscape frames
  const textScale = Math.max(0.75, Math.min(1.4, Math.min(width, height) / 1080));
  const scaledFontSize = style.fontSize * textScale;
  const scaledPadX = style.paddingX * textScale;
  const scaledPadYBase = style.paddingY * textScale;
  const scaledRadius = style.borderRadius * textScale;

  const fontMeta = getFontMeta(style.fontFamily);
  const safeWeight = getSafeFontWeight(style.fontFamily, style.fontWeight);
  const italicPrefix = style.italic && fontMeta.supportsItalic ? 'italic ' : '';
  const fallbackStack = isRTL ? '"Vazirmatn", Tahoma, sans-serif' : '"Inter", system-ui, sans-serif';
  const fontSpec = `${italicPrefix}${safeWeight} ${scaledFontSize.toFixed(1)}px "${style.fontFamily}", ${fallbackStack}`;

  // Never apply letter-spacing to connected Persian/Arabic script (would break ligatures!)
  const effectiveLetterSpacing = !isRTL && style.letterSpacing ? style.letterSpacing * textScale : 0;

  ctx.save();
  ctx.font = fontSpec;
  ctx.direction = isRTL ? 'rtl' : 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  applyCanvasLetterSpacing(ctx, effectiveLetterSpacing);

  const horizontalMargin = 24 * textScale;
  const maxBoxWidth = Math.max(200, width * 0.9);
  const maxTextWidth = Math.max(120, maxBoxWidth - scaledPadX * 2);

  const rawLines = wrapTextLines(ctx, cleanText, maxTextWidth, isRTL);
  const renderLines = isRTL ? rawLines.map((line) => enforcePersianRTL(line)) : rawLines;

  let widestLine = 0;
  for (const line of renderLines) {
    const metrics = ctx.measureText(line);
    if (metrics.width > widestLine) {
      widestLine = metrics.width;
    }
  }

  const extraPadY = isRTL ? (fontMeta.extraVerticalPad ?? 0) * (scaledFontSize / 48) : 0;
  const padY = scaledPadYBase + extraPadY;
  const baseLineMult = fontMeta.lineHeightMultiplier;
  const userLineScale = Math.max(0.8, Math.min(1.8, style.lineHeightScale ?? 1));
  const lineHeight = scaledFontSize * baseLineMult * userLineScale;
  const textBlockHeight = renderLines.length * lineHeight;

  const boxWidth = Math.min(maxBoxWidth, Math.ceil(widestLine + scaledPadX * 2));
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
    drawRoundedRectPath(ctx, boxX, boxY, boxWidth, boxHeight, scaledRadius);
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
      ctx.shadowBlur = Math.max(10, (scaledFontSize * 0.55 * glowAmount) / 100);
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
      ctx.lineWidth = Math.max(2.5, scaledFontSize * 0.075);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
      ctx.strokeText(line, centerX, lineY);
      ctx.restore();

      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = Math.max(8, scaledFontSize * 0.24);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = Math.max(2, scaledFontSize * 0.055);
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
        Math.max(8, scaledRadius + 4),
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
    logoRegions = [],
    positions,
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

  // 1. Background video or image (full-screen cover)
  drawBackground(ctx, width, height, backgroundImage, backgroundVideo, backgroundConfig);

  // 1.5. Logo / watermark removal applied directly on background pixels BEFORE user text
  if (logoRegions.length > 0) {
    applyLogoRemovals(ctx, ctx.canvas.width, ctx.canvas.height, logoRegions);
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

  // 6. Preview-only center snap alignment guide & logo removal handles
  let logoBounds: Record<string, LogoRegionBounds> = {};
  if (interactive) {
    if (logoRegions.length > 0) {
      logoBounds = drawLogoRegionGuides(
        ctx,
        width,
        height,
        logoRegions,
        interactive.activeLogoId ?? null,
      );
    }
    if (interactive.showCenterSnapGuide) {
      drawCenterSnapGuide(ctx, width, height);
    }
  }

  ctx.restore();

  return { bounds, logoBounds };
}
