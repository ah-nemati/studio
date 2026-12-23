import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { getAnimatedMimeType, isGifFile } from './mediaFormats';

export interface AnimatedFrameTrack {
  width: number;
  height: number;
  totalDuration: number;
  frameCount: number;
  /** Cumulative start timestamp (seconds) for each decoded frame */
  startTimes: number[];
  /** Full composited frames ready for instant Canvas drawing */
  bitmaps: ImageBitmap[];
  /** Filmstrip thumbnail data URLs for the Video Timeline */
  thumbnails: string[];
}

const MAX_ANIMATED_FRAMES = 240;
const MAX_BITMAP_MEMORY_BYTES = 96 * 1024 * 1024;
const DEFAULT_FRAME_DURATION_SEC = 0.1;

function computeSafeDimensions(
  srcW: number,
  srcH: number,
  frameCount: number,
): { width: number; height: number } {
  const safeCount = Math.max(1, frameCount);
  const rawBytes = srcW * srcH * 4 * safeCount;
  let scale = 1;
  if (rawBytes > MAX_BITMAP_MEMORY_BYTES) {
    scale = Math.sqrt(MAX_BITMAP_MEMORY_BYTES / rawBytes);
  }
  const longest = Math.max(srcW, srcH) * scale;
  if (longest > 1920) {
    scale *= 1920 / longest;
  }
  return {
    width: Math.max(2, Math.round((srcW * scale) / 2) * 2),
    height: Math.max(2, Math.round((srcH * scale) / 2) * 2),
  };
}

function buildThumbnailStrip(bitmaps: ImageBitmap[], count = 6): string[] {
  if (bitmaps.length === 0) return [];
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 54;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return [];

  const thumbs: string[] = [];
  const num = Math.min(count, Math.max(1, bitmaps.length));
  for (let i = 0; i < num; i++) {
    const idx = num > 1 ? Math.round((i / (num - 1)) * (bitmaps.length - 1)) : 0;
    const bmp = bitmaps[idx];
    const vw = bmp.width || 16;
    const vh = bmp.height || 9;
    const scale = Math.max(canvas.width / vw, canvas.height / vh);
    const dw = vw * scale;
    const dh = vh * scale;
    ctx.fillStyle = '#090a0e';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
    thumbs.push(canvas.toDataURL('image/jpeg', 0.62));
  }
  canvas.width = 0;
  canvas.height = 0;
  return thumbs;
}

/**
 * Decodes an animated GIF/WebP/APNG using the native browser ImageDecoder API
 * (supported in Chrome 94+, Edge 94+, Firefox 133+).
 */
