import type { LogoRegion } from '../types/studio';

export interface LogoRegionBounds {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  handleX: number;
  handleY: number;
  handleRadius: number;
}

// Reusable scratch canvases for zero-GC-churn fast cross-browser blur (works even on iOS Safari where ctx.filter is ignored).
let scratchFull: HTMLCanvasElement | null = null;
let scratchSmall: HTMLCanvasElement | null = null;

function ensureScratch(
  existing: HTMLCanvasElement | null,
  w: number,
  h: number,
): HTMLCanvasElement {
  const c = existing ?? document.createElement('canvas');
  if (c.width !== w) c.width = w;
  if (c.height !== h) c.height = h;
  return c;
}

function clampInt(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function drawRoundedPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/**
 * Edge-interpolated inpainting ("delogo"): samples the 2px outer border around the box
 * (skipping out-of-bounds edges when a logo hugs the screen edge) and smoothly interpolates
 * across the interior using 4-edge harmonic distance weights + subtle feathering.
 */
function applyDelogoRegion(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  region: LogoRegion,
): void {
  const rx = clampInt(Math.round(region.x * canvasW), 0, Math.max(0, canvasW - 2));
  const ry = clampInt(Math.round(region.y * canvasH), 0, Math.max(0, canvasH - 2));
  const rw = clampInt(Math.round(region.width * canvasW), 2, canvasW - rx);
  const rh = clampInt(Math.round(region.height * canvasH), 2, canvasH - ry);
  if (rw < 2 || rh < 2) return;

  const pad = 2;
  const sx = Math.max(0, rx - pad);
  const sy = Math.max(0, ry - pad);
  const ex = Math.min(canvasW, rx + rw + pad);
  const ey = Math.min(canvasH, ry + rh + pad);
  const sw = ex - sx;
  const sh = ey - sy;

  let imgData: ImageData;
  try {
    imgData = ctx.getImageData(sx, sy, sw, sh);
  } catch {
    return;
  }

  const data = imgData.data;
  const ox = rx - sx; // interior start inside imgData
  const oy = ry - sy;

  const hasLeft = ox >= 1;
  const hasRight = ox + rw < sw;
  const hasTop = oy >= 1;
  const hasBottom = oy + rh < sh;

  if (!hasLeft && !hasRight && !hasTop && !hasBottom) return;

  const readAvg = (x: number, y: number, dx: number, dy: number): [number, number, number] => {
    let r = 0;
    let g = 0;
    let b = 0;
    let count = 0;
    for (let k = -1; k <= 1; k++) {
      const px = clampInt(x + dx * k, 0, sw - 1);
      const py = clampInt(y + dy * k, 0, sh - 1);
      const idx = (py * sw + px) * 4;
      r += data[idx];
      g += data[idx + 1];
      b += data[idx + 2];
      count++;
    }
    return [r / count, g / count, b / count];
  };

  // Pre-sample the 4 border strips once for speed
  const topStrip = new Float32Array(rw * 3);
  const bottomStrip = new Float32Array(rw * 3);
  const leftStrip = new Float32Array(rh * 3);
  const rightStrip = new Float32Array(rh * 3);

  if (hasTop) {
    const ty = Math.max(0, oy - 1);
    for (let ix = 0; ix < rw; ix++) {
      const [r, g, b] = readAvg(ox + ix, ty, 1, 0);
      topStrip[ix * 3] = r;
      topStrip[ix * 3 + 1] = g;
      topStrip[ix * 3 + 2] = b;
    }
  }
  if (hasBottom) {
    const by = Math.min(sh - 1, oy + rh);
    for (let ix = 0; ix < rw; ix++) {
      const [r, g, b] = readAvg(ox + ix, by, 1, 0);
      bottomStrip[ix * 3] = r;
      bottomStrip[ix * 3 + 1] = g;
      bottomStrip[ix * 3 + 2] = b;
    }
  }
  if (hasLeft) {
    const lx = Math.max(0, ox - 1);
    for (let iy = 0; iy < rh; iy++) {
      const [r, g, b] = readAvg(lx, oy + iy, 0, 1);
      leftStrip[iy * 3] = r;
      leftStrip[iy * 3 + 1] = g;
      leftStrip[iy * 3 + 2] = b;
    }
  }
  if (hasRight) {
    const rxc = Math.min(sw - 1, ox + rw);
    for (let iy = 0; iy < rh; iy++) {
      const [r, g, b] = readAvg(rxc, oy + iy, 0, 1);
      rightStrip[iy * 3] = r;
      rightStrip[iy * 3 + 1] = g;
      rightStrip[iy * 3 + 2] = b;
    }
  }

  const strength01 = Math.max(0.2, Math.min(1, region.strength / 100));
  const feather = Math.max(2, Math.min(Math.min(rw, rh) * 0.22, (1 - strength01 * 0.55) * 18 + 3));

  for (let iy = 0; iy < rh; iy++) {
    const dT = iy + 1;
    const dB = rh - iy;
    const lIdx = iy * 3;
    const lr = leftStrip[lIdx];
    const lg = leftStrip[lIdx + 1];
    const lb = leftStrip[lIdx + 2];
    const rr = rightStrip[lIdx];
    const rg = rightStrip[lIdx + 1];
    const rb = rightStrip[lIdx + 2];

    for (let ix = 0; ix < rw; ix++) {
      const dL = ix + 1;
      const dR = rw - ix;
      const tIdx = ix * 3;

      const wL = hasLeft ? dR * dT * dB : 0;
      const wR = hasRight ? dL * dT * dB : 0;
      const wT = hasTop ? dB * dL * dR : 0;
      const wB = hasBottom ? dT * dL * dR : 0;
      const sum = wL + wR + wT + wB;
      if (sum <= 0) continue;

      const estR =
        (lr * wL + rr * wR + topStrip[tIdx] * wT + bottomStrip[tIdx] * wB) / sum;
      const estG =
        (lg * wL + rg * wR + topStrip[tIdx + 1] * wT + bottomStrip[tIdx + 1] * wB) / sum;
      const estB =
        (lb * wL + rb * wR + topStrip[tIdx + 2] * wT + bottomStrip[tIdx + 2] * wB) / sum;

      // Soft outer edge feathering blends the cleaned patch seamlessly into compressed video grain
      const minEdge = Math.min(
        hasLeft ? dL : rw,
        hasRight ? dR : rw,
        hasTop ? dT : rh,
        hasBottom ? dB : rh,
      );
      const edgeFade = Math.min(1, minEdge / feather);
      const blend = edgeFade * edgeFade * (3 - 2 * edgeFade);

      const pIdx = ((oy + iy) * sw + (ox + ix)) * 4;
      data[pIdx] = Math.round(data[pIdx] * (1 - blend) + estR * blend);
      data[pIdx + 1] = Math.round(data[pIdx + 1] * (1 - blend) + estG * blend);
      data[pIdx + 2] = Math.round(data[pIdx + 2] * (1 - blend) + estB * blend);
    }
  }

  ctx.putImageData(imgData, sx, sy);
}

/**
 * Cross-browser smooth blur inside a rounded rectangle using multi-stage bilinear downscale/upscale
 * (guarantees identical crisp output on Chrome, Firefox, Android WebView, and iOS Safari).
 */
function applyBlurRegion(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  region: LogoRegion,
): void {
  const rx = clampInt(Math.round(region.x * canvasW), 0, Math.max(0, canvasW - 2));
  const ry = clampInt(Math.round(region.y * canvasH), 0, Math.max(0, canvasH - 2));
  const rw = clampInt(Math.round(region.width * canvasW), 2, canvasW - rx);
  const rh = clampInt(Math.round(region.height * canvasH), 2, canvasH - ry);
  if (rw < 2 || rh < 2) return;

  const strength01 = Math.max(0.1, Math.min(1, region.strength / 100));
  const divisor = 3 + strength01 * 14; // 4.4..17x downscale produces velvety smooth blur
  const smallW = Math.max(2, Math.round(rw / divisor));
  const smallH = Math.max(2, Math.round(rh / divisor));

  scratchFull = ensureScratch(scratchFull, rw, rh);
  scratchSmall = ensureScratch(scratchSmall, smallW, smallH);

  const fCtx = scratchFull.getContext('2d');
  const sCtx = scratchSmall.getContext('2d');
  if (!fCtx || !sCtx) return;

  fCtx.imageSmoothingEnabled = true;
  fCtx.imageSmoothingQuality = 'high';
  fCtx.clearRect(0, 0, rw, rh);
  fCtx.drawImage(ctx.canvas, rx, ry, rw, rh, 0, 0, rw, rh);

  // Two-step smooth downscale prevents aliasing artifacts at high strength
  sCtx.imageSmoothingEnabled = true;
  sCtx.imageSmoothingQuality = 'high';
  sCtx.clearRect(0, 0, smallW, smallH);
  sCtx.drawImage(scratchFull, 0, 0, rw, rh, 0, 0, smallW, smallH);

  fCtx.clearRect(0, 0, rw, rh);
  fCtx.drawImage(scratchSmall, 0, 0, smallW, smallH, 0, 0, rw, rh);

  ctx.save();
  drawRoundedPath(ctx, rx, ry, rw, rh, Math.min(rw, rh) * 0.16);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(scratchFull, 0, 0, rw, rh, rx, ry, rw, rh);
  ctx.restore();
}

/**
 * Applies all user-defined logo removal regions directly to the rendered background frame
 * BEFORE user subtitles/text overlays are drawn.
 */
export function applyLogoRemovals(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  regions: LogoRegion[],
): void {
  if (!regions.length) return;
  for (let i = 0; i < regions.length; i++) {
    const r = regions[i];
    if (r.width <= 0.01 || r.height <= 0.01) continue;
    if (r.mode === 'blur') {
      applyBlurRegion(ctx, width, height, r);
    } else {
      applyDelogoRegion(ctx, width, height, r);
    }
  }
}

/**
 * Draws preview-only interactive guides & corner resize handles for logo removal boxes.
 * Never called during video export.
 */
export function drawLogoRegionGuides(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  regions: LogoRegion[],
  activeId: string | null,
): Record<string, LogoRegionBounds> {
  const result: Record<string, LogoRegionBounds> = {};
  if (!regions.length) return result;

  const refScale = Math.min(width, height) / 1080;
  const handleRadius = Math.max(10, Math.round(18 * refScale));

  ctx.save();
  for (let i = 0; i < regions.length; i++) {
    const r = regions[i];
    const x = r.x * width;
    const y = r.y * height;
    const w = r.width * width;
    const h = r.height * height;
    const isActive = r.id === activeId;
    const strokeColor = r.mode === 'blur' ? '#fbbf24' : '#38bdf8';

    drawRoundedPath(ctx, x, y, w, h, Math.min(w, h) * 0.1);
    ctx.strokeStyle = isActive ? strokeColor : 'rgba(255,255,255,0.65)';
    ctx.lineWidth = isActive ? Math.max(2.5, 4 * refScale) : Math.max(1.5, 2.5 * refScale);
    ctx.setLineDash([Math.max(6, 10 * refScale), Math.max(4, 7 * refScale)]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Compact tag badge at top-right of region
    const badgeLabel = r.mode === 'blur' ? 'تار' : 'حذف لوگو';
    const fontSize = Math.max(11, Math.round(20 * refScale));
    ctx.font = `700 ${fontSize}px "Vazirmatn", system-ui, sans-serif`;
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const padX = Math.max(8, 12 * refScale);
    const badgeW = ctx.measureText(badgeLabel).width + padX * 2;
    const badgeH = fontSize + Math.max(8, 10 * refScale);
    const badgeX = Math.max(4, Math.min(width - badgeW - 4, x + w - badgeW));
    const badgeY = y > badgeH + 6 ? y - badgeH - 4 : y + 4;

    drawRoundedPath(ctx, badgeX, badgeY, badgeW, badgeH, 999);
    ctx.fillStyle = isActive ? strokeColor : 'rgba(9,10,14,0.82)';
    ctx.fill();
    ctx.fillStyle = isActive ? '#090a0e' : '#f4f4f5';
    ctx.fillText(badgeLabel, badgeX + badgeW / 2, badgeY + badgeH / 2 + 1);

    // Corner resize handle (bottom-right)
    const handleX = x + w;
    const handleY = y + h;
    ctx.beginPath();
    ctx.arc(handleX, handleY, handleRadius, 0, Math.PI * 2);
    ctx.fillStyle = isActive ? strokeColor : '#f8fafc';
    ctx.fill();
    ctx.lineWidth = Math.max(2, 3 * refScale);
    ctx.strokeStyle = '#090a0e';
    ctx.stroke();

    result[r.id] = { id: r.id, x, y, width: w, height: h, handleX, handleY, handleRadius };
  }
  ctx.restore();

  return result;
}