async function decodeViaImageDecoder(file: File): Promise<AnimatedFrameTrack | null> {
  type ImageDecoderCtor = new (init: {
    data: ArrayBuffer | ReadableStream<Uint8Array>;
    type: string;
    preferAnimation?: boolean;
  }) => {
    completed: Promise<void>;
    tracks: {
      selectedTrack: {
        frameCount: number;
        animated: boolean;
      } | null;
    };
    decode: (opts: { frameIndex: number }) => Promise<{
      image: VideoFrame;
    }>;
    close: () => void;
  };

  const ctor = (
    window as unknown as {
      ImageDecoder?: ImageDecoderCtor & {
        isTypeSupported: (type: string) => Promise<boolean>;
      };
    }
  ).ImageDecoder;
  if (!ctor) return null;

  const mime = getAnimatedMimeType(file);
  const supported = await ctor.isTypeSupported(mime).catch(() => false);
  if (!supported) return null;

  const buffer = await file.arrayBuffer();
  const decoder = new ctor({
    data: buffer,
    type: mime,
    preferAnimation: true,
  });

  try {
    await Promise.race([
      decoder.completed,
      new Promise<void>((_, reject) =>
        window.setTimeout(() => reject(new Error('ImageDecoder timeout')), 8000),
      ),
    ]);

    const track = decoder.tracks.selectedTrack;
    if (!track || track.frameCount <= 0) return null;
    if (!track.animated && track.frameCount === 1) return null;

    const rawCount = track.frameCount;
    const step = rawCount > MAX_ANIMATED_FRAMES ? rawCount / MAX_ANIMATED_FRAMES : 1;
    const sampleCount = Math.min(rawCount, MAX_ANIMATED_FRAMES);

    const firstDecoded = await decoder.decode({ frameIndex: 0 });
    const srcW = firstDecoded.image.displayWidth || firstDecoded.image.codedWidth;
    const srcH = firstDecoded.image.displayHeight || firstDecoded.image.codedHeight;
    const target = computeSafeDimensions(srcW, srcH, sampleCount);

    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      firstDecoded.image.close();
      return null;
    }

    const bitmaps: ImageBitmap[] = [];
    const startTimes: number[] = [];
    let cursor = 0;

    // Paint frame 0
    ctx.fillStyle = '#090a0e';
    ctx.fillRect(0, 0, target.width, target.height);
    ctx.drawImage(firstDecoded.image, 0, 0, target.width, target.height);
    const firstDurRaw = (firstDecoded.image.duration ?? 0) / 1_000_000;
    const firstDur = firstDurRaw >= 0.02 ? firstDurRaw : DEFAULT_FRAME_DURATION_SEC;
    firstDecoded.image.close();
    bitmaps.push(await createImageBitmap(canvas));
    startTimes.push(cursor);
    cursor += firstDur * step;

    for (let i = 1; i < sampleCount; i++) {
      const frameIndex = Math.min(rawCount - 1, Math.floor(i * step));
      const { image } = await decoder.decode({ frameIndex });
      ctx.fillStyle = '#090a0e';
      ctx.fillRect(0, 0, target.width, target.height);
      ctx.drawImage(image, 0, 0, target.width, target.height);
      const rawDur = (image.duration ?? 0) / 1_000_000;
      const dur = rawDur >= 0.02 ? rawDur : DEFAULT_FRAME_DURATION_SEC;
      image.close();
      bitmaps.push(await createImageBitmap(canvas));
      startTimes.push(cursor);
      cursor += dur * step;
    }

    canvas.width = 0;
    canvas.height = 0;

    return {
      width: target.width,
      height: target.height,
      totalDuration: Math.max(0.2, cursor),
      frameCount: bitmaps.length,
      startTimes,
      bitmaps,
      thumbnails: buildThumbnailStrip(bitmaps, 6),
    };
  } finally {
    try {
      decoder.close();
    } catch {
      // Ignore
    }
  }
}

export interface DecodedRawGifFrame {
  rgba: Uint8ClampedArray;
  delaySec: number;
  width: number;
  height: number;
}

/**
 * Pure zero-dependency GIF87a/89a LZW + disposal-compositor decoder
 * used as a universal fallback on browsers without ImageDecoder (e.g. older Safari).
 */
export function parseRawGifFrames(bytes: Uint8Array): {
  width: number;
  height: number;
  frames: DecodedRawGifFrame[];
} | null {
  if (bytes.length < 14) return null;
  const sig = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5]);
  if (sig !== 'GIF87a' && sig !== 'GIF89a') return null;

  const readU16 = (pos: number) => bytes[pos] | (bytes[pos + 1] << 8);
  const width = readU16(6);
  const height = readU16(8);
  if (width <= 0 || height <= 0) return null;

  const lsdPacked = bytes[10];
  const hasGCT = (lsdPacked & 0x80) !== 0;
  const gctSize = 1 << ((lsdPacked & 0x07) + 1);
  let p = 13;

  let gct: Uint8Array | null = null;
  if (hasGCT) {
    gct = bytes.subarray(p, p + gctSize * 3);
    p += gctSize * 3;
  }

  const readSubBlocks = (): Uint8Array => {
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (p < bytes.length) {
      const len = bytes[p++];
      if (len === 0) break;
      chunks.push(bytes.subarray(p, p + len));
      total += len;
      p += len;
    }
    const merged = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) {
      merged.set(c, off);
      off += c.length;
    }
    return merged;
  };

  const decodeLzw = (minCodeSize: number, data: Uint8Array, expectedPixels: number): Uint8Array => {
    const clearCode = 1 << minCodeSize;
    const endCode = clearCode + 1;
    let codeSize = minCodeSize + 1;
    let codeMask = (1 << codeSize) - 1;
    let nextCode = clearCode + 2;

    const maxTable = 4096;
    const prefix = new Int32Array(maxTable);
    const suffix = new Uint8Array(maxTable);
    const lengths = new Uint16Array(maxTable);
    for (let i = 0; i < clearCode; i++) {
      prefix[i] = -1;
      suffix[i] = i;
      lengths[i] = 1;
    }

    const out = new Uint8Array(expectedPixels);
    const stack = new Uint8Array(maxTable);
    let outPos = 0;
    let bitPos = 0;
    const totalBits = data.length * 8;

    const readCode = (): number => {
      if (bitPos >= totalBits) return endCode;
      let val = 0;
      let bitsRead = 0;
      while (bitsRead < codeSize && bitPos < totalBits) {
        const byteIdx = bitPos >> 3;
        const bitOffset = bitPos & 7;
        const avail = 8 - bitOffset;
        const take = Math.min(avail, codeSize - bitsRead);
        val |= ((data[byteIdx] >> bitOffset) & ((1 << take) - 1)) << bitsRead;
        bitPos += take;
        bitsRead += take;
      }
      return val & codeMask;
    };

    let prevCode = -1;
    let firstChar = 0;

    while (outPos < expectedPixels) {
      const code = readCode();
      if (code === endCode) break;

      if (code === clearCode) {
        codeSize = minCodeSize + 1;
        codeMask = (1 << codeSize) - 1;
        nextCode = clearCode + 2;
        prevCode = -1;
        continue;
      }

      if (prevCode === -1) {
        if (code < clearCode) {
          out[outPos++] = code;
          firstChar = code;
          prevCode = code;
        }
        continue;
      }

      let cur = code;
      let sp = 0;
      if (code === nextCode) {
        stack[sp++] = firstChar;
        cur = prevCode;
      } else if (code > nextCode) {
        break;
      }

      while (cur >= clearCode) {
        stack[sp++] = suffix[cur];
        cur = prefix[cur];
        if (sp >= maxTable - 1) break;
      }
      firstChar = cur & 0xff;
      stack[sp++] = firstChar;

      for (let i = sp - 1; i >= 0 && outPos < expectedPixels; i--) {
        out[outPos++] = stack[i];
      }

      if (nextCode < maxTable) {
        prefix[nextCode] = prevCode;
        suffix[nextCode] = firstChar;
        lengths[nextCode] = lengths[prevCode] + 1;
        nextCode += 1;
        if (nextCode === 1 << codeSize && codeSize < 12) {
          codeSize += 1;
          codeMask = (1 << codeSize) - 1;
        }
      }

      prevCode = code;
    }

    return out;
  };

  // Composite accumulator (opaque dark studio background)
  const accum = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    accum[i * 4] = 9;
    accum[i * 4 + 1] = 10;
    accum[i * 4 + 2] = 14;
    accum[i * 4 + 3] = 255;
  }

  let delaySec = DEFAULT_FRAME_DURATION_SEC;
  let disposalType = 0;
  let transparentIndex = -1;
  let prevAccumBackup: Uint8ClampedArray | null = null;
  let prevRect: { left: number; top: number; imgW: number; imgH: number } | null = null;
  let prevDisposal = 0;

  const frames: DecodedRawGifFrame[] = [];

  while (p < bytes.length) {
    const block = bytes[p++];
    if (block === 0x3b) break; // Trailer

    if (block === 0x21) {
      const label = bytes[p++];
      if (label === 0xf9) {
        const len = bytes[p++];
        if (len >= 4) {
          const gcePacked = bytes[p];
          disposalType = (gcePacked >> 2) & 0x07;
          const hasTrans = (gcePacked & 0x01) !== 0;
          const delayCs = readU16(p + 1);
          delaySec = delayCs < 2 ? DEFAULT_FRAME_DURATION_SEC : delayCs / 100;
          transparentIndex = hasTrans ? bytes[p + 3] : -1;
        }
        p += len;
        if (p < bytes.length && bytes[p] === 0) p += 1;
      } else {
        readSubBlocks();
      }
      continue;
    }

    if (block === 0x2c) {
      const left = readU16(p);
      const top = readU16(p + 2);
      const imgW = readU16(p + 4);
      const imgH = readU16(p + 6);
      const descPacked = bytes[p + 8];
      p += 9;

      const hasLCT = (descPacked & 0x80) !== 0;
      const interlaced = (descPacked & 0x40) !== 0;
      const lctSize = 1 << ((descPacked & 0x07) + 1);
      let palette = gct;
      if (hasLCT) {
        palette = bytes.subarray(p, p + lctSize * 3);
        p += lctSize * 3;
      }

      const minCodeSize = bytes[p++];
      const lzwData = readSubBlocks();
      if (!palette || imgW <= 0 || imgH <= 0) continue;

      // Apply previous frame's disposal before drawing current frame
      if (prevRect) {
        if (prevDisposal === 2) {
          for (let row = 0; row < prevRect.imgH; row++) {
            const gy = prevRect.top + row;
            if (gy < 0 || gy >= height) continue;
            for (let col = 0; col < prevRect.imgW; col++) {
              const gx = prevRect.left + col;
              if (gx < 0 || gx >= width) continue;
              const o = (gy * width + gx) * 4;
              accum[o] = 9;
              accum[o + 1] = 10;
              accum[o + 2] = 14;
              accum[o + 3] = 255;
            }
          }
        } else if (prevDisposal === 3 && prevAccumBackup) {
          accum.set(prevAccumBackup);
        }
      }

      if (disposalType === 3) {
        prevAccumBackup = new Uint8ClampedArray(accum);
      } else {
        prevAccumBackup = null;
      }

      const indices = decodeLzw(minCodeSize, lzwData, imgW * imgH);
      const passStarts = [0, 4, 2, 1];
      const passSteps = [8, 8, 4, 2];

      let srcRow = 0;
      const drawRow = (localRow: number) => {
        const gy = top + localRow;
        if (gy < 0 || gy >= height) return;
        for (let col = 0; col < imgW; col++) {
          const gx = left + col;
          if (gx < 0 || gx >= width) continue;
          const colorIdx = indices[srcRow * imgW + col];
          if (colorIdx === transparentIndex) continue;
          const cOff = colorIdx * 3;
          if (cOff + 2 >= palette!.length) continue;
          const o = (gy * width + gx) * 4;
          accum[o] = palette![cOff];
          accum[o + 1] = palette![cOff + 1];
          accum[o + 2] = palette![cOff + 2];
          accum[o + 3] = 255;
        }
      };

      if (interlaced) {
        for (let pass = 0; pass < 4; pass++) {
          for (let ly = passStarts[pass]; ly < imgH; ly += passSteps[pass]) {
            drawRow(ly);
            srcRow += 1;
          }
        }
      } else {
        for (let ly = 0; ly < imgH; ly++) {
          drawRow(ly);
          srcRow += 1;
        }
      }

      frames.push({
        rgba: new Uint8ClampedArray(accum),
        delaySec,
        width,
        height,
      });

      prevRect = { left, top, imgW, imgH };
      prevDisposal = disposalType;
      delaySec = DEFAULT_FRAME_DURATION_SEC;
      disposalType = 0;
      transparentIndex = -1;

      if (frames.length >= MAX_ANIMATED_FRAMES) break;
      continue;
    }

    // Unknown block — bail safely
    break;
  }

  return frames.length > 0 ? { width, height, frames } : null;
}

async function decodeGifFallback(file: File): Promise<AnimatedFrameTrack | null> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const parsed = parseRawGifFrames(bytes);
  if (!parsed || parsed.frames.length === 0) return null;

  const target = computeSafeDimensions(parsed.width, parsed.height, parsed.frames.length);
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = parsed.width;
  srcCanvas.height = parsed.height;
  const srcCtx = srcCanvas.getContext('2d');
  if (!srcCtx) return null;

  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = target.width;
  dstCanvas.height = target.height;
  const dstCtx = dstCanvas.getContext('2d', { alpha: false });
  if (!dstCtx) {
    srcCanvas.width = 0;
    srcCanvas.height = 0;
    return null;
  }

  const bitmaps: ImageBitmap[] = [];
  const startTimes: number[] = [];
  let cursor = 0;

  for (const frame of parsed.frames) {
    const imgData = new ImageData(new Uint8ClampedArray(frame.rgba), frame.width, frame.height);
    srcCtx.putImageData(imgData, 0, 0);
    dstCtx.drawImage(srcCanvas, 0, 0, target.width, target.height);
    bitmaps.push(await createImageBitmap(dstCanvas));
    startTimes.push(cursor);
    cursor += frame.delaySec;
  }

  srcCanvas.width = 0;
  srcCanvas.height = 0;
  dstCanvas.width = 0;
  dstCanvas.height = 0;

  return {
    width: target.width,
    height: target.height,
    totalDuration: Math.max(0.2, cursor),
    frameCount: bitmaps.length,
    startTimes,
    bitmaps,
    thumbnails: buildThumbnailStrip(bitmaps, 6),
  };
}

/**
 * Decodes GIF / animated WebP / APNG into a frame-accurate AnimatedFrameTrack
 * ready for the video timeline, live canvas preview, and full-screen MP4 export.
 */
export async function decodeAnimatedMedia(file: File): Promise<AnimatedFrameTrack | null> {
  try {
    const viaNative = await decodeViaImageDecoder(file);
    if (viaNative) return viaNative;
  } catch {
    // Fall through to JS fallback for GIF
  }

  if (isGifFile(file)) {
    return decodeGifFallback(file);
  }
  return null;
}

/**
 * Binary-searches the exact decoded ImageBitmap for a given sourceTime inside an animated track.
 */
export function sampleAnimatedFrame(
  track: AnimatedFrameTrack,
  sourceTime: number,
): ImageBitmap | null {
  const { bitmaps, startTimes, totalDuration } = track;
  if (bitmaps.length === 0) return null;
  if (bitmaps.length === 1) return bitmaps[0];

  const clamped = Math.max(0, Math.min(Math.max(0, totalDuration - 0.001), sourceTime));
  let lo = 0;
  let hi = startTimes.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (startTimes[mid] <= clamped) lo = mid;
    else hi = mid - 1;
  }
  return bitmaps[lo] ?? bitmaps[0];
}

export function disposeAnimatedTrack(track?: AnimatedFrameTrack): void {
  if (!track) return;
  for (const bmp of track.bitmaps) {
    try {
      bmp.close();
    } catch {
      // Ignore
    }
  }
  track.bitmaps.length = 0;
}

/**
 * Directly converts an uploaded GIF / animated WebP / APNG into a full-screen 1920×1080 MP4 file
 * (filling edge-to-edge with cover framing, H.264 High Profile via WebCodecs or WebM fallback).
 */
export async function convertAnimatedTrackToMp4(
  track: AnimatedFrameTrack,
  outWidth = 1920,
  outHeight = 1080,
  fps = 30,
  onProgress?: (percent: number) => void,
): Promise<{ blob: Blob; ext: 'mp4' | 'webm' }> {
  const canvas = document.createElement('canvas');
  canvas.width = outWidth;
  canvas.height = outHeight;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('امکان آماده‌سازی بوم تبدیل GIF به MP4 وجود ندارد.');

  const drawCoverFrame = (bmp: ImageBitmap) => {
    const scale = Math.max(outWidth / bmp.width, outHeight / bmp.height);
    const dw = bmp.width * scale;
    const dh = bmp.height * scale;
    ctx.fillStyle = '#090a0e';
    ctx.fillRect(0, 0, outWidth, outHeight);
    ctx.drawImage(bmp, (outWidth - dw) / 2, (outHeight - dh) / 2, dw, dh);
  };

  // Prefer fast offline WebCodecs H.264 MP4 muxing
  if (typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined') {
    const candidates = [
      { codec: 'avc1.64002a', muxer: 'avc' as const },
      { codec: 'avc1.640028', muxer: 'avc' as const },
      { codec: 'avc1.4d002a', muxer: 'avc' as const },
    ];
    let chosen: { config: VideoEncoderConfig; muxer: 'avc' } | null = null;
    for (const c of candidates) {
      const cfg: VideoEncoderConfig = {
        codec: c.codec,
        width: outWidth,
        height: outHeight,
        bitrate: 3_500_000,
        framerate: fps,
        avc: { format: 'avc' },
      };
      try {
        const res = await VideoEncoder.isConfigSupported(cfg);
        if (res.supported) {
          chosen = { config: res.config ?? cfg, muxer: c.muxer };
          break;
        }
      } catch {
        // Next candidate
      }
    }

    if (chosen) {
      const target = new ArrayBufferTarget();
      const muxer = new Muxer({
        target,
        video: { codec: chosen.muxer, width: outWidth, height: outHeight, frameRate: fps },
        fastStart: 'in-memory',
      });
      const encoder = new VideoEncoder({
        output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
        error: (err) => {
          throw err;
        },
      });
      encoder.configure(chosen.config);

      const totalFrames = Math.max(1, Math.round(track.totalDuration * fps));
      const frameDurUs = Math.round(1_000_000 / fps);
      for (let i = 0; i < totalFrames; i++) {
        const t = i / fps;
        const bmp = sampleAnimatedFrame(track, t);
        if (bmp) drawCoverFrame(bmp);
        const vf = new VideoFrame(canvas, { timestamp: Math.round(t * 1_000_000), duration: frameDurUs });
        encoder.encode(vf, { keyFrame: i % (fps * 2) === 0 });
        vf.close();
        if (i % 6 === 0) {
          onProgress?.(Math.min(96, Math.round(((i + 1) / totalFrames) * 96)));
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      await encoder.flush();
      encoder.close();
      muxer.finalize();
      canvas.width = 0;
      canvas.height = 0;
      onProgress?.(100);
      return { blob: new Blob([target.buffer], { type: 'video/mp4' }), ext: 'mp4' };
    }
  }

  // Real-time MediaRecorder fallback
  const mimeType =
    typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/mp4')
      ? 'video/mp4'
      : 'video/webm';
  const ext: 'mp4' | 'webm' = mimeType.includes('mp4') ? 'mp4' : 'webm';
  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_500_000 });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const done = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
  });

  recorder.start(250);
  const startWall = performance.now();
  const durationMs = track.totalDuration * 1000;
  await new Promise<void>((resolve) => {
    const tick = () => {
      const elapsed = performance.now() - startWall;
      const bmp = sampleAnimatedFrame(track, elapsed / 1000);
      if (bmp) drawCoverFrame(bmp);
      onProgress?.(Math.min(98, Math.round((elapsed / Math.max(1, durationMs)) * 98)));
      if (elapsed >= durationMs) resolve();
      else requestAnimationFrame(tick);
    };
    tick();
  });

  recorder.stop();
  stream.getTracks().forEach((tr) => tr.stop());
  const blob = await done;
  canvas.width = 0;
  canvas.height = 0;
  onProgress?.(100);
  return { blob, ext };
}
