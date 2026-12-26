import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import type {
  AspectRatioKey,
  BackgroundConfig,
  ExportCompressionMode,
  ExportFps,
  ExportProgress,
  ExportQualityKey,
  LogoRegion,
  SubtitleCue,
  TextDirection,
  TextOverlay,
  TrackPositions,
  TrackStyle,
  VideoClipSegment,
  VideoSource,
  VideoTailRepeatMode,
} from '../types/studio';
import {
  getExportDimensions,
  getMotionLevel,
  getTargetAudioBitrate,
  getTargetVideoBitrate,
} from '../types/studio';
import { sampleAnimatedFrame, type AnimatedFrameTrack } from './animatedMedia';
import { renderStudioFrame, type BackgroundVideoFrame } from './canvasRenderer';
import { ensureFontsLoadedForStyles } from './fontLoader';
import {
  layoutVideoSequence,
  resolveSequencePlaybackSample,
  seekVideoElement,
  waitForVideoReady,
  type SequenceClipSample,
  type VideoSequenceLayout,
} from './videoTimeline';

export interface VideoExportOptions {
  canvas: HTMLCanvasElement;
  audioElement: HTMLAudioElement;
  audioBlob: Blob | null;
  ensureAudioGraphReady: () => Promise<{
    mediaStreamDestination: MediaStreamAudioDestinationNode;
  }>;
  aspectRatio: AspectRatioKey;
  /** Exact dimensions matched to the uploaded photo/video/GIF (no crop, no blur) */
  outputDims?: { width: number; height: number };
  quality: ExportQualityKey;
  fps: ExportFps;
  compression: ExportCompressionMode;
  trimStart: number;
  trimEnd: number;
  backgroundImage: HTMLImageElement | null;
  videoSources?: VideoSource[];
  videoClips?: VideoClipSegment[];
  videoStartOffset?: number;
  videoTailRepeat?: VideoTailRepeatMode;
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
  audioFileName: string;
  onProgress: (progress: ExportProgress) => void;
}

export interface VideoExportController {
  cancel: () => void;
  promise: Promise<void>;
}

const MEDIARECORDER_CANDIDATES: { mimeType: string; ext: 'mp4' | 'webm'; label: string }[] = [
  { mimeType: 'video/mp4;codecs=avc1.640032,mp4a.40.2', ext: 'mp4', label: 'MP4 (H.264 High)' },
  { mimeType: 'video/mp4;codecs=avc1.64002a,mp4a.40.2', ext: 'mp4', label: 'MP4 (H.264 High)' },
  { mimeType: 'video/mp4;codecs=avc1.640028,mp4a.40.2', ext: 'mp4', label: 'MP4 (H.264 High)' },
  { mimeType: 'video/mp4;codecs=avc1.4d002a,mp4a.40.2', ext: 'mp4', label: 'MP4 (H.264 Main)' },
  { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm', label: 'WebM (VP9 High)' },
  { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm', label: 'WebM (VP8)' },
  { mimeType: 'video/mp4', ext: 'mp4', label: 'MP4' },
  { mimeType: 'video/webm', ext: 'webm', label: 'WebM' },
];

export function selectSupportedRecorderFormat(): {
  mimeType: string;
  ext: 'mp4' | 'webm';
  label: string;
} {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('این مرورگر از خروجی ویدیو (WebCodecs و MediaRecorder) پشتیبانی نمی‌کند.');
  }
  for (const candidate of MEDIARECORDER_CANDIDATES) {
    if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
      return candidate;
    }
  }
  return { mimeType: 'video/webm', ext: 'webm', label: 'WebM' };
}

function formatFilenameTimestamp(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}m${String(rem).padStart(2, '0')}s`;
}

function buildExportFileName(
  audioFileName: string,
  _aspectRatio: AspectRatioKey,
  quality: ExportQualityKey,
  ext: 'mp4' | 'webm',
  isTrimmed: boolean,
  clipStart: number,
  clipEnd: number,
): string {
  const base = audioFileName
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
  const cutTag = isTrimmed
    ? `-cut-${formatFilenameTimestamp(clipStart)}-${formatFilenameTimestamp(clipEnd)}`
    : '';
  return `${base || 'lyric-video'}-fullscreen-${quality}${cutTag}.${ext}`;
}

function triggerFileDownload(url: string, fileName: string): void {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  setTimeout(() => {
    anchor.remove();
  }, 1000);
}

function seekAudioTo(audio: HTMLAudioElement, targetSec: number): Promise<void> {
  return new Promise((resolve) => {
    if (Math.abs(audio.currentTime - targetSec) < 0.015) {
      resolve();
      return;
    }
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      audio.removeEventListener('seeked', finish);
      resolve();
    };
    audio.addEventListener('seeked', finish, { once: true });
    audio.currentTime = targetSec;
    setTimeout(finish, 500);
  });
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function createHiddenExportVideo(src: string): HTMLVideoElement {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.style.position = 'fixed';
  video.style.left = '-99999px';
  video.style.top = '0';
  video.style.width = '2px';
  video.style.height = '2px';
  video.style.opacity = '0.001';
  video.style.pointerEvents = 'none';
  video.src = src;
  document.body.appendChild(video);
  video.load();
  return video;
}

const MAX_REVERSE_CACHE_FRAMES = 360;
const MAX_TOTAL_CACHE_BYTES = 96 * 1024 * 1024;

interface CachedSourceFrames {
  frames: Blob[];
  minTime: number;
  maxTime: number;
  width: number;
  height: number;
  primaryIdx: number;
  primaryBitmap: ImageBitmap | null;
  secondaryIdx: number;
  secondaryBitmap: ImageBitmap | null;
}

interface SourceDeckPool {
  blobUrl: string;
  primary: HTMLVideoElement;
  secondary: HTMLVideoElement | null;
  duration: number;
  lastPrimaryTime: number;
  lastSecondaryTime: number;
  lastGoodCanvas: HTMLCanvasElement | null;
}

/**
 * Multi-source, multi-clip frame sampler supporting arbitrary trimmed, copied, reversed,
 * speed-adjusted, and crossfaded video clips aligned deterministically with the song timeline.
 */
class ExportSequenceVideoSampler {
  private readonly sources: VideoSource[];
  private readonly clips: VideoClipSegment[];
  private readonly startOffset: number;
  private readonly tailRepeat: VideoTailRepeatMode;
  private readonly outDims: { width: number; height: number };
  private readonly fps: ExportFps;

  private readonly decks = new Map<string, SourceDeckPool>();
  private readonly animatedTracks = new Map<string, AnimatedFrameTrack>();
  private readonly reverseCaches = new Map<string, CachedSourceFrames>();
  private layout: VideoSequenceLayout = {
    items: [],
    startOffset: 0,
    endTime: 0,
    sequenceDuration: 0,
  };
  private totalCacheBytes = 0;

  constructor(
    sources: VideoSource[],
    clips: VideoClipSegment[],
    startOffset: number,
    tailRepeat: VideoTailRepeatMode,
    outDims: { width: number; height: number },
    fps: ExportFps,
  ) {
    this.sources = sources;
    this.clips = clips;
    this.startOffset = startOffset;
    this.tailRepeat = tailRepeat;
    this.outDims = outDims;
    this.fps = fps;
  }

  hasActiveSequence(): boolean {
    return this.layout.items.length > 0;
  }

  async init(
    buildReverseCaches: boolean,
    isCancelled: () => boolean,
    onCacheProgress?: (fraction: number) => void,
  ): Promise<void> {
    const usedSourceIds = new Set(this.clips.map((c) => c.sourceId));
    const activeSources = this.sources.filter((s) => usedSourceIds.has(s.id));
    const sourceDurations: Record<string, number> = {};

    for (const src of activeSources) {
      if (isCancelled()) return;
      if (src.animatedTrack) {
        this.animatedTracks.set(src.id, src.animatedTrack);
        sourceDurations[src.id] = src.animatedTrack.totalDuration;
        continue;
      }
      const blobUrl = URL.createObjectURL(src.blob);
      const primary = createHiddenExportVideo(blobUrl);
      await waitForVideoReady(primary, 6500);
      if (isCancelled()) {
        primary.remove();
        URL.revokeObjectURL(blobUrl);
        return;
      }
      const duration =
        Number.isFinite(primary.duration) && primary.duration > 0 ? primary.duration : src.duration;
      sourceDurations[src.id] = duration;
      this.decks.set(src.id, {
        blobUrl,
        primary,
        secondary: null,
        duration,
        lastPrimaryTime: Number.NaN,
        lastSecondaryTime: Number.NaN,
        lastGoodCanvas: null,
      });
    }

    this.layout = layoutVideoSequence(this.clips, this.startOffset, sourceDurations);
    if (this.layout.items.length === 0) return;

    // Allocate secondary decoder for any source that crossfades against itself (copied clips OR seamless loop wrap)
    const needsSecondaryFor = new Set<string>();
    for (let i = 1; i < this.layout.items.length; i++) {
      const prev = this.layout.items[i - 1];
      const curr = this.layout.items[i];
      if (
        curr.effectiveCrossfadeIn > 0.02 &&
        prev.clip.sourceId === curr.clip.sourceId &&
        !this.animatedTracks.has(curr.clip.sourceId)
      ) {
        needsSecondaryFor.add(curr.clip.sourceId);
      }
    }
    if (this.tailRepeat === 'loop' && this.layout.items.length > 0) {
      const firstSrcId = this.layout.items[0].clip.sourceId;
      const lastSrcId = this.layout.items[this.layout.items.length - 1].clip.sourceId;
      if (firstSrcId === lastSrcId && !this.animatedTracks.has(firstSrcId)) {
        needsSecondaryFor.add(firstSrcId);
      }
    }

    for (const srcId of needsSecondaryFor) {
      if (isCancelled()) return;
      const pool = this.decks.get(srcId);
      if (!pool || pool.secondary) continue;
      const sec = createHiddenExportVideo(pool.blobUrl);
      await waitForVideoReady(sec, 6500);
      if (isCancelled()) {
        sec.remove();
        return;
      }
      pool.secondary = sec;
    }

    // Pre-decode short video sources ONCE sequentially into a frame cache for ALL modes
    // (forward, loop, copy, reverse, boomerang). Eliminates thousands of H.264 seeks,
    // eliminates readyState < 2 dark-frame flashes, and speeds up export by 10x-50x.
    if (buildReverseCaches) {
      const cacheBounds = new Map<string, { min: number; max: number; maxRate: number; needsReverse: boolean }>();
      const globalReverseNeeded = this.tailRepeat === 'pingpong';

      for (const item of this.layout.items) {
        if (this.animatedTracks.has(item.clip.sourceId)) continue;
        const srcSpan = Math.max(0.05, item.clipEnd - item.clipStart);
        const wantsCache =
          globalReverseNeeded ||
          item.clip.direction === 'reverse' ||
          this.tailRepeat === 'loop' ||
          this.layout.items.length > 1 ||
          srcSpan <= 15;
        if (!wantsCache) continue;

        const prev = cacheBounds.get(item.clip.sourceId);
        if (prev) {
          prev.min = Math.min(prev.min, item.clipStart);
          prev.max = Math.max(prev.max, item.clipEnd);
          prev.maxRate = Math.min(prev.maxRate, item.playbackRate);
          prev.needsReverse = prev.needsReverse || globalReverseNeeded || item.clip.direction === 'reverse';
        } else {
          cacheBounds.set(item.clip.sourceId, {
            min: item.clipStart,
            max: item.clipEnd,
            maxRate: item.playbackRate,
            needsReverse: globalReverseNeeded || item.clip.direction === 'reverse',
          });
        }
      }

      const entries = Array.from(cacheBounds.entries());
      for (let idx = 0; idx < entries.length; idx++) {
        if (isCancelled()) return;
        const [sourceId, range] = entries[idx];
        const sourceSpan = Math.max(0.05, range.max - range.min);
        if (!range.needsReverse && sourceSpan > 15) continue;
        await this.tryBuildReverseCache(sourceId, range.min, range.max, range.maxRate, isCancelled, (f) => {
          onCacheProgress?.((idx + f) / entries.length);
        });
      }
    }
  }

  private async tryBuildReverseCache(
    sourceId: string,
    minTime: number,
    maxTime: number,
    slowestRate: number,
    isCancelled: () => boolean,
    onProgress?: (fraction: number) => void,
  ): Promise<void> {
    const pool = this.decks.get(sourceId);
    if (!pool) return;
    const video = pool.primary;
    if (video.videoWidth <= 0 || video.videoHeight <= 0) return;

    const sourceSpan = Math.max(0.05, maxTime - minTime);
    const effectiveSpan = sourceSpan / Math.max(0.25, slowestRate);
    // 24 fps cache matches AI/cinema short clips cleanly with faster decode and lower memory
    const cacheFps = Math.min(this.fps, 24);
    const rawCount = Math.max(2, Math.round(effectiveSpan * cacheFps));
    if (rawCount > MAX_REVERSE_CACHE_FRAMES && sourceSpan > 15) {
      return;
    }
    const frameCount = Math.min(MAX_REVERSE_CACHE_FRAMES, rawCount);

    const scale = Math.min(
      1,
      Math.max(this.outDims.width, this.outDims.height) /
        Math.max(video.videoWidth, video.videoHeight),
    );
    const w = Math.max(2, Math.round(video.videoWidth * scale));
    const h = Math.max(2, Math.round(video.videoHeight * scale));

    const scratch = document.createElement('canvas');
    scratch.width = w;
    scratch.height = h;
    const sCtx = scratch.getContext('2d', { alpha: false });
    if (!sCtx) return;

    const frames: Blob[] = [];
    try {
      for (let i = 0; i < frameCount; i++) {
        if (isCancelled()) return;
        const frac = frameCount > 1 ? i / (frameCount - 1) : 0;
        const t = minTime + frac * (maxTime - minTime);
        // Generous timeout + readyState guard so single-keyframe H.264 clips never flash blank
        await seekVideoElement(video, t, 2500);
        if (isCancelled()) return;

        if (video.readyState >= 2 && video.videoWidth > 0) {
          sCtx.drawImage(video, 0, 0, w, h);
        } else if (i === 0) {
          return;
        }
        const blob = await new Promise<Blob | null>((resolve) =>
          scratch.toBlob((b) => resolve(b), 'image/jpeg', 0.82),
        );
        if (!blob) return;

        this.totalCacheBytes += blob.size;
        if (this.totalCacheBytes > MAX_TOTAL_CACHE_BYTES) {
          return;
        }
        frames.push(blob);
        onProgress?.((i + 1) / frameCount);
      }

      this.reverseCaches.set(sourceId, {
        frames,
        minTime,
        maxTime,
        width: w,
        height: h,
        primaryIdx: -1,
        primaryBitmap: null,
        secondaryIdx: -1,
        secondaryBitmap: null,
      });
    } finally {
      scratch.width = 0;
      scratch.height = 0;
    }
  }

  private async fetchFrameForSample(
    sample: SequenceClipSample,
    preferSecondaryDeck: boolean,
  ): Promise<{ source: HTMLVideoElement | HTMLCanvasElement | ImageBitmap; width?: number; height?: number } | null> {
    const animTrack = this.animatedTracks.get(sample.sourceId);
    if (animTrack) {
      const bmp = sampleAnimatedFrame(animTrack, sample.sourceTime);
      return bmp ? { source: bmp, width: bmp.width, height: bmp.height } : null;
    }

    const cache = this.reverseCaches.get(sample.sourceId);
    if (
      cache &&
      cache.frames.length > 0 &&
      sample.sourceTime >= cache.minTime - 0.05 &&
      sample.sourceTime <= cache.maxTime + 0.05
    ) {
      const span = Math.max(0.05, cache.maxTime - cache.minTime);
      const frac = Math.max(0, Math.min(1, (sample.sourceTime - cache.minTime) / span));
      const idx = Math.round(frac * (cache.frames.length - 1));
      // Separate bitmap slots prevent secondary crossfade fetch from closing primaryBitmap
      if (preferSecondaryDeck) {
        if (idx !== cache.secondaryIdx || !cache.secondaryBitmap) {
          const nextBitmap = await createImageBitmap(cache.frames[idx]);
          cache.secondaryBitmap?.close();
          cache.secondaryBitmap = nextBitmap;
          cache.secondaryIdx = idx;
        }
        return { source: cache.secondaryBitmap, width: cache.width, height: cache.height };
      }
      if (idx !== cache.primaryIdx || !cache.primaryBitmap) {
        const nextBitmap = await createImageBitmap(cache.frames[idx]);
        cache.primaryBitmap?.close();
        cache.primaryBitmap = nextBitmap;
        cache.primaryIdx = idx;
      }
      return { source: cache.primaryBitmap, width: cache.width, height: cache.height };
    }

    const pool = this.decks.get(sample.sourceId);
    if (!pool) return null;

    const useSecondary = preferSecondaryDeck && pool.secondary !== null;
    const el = useSecondary && pool.secondary ? pool.secondary : pool.primary;
    const lastTime = useSecondary ? pool.lastSecondaryTime : pool.lastPrimaryTime;

    if (Number.isNaN(lastTime) || Math.abs(sample.sourceTime - lastTime) >= 0.008) {
      if (useSecondary) {
        pool.lastSecondaryTime = sample.sourceTime;
      } else {
        pool.lastPrimaryTime = sample.sourceTime;
      }
      await seekVideoElement(el, sample.sourceTime, 2500);
    }

    if (el.readyState >= 2 && el.videoWidth > 0) {
      // Maintain last valid frame snapshot so a transient seek stall never flashes dark indigo
      if (!pool.lastGoodCanvas) {
        pool.lastGoodCanvas = document.createElement('canvas');
      }
      if (pool.lastGoodCanvas.width !== el.videoWidth) pool.lastGoodCanvas.width = el.videoWidth;
      if (pool.lastGoodCanvas.height !== el.videoHeight) pool.lastGoodCanvas.height = el.videoHeight;
      const lCtx = pool.lastGoodCanvas.getContext('2d', { alpha: false });
      lCtx?.drawImage(el, 0, 0, el.videoWidth, el.videoHeight);
      return { source: el };
    }

    if (pool.lastGoodCanvas && pool.lastGoodCanvas.width > 0) {
      return {
        source: pool.lastGoodCanvas,
        width: pool.lastGoodCanvas.width,
        height: pool.lastGoodCanvas.height,
      };
    }

    return null;
  }

  async getFrameAt(songTime: number): Promise<BackgroundVideoFrame | null> {
    const sample = resolveSequencePlaybackSample(songTime, this.layout, this.tailRepeat);
    if (!sample) return null;

    const primaryRes = await this.fetchFrameForSample(sample.primary, false);
    if (!primaryRes) return null;

    if (sample.secondary) {
      const sameSource = sample.secondary.sourceId === sample.primary.sourceId;
      const secondaryRes = await this.fetchFrameForSample(sample.secondary, sameSource);
      if (secondaryRes && primaryRes.source !== secondaryRes.source) {
        return {
          primary: primaryRes.source,
          primaryWidth: primaryRes.width,
          primaryHeight: primaryRes.height,
          secondary: secondaryRes.source,
          secondaryWidth: secondaryRes.width,
          secondaryHeight: secondaryRes.height,
          blendAlpha: sample.blendAlpha,
        };
      }
    }

    return {
      primary: primaryRes.source,
      primaryWidth: primaryRes.width,
      primaryHeight: primaryRes.height,
    };
  }

  /**
   * Real-time sync fallback for MediaRecorder mode.
   */
  syncRealtime(songTime: number, isPlaying: boolean): BackgroundVideoFrame | null {
    const sample = resolveSequencePlaybackSample(songTime, this.layout, this.tailRepeat);
    if (!sample) return null;

    const syncOne = (
      s: SequenceClipSample,
      useSec: boolean,
    ): { source: HTMLVideoElement | HTMLCanvasElement | ImageBitmap; width?: number; height?: number } | null => {
      const animTrack = this.animatedTracks.get(s.sourceId);
      if (animTrack) {
        const bmp = sampleAnimatedFrame(animTrack, s.sourceTime);
        return bmp ? { source: bmp, width: bmp.width, height: bmp.height } : null;
      }
      const pool = this.decks.get(s.sourceId);
      if (!pool) return null;
      const el = useSec && pool.secondary ? pool.secondary : pool.primary;
      const playFwd = isPlaying && !sample.isBeforeStart && !sample.isEndedHold && s.direction === 'forward';
      if (Math.abs(el.playbackRate - s.playbackRate) > 0.01) {
        try {
          el.playbackRate = s.playbackRate;
        } catch {
          // Ignore
        }
      }
      if (playFwd) {
        const drift = s.sourceTime - el.currentTime;
        const absDrift = Math.abs(drift);
        if (!el.seeking && absDrift > 1.1) {
          try {
            el.currentTime = s.sourceTime;
          } catch {
            // Ignore
          }
        }
        const desiredRate =
          absDrift > 0.12 && absDrift <= 1.1
            ? Math.max(0.25, Math.min(2.5, s.playbackRate * (drift > 0 ? 1.06 : 0.94)))
            : s.playbackRate;
        if (Math.abs(el.playbackRate - desiredRate) > 0.01) {
          try {
            el.playbackRate = desiredRate;
          } catch {
            // Ignore
          }
        }
        if (el.paused || el.ended) {
          el.play().catch(() => {});
        }
      } else {
        if (Math.abs(el.playbackRate - s.playbackRate) > 0.01) {
          try {
            el.playbackRate = s.playbackRate;
          } catch {
            // Ignore
          }
        }
        if (!el.paused) el.pause();
        if (!el.seeking && Math.abs(el.currentTime - s.sourceTime) > 0.05) {
          try {
            el.currentTime = s.sourceTime;
          } catch {
            // Ignore
          }
        }
      }
      if (el.readyState >= 2 && el.videoWidth > 0) {
        if (!pool.lastGoodCanvas) {
          pool.lastGoodCanvas = document.createElement('canvas');
        }
        if (pool.lastGoodCanvas.width !== el.videoWidth) pool.lastGoodCanvas.width = el.videoWidth;
        if (pool.lastGoodCanvas.height !== el.videoHeight) pool.lastGoodCanvas.height = el.videoHeight;
        pool.lastGoodCanvas.getContext('2d', { alpha: false })?.drawImage(el, 0, 0);
        return { source: el };
      }
      if (pool.lastGoodCanvas && pool.lastGoodCanvas.width > 0) {
        return {
          source: pool.lastGoodCanvas,
          width: pool.lastGoodCanvas.width,
          height: pool.lastGoodCanvas.height,
        };
      }
      return null;
    };

    const p = syncOne(sample.primary, false);
    if (!p) return null;
    if (sample.secondary) {
      const sameSrc = sample.secondary.sourceId === sample.primary.sourceId;
      const s = syncOne(sample.secondary, sameSrc);
      if (s && s.source !== p.source) {
        return {
          primary: p.source,
          primaryWidth: p.width,
          primaryHeight: p.height,
          secondary: s.source,
          secondaryWidth: s.width,
          secondaryHeight: s.height,
          blendAlpha: sample.blendAlpha,
        };
      }
    }
    return { primary: p.source, primaryWidth: p.width, primaryHeight: p.height };
  }

  dispose(): void {
    for (const cache of this.reverseCaches.values()) {
      cache.primaryBitmap?.close();
      cache.secondaryBitmap?.close();
    }
    this.reverseCaches.clear();

    for (const pool of this.decks.values()) {
      if (pool.lastGoodCanvas) {
        pool.lastGoodCanvas.width = 0;
        pool.lastGoodCanvas.height = 0;
        pool.lastGoodCanvas = null;
      }
      pool.primary.pause();
      pool.primary.removeAttribute('src');
      pool.primary.load();
      pool.primary.remove();
      if (pool.secondary) {
        pool.secondary.pause();
        pool.secondary.removeAttribute('src');
        pool.secondary.load();
        pool.secondary.remove();
      }
      URL.revokeObjectURL(pool.blobUrl);
    }
    this.decks.clear();
    this.animatedTracks.clear();
  }
}

interface WebCodecsPlan {
  videoConfig: VideoEncoderConfig;
  muxerVideoCodec: 'avc' | 'vp9';
  audioConfig: AudioEncoderConfig;
  muxerAudioCodec: 'aac' | 'opus';
  label: string;
}

async function negotiateWebCodecsPlan(
  width: number,
  height: number,
  fps: ExportFps,
  videoBitrate: number,
  audioBitrate: number,
): Promise<WebCodecsPlan | null> {
  if (
    typeof VideoEncoder === 'undefined' ||
    typeof AudioEncoder === 'undefined' ||
    typeof VideoFrame === 'undefined' ||
    typeof AudioData === 'undefined'
  ) {
    return null;
  }

  const pixels = width * height;
  const videoCandidates: { codec: string; muxer: 'avc' | 'vp9'; tag: string }[] =
    pixels > 2_073_600
      ? [
          { codec: 'avc1.640033', muxer: 'avc', tag: 'H.264 High' },
          { codec: 'avc1.640032', muxer: 'avc', tag: 'H.264 High' },
          { codec: 'avc1.4d0032', muxer: 'avc', tag: 'H.264 Main' },
          { codec: 'vp09.00.50.08', muxer: 'vp9', tag: 'VP9 High' },
        ]
      : pixels > 921_600
        ? [
            { codec: 'avc1.64002a', muxer: 'avc', tag: 'H.264 High' },
            { codec: 'avc1.640028', muxer: 'avc', tag: 'H.264 High' },
            { codec: 'avc1.4d002a', muxer: 'avc', tag: 'H.264 Main' },
            { codec: 'vp09.00.41.08', muxer: 'vp9', tag: 'VP9 High' },
          ]
        : [
            { codec: 'avc1.640020', muxer: 'avc', tag: 'H.264 High' },
            { codec: 'avc1.64001f', muxer: 'avc', tag: 'H.264 High' },
            { codec: 'avc1.4d0020', muxer: 'avc', tag: 'H.264 Main' },
            { codec: 'vp09.00.31.08', muxer: 'vp9', tag: 'VP9 High' },
          ];

  let selectedVideo: { config: VideoEncoderConfig; muxer: 'avc' | 'vp9'; tag: string } | null = null;

  for (const cand of videoCandidates) {
    const qualityConfig: VideoEncoderConfig = {
      codec: cand.codec,
      width,
      height,
      bitrate: videoBitrate,
      framerate: fps,
      bitrateMode: 'variable',
      // 'realtime' unlocks fast hardware H.264 encoders instead of slow multi-pass software x264
      latencyMode: 'realtime',
      ...(cand.muxer === 'avc' ? { avc: { format: 'avc' as const } } : {}),
    };

    try {
      const check = await VideoEncoder.isConfigSupported(qualityConfig);
      if (check.supported) {
        selectedVideo = { config: check.config ?? qualityConfig, muxer: cand.muxer, tag: cand.tag };
        break;
      }
    } catch {
      // Fallback below
    }

    const fallbackConfig: VideoEncoderConfig = {
      codec: cand.codec,
      width,
      height,
      bitrate: videoBitrate,
      framerate: fps,
    };

    try {
      const check = await VideoEncoder.isConfigSupported(fallbackConfig);
      if (check.supported) {
        selectedVideo = { config: check.config ?? fallbackConfig, muxer: cand.muxer, tag: cand.tag };
        break;
      }
    } catch {
      // Continue
    }
  }

  if (!selectedVideo) return null;

  const audioCandidates: { codec: string; muxer: 'aac' | 'opus'; tag: string }[] = [
    { codec: 'mp4a.40.2', muxer: 'aac', tag: 'AAC' },
    { codec: 'opus', muxer: 'opus', tag: 'Opus' },
  ];

  let selectedAudio: { config: AudioEncoderConfig; muxer: 'aac' | 'opus'; tag: string } | null = null;

  for (const cand of audioCandidates) {
    const cfg: AudioEncoderConfig = {
      codec: cand.codec,
      sampleRate: 48000,
      numberOfChannels: 2,
      bitrate: audioBitrate,
    };
    try {
      const check = await AudioEncoder.isConfigSupported(cfg);
      if (check.supported) {
        selectedAudio = { config: check.config ?? cfg, muxer: cand.muxer, tag: cand.tag };
        break;
      }
    } catch {
      // Continue
    }
  }

  if (!selectedAudio) return null;

  return {
    videoConfig: selectedVideo.config,
    muxerVideoCodec: selectedVideo.muxer,
    audioConfig: selectedAudio.config,
    muxerAudioCodec: selectedAudio.muxer,
    label: `MP4 (${selectedVideo.tag} / ${selectedAudio.tag} • Studio HD)`,
  };
}

function createSilentAudioBuffer(clipDuration: number, sampleRate = 48000): AudioBuffer {
  const frames = Math.max(1, Math.ceil(clipDuration * sampleRate));
  const ctx = new OfflineAudioContext(2, frames, sampleRate);
  return ctx.createBuffer(2, frames, sampleRate);
}

async function decodeAndSliceAudio(
  audioBlob: Blob | null,
  clipStart: number,
  clipDuration: number,
  allowSilentFallback = false,
): Promise<AudioBuffer> {
  if (!audioBlob) {
    return createSilentAudioBuffer(clipDuration, 48000);
  }
  const sampleRate = 48000;
  const arrayBuffer = await audioBlob.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const decodeCtx = new AudioCtx();

  let decoded: AudioBuffer;
  try {
    decoded = await decodeCtx.decodeAudioData(arrayBuffer.slice(0));
  } catch (err) {
    if (allowSilentFallback) {
      return createSilentAudioBuffer(clipDuration, sampleRate);
    }
    throw err;
  } finally {
    await decodeCtx.close().catch(() => {});
  }

  const targetFrames = Math.max(1, Math.ceil(clipDuration * sampleRate));
  const offlineCtx = new OfflineAudioContext(2, targetFrames, sampleRate);
  const source = offlineCtx.createBufferSource();
  source.buffer = decoded;

  const gain = offlineCtx.createGain();
  const fadeSec = Math.min(0.008, clipDuration * 0.1);
  gain.gain.setValueAtTime(0, 0);
  gain.gain.linearRampToValueAtTime(1, fadeSec);
  gain.gain.setValueAtTime(1, Math.max(fadeSec, clipDuration - fadeSec));
  gain.gain.linearRampToValueAtTime(0, clipDuration);

  source.connect(gain);
  gain.connect(offlineCtx.destination);
  const safeStart = Math.max(0, Math.min(Math.max(0, decoded.duration - 0.05), clipStart));
  source.start(0, safeStart, Math.min(clipDuration, Math.max(0.05, decoded.duration - safeStart)));

  return offlineCtx.startRendering();
}

export function startVideoExport(options: VideoExportOptions): VideoExportController {
  let isCancelled = false;
  let activeRecorder: MediaRecorder | null = null;
  let activeCanvasStream: MediaStream | null = null;
  let activeExportCanvas: HTMLCanvasElement | null = null;
  let activeVideoEncoder: VideoEncoder | null = null;
  let activeAudioEncoder: AudioEncoder | null = null;
  let activeVideoSampler: ExportSequenceVideoSampler | null = null;
  let rafId: number | null = null;
  let fallbackIntervalId: number | null = null;
  let cleanupListeners: (() => void) | null = null;

  const {
    canvas: previewCanvas,
    audioElement,
    audioBlob,
    ensureAudioGraphReady,
    aspectRatio,
    outputDims: explicitOutputDims,
    quality,
    fps,
    compression,
    trimStart,
    trimEnd,
    backgroundImage,
    videoSources = [],
    videoClips = [],
    videoStartOffset = 0,
    videoTailRepeat = 'hold',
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
    audioFileName,
    onProgress,
  } = options;

  const hasBackgroundVideo = videoSources.length > 0 && videoClips.length > 0;
  const useOriginalVideoAudio = !audioBlob && hasBackgroundVideo;
  const primaryVideoSrc = useOriginalVideoAudio
    ? videoSources.find((s) => s.id === videoClips[0]?.sourceId) ?? videoSources[0]
    : undefined;
  const outDims = explicitOutputDims ?? getExportDimensions(aspectRatio, quality);
  const refDims = outDims;
  const motionLevel = getMotionLevel(backgroundConfig, hasBackgroundVideo);
  const targetVideoBitrate = getTargetVideoBitrate(quality, fps, compression, motionLevel);
  const targetAudioBitrate = getTargetAudioBitrate(quality, compression);
  // When no external song is added, decode original audio from the primary video clip
  // (gracefully falling back to silence if the clip has no audio track or unsupported codec).
  const activeAudioSourceBlob = audioBlob ?? primaryVideoSrc?.blob ?? null;

  const rawAudioDur = Number.isFinite(audioElement.duration) ? audioElement.duration : 0;
  const rawVideoDur = primaryVideoSrc?.duration ?? 0;
  const rawDuration = useOriginalVideoAudio ? rawVideoDur : rawAudioDur;
  const clipStart = Math.max(0, Math.min(Math.max(0, rawDuration - 0.5), trimStart));
  const clipEnd = Math.max(
    Math.min(rawDuration, clipStart + 0.5),
    Math.min(rawDuration, trimEnd > 0 ? trimEnd : rawDuration),
  );
  const clipDuration = Math.max(0, clipEnd - clipStart);
  const isTrimmed = clipStart > 0.05 || (rawDuration > 0 && rawDuration - clipEnd > 0.05);

  const cleanupResources = () => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (fallbackIntervalId !== null) {
      window.clearInterval(fallbackIntervalId);
      fallbackIntervalId = null;
    }
    if (cleanupListeners) {
      cleanupListeners();
      cleanupListeners = null;
    }
    if (activeCanvasStream) {
      activeCanvasStream.getTracks().forEach((track) => track.stop());
      activeCanvasStream = null;
    }
    if (activeExportCanvas) {
      activeExportCanvas.remove();
      activeExportCanvas = null;
    }
    if (activeVideoEncoder && activeVideoEncoder.state !== 'closed') {
      try {
        activeVideoEncoder.close();
      } catch {
        // Ignore
      }
      activeVideoEncoder = null;
    }
    if (activeAudioEncoder && activeAudioEncoder.state !== 'closed') {
      try {
        activeAudioEncoder.close();
      } catch {
        // Ignore
      }
      activeAudioEncoder = null;
    }
    if (activeVideoSampler) {
      activeVideoSampler.dispose();
      activeVideoSampler = null;
    }
  };

  const makeProgress = (
    ext: 'mp4' | 'webm',
    partial: Omit<
      ExportProgress,
      'clipStart' | 'clipEnd' | 'width' | 'height' | 'fps' | 'quality' | 'fileExtension' | 'fileName'
    >,
  ): ExportProgress => ({
    ...partial,
    clipStart,
    clipEnd,
    width: outDims.width,
    height: outDims.height,
    fps,
    quality,
    fileExtension: ext,
    fileName: buildExportFileName(
      audioFileName,
      aspectRatio,
      quality,
      ext,
      isTrimmed,
      clipStart,
      clipEnd,
    ),
  });

  const cancel = () => {
    if (isCancelled) return;
    isCancelled = true;
    audioElement.pause();

    if (activeRecorder && activeRecorder.state !== 'inactive') {
      try {
        activeRecorder.stop();
      } catch {
        // Ignore
      }
    }

    cleanupResources();

    onProgress(
      makeProgress('mp4', {
        status: 'cancelled',
        percent: 0,
        currentTime: clipStart,
        totalDuration: clipDuration,
        elapsedMs: 0,
        remainingMs: null,
        mimeType: 'video/mp4',
        downloadUrl: null,
        fileSizeBytes: null,
        errorMessage: null,
      }),
    );
  };

  const runWebCodecsExport = async (plan: WebCodecsPlan, sourceBlob: Blob | null): Promise<void> => {
    const startWallMs = performance.now();

    onProgress(
      makeProgress('mp4', {
        status: 'preparing',
        percent: 2,
        currentTime: clipStart,
        totalDuration: clipDuration,
        elapsedMs: 0,
        remainingMs: null,
        mimeType: 'video/mp4',
        encoderLabel: plan.label,
        downloadUrl: null,
        fileSizeBytes: null,
        errorMessage: null,
      }),
    );

    const slicedAudio = await decodeAndSliceAudio(
      sourceBlob,
      clipStart,
      clipDuration,
      useOriginalVideoAudio,
    );
    if (isCancelled) return;

    let videoSampler: ExportSequenceVideoSampler | null = null;
    if (hasBackgroundVideo) {
      videoSampler = new ExportSequenceVideoSampler(
        videoSources,
        videoClips,
        videoStartOffset,
        videoTailRepeat,
        outDims,
        fps,
      );
      activeVideoSampler = videoSampler;
      await videoSampler.init(true, () => isCancelled, (fraction) => {
        onProgress(
          makeProgress('mp4', {
            status: 'preparing',
            percent: Math.min(10, Math.max(2, Math.round(2 + fraction * 8))),
            currentTime: clipStart,
            totalDuration: clipDuration,
            elapsedMs: performance.now() - startWallMs,
            remainingMs: null,
            mimeType: 'video/mp4',
            encoderLabel: plan.label,
            downloadUrl: null,
            fileSizeBytes: null,
            errorMessage: null,
          }),
        );
      });
      if (isCancelled) return;
    }

    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = outDims.width;
    exportCanvas.height = outDims.height;
    activeExportCanvas = exportCanvas;

    const exportCtx = exportCanvas.getContext('2d', {
      alpha: false,
      willReadFrequently: logoRegions.length > 0,
    });
    if (!exportCtx) {
      throw new Error('امکان آماده‌سازی بوم رندر ویدیو وجود ندارد.');
    }

    const previewCtx = previewCanvas.getContext('2d');
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: {
        codec: plan.muxerVideoCodec,
        width: outDims.width,
        height: outDims.height,
        frameRate: fps,
      },
      audio: {
        codec: plan.muxerAudioCodec,
        numberOfChannels: 2,
        sampleRate: 48000,
      },
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });

    let encoderFailure: Error | null = null;

    const videoEncoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (err) => {
        encoderFailure = err instanceof Error ? err : new Error(String(err));
      },
    });
    activeVideoEncoder = videoEncoder;
    videoEncoder.configure(plan.videoConfig);

    const audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (err) => {
        encoderFailure = err instanceof Error ? err : new Error(String(err));
      },
    });
    activeAudioEncoder = audioEncoder;
    audioEncoder.configure(plan.audioConfig);

    // 1. Encode stereo 48kHz audio track
    const totalSamples = slicedAudio.length;
    const ch0 = slicedAudio.getChannelData(0);
    const ch1 = slicedAudio.getChannelData(1);
    const audioChunkFrames = 3840;

    for (let sampleOffset = 0; sampleOffset < totalSamples; sampleOffset += audioChunkFrames) {
      if (isCancelled) return;
      if (encoderFailure) throw encoderFailure;

      const frames = Math.min(audioChunkFrames, totalSamples - sampleOffset);
      const planar = new Float32Array(frames * 2);
      planar.set(ch0.subarray(sampleOffset, sampleOffset + frames), 0);
      planar.set(ch1.subarray(sampleOffset, sampleOffset + frames), frames);

      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate: 48000,
        numberOfFrames: frames,
        numberOfChannels: 2,
        timestamp: Math.round((sampleOffset / 48000) * 1_000_000),
        data: planar,
      });
      audioEncoder.encode(audioData);
      audioData.close();

      while (audioEncoder.encodeQueueSize > 16) {
        if (isCancelled) return;
        await yieldToEventLoop();
      }
    }

    // 2. Render & encode every video frame deterministically
    const totalFrames = Math.max(1, Math.round(clipDuration * fps));
    const frameDurationUs = Math.round(1_000_000 / fps);
    const keyFrameInterval = motionLevel === 'static' ? fps * 8 : fps * 4;
    let lastProgressEmitMs = 0;
    let lastStaticKey: string | null = null;

    for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
      if (isCancelled) return;
      if (encoderFailure) throw encoderFailure;

      const relSec = frameIdx / fps;
      const songTime = Math.min(clipEnd, clipStart + relSec);

      let skipDraw = false;
      if (!videoSampler || !videoSampler.hasActiveSequence()) {
        // Fast static-image frame reuse: skip full redraw + logo removal when text/fade state is unchanged
        let activeOrigKey = '';
        for (let i = originalCues.length - 1; i >= 0; i--) {
          const c = originalCues[i];
          if (songTime >= c.startTime && songTime <= c.endTime) {
            const fadeDur = Math.min(0.15, (c.endTime - c.startTime) * 0.45);
            const inEdge = songTime - c.startTime < fadeDur || c.endTime - songTime < fadeDur;
            activeOrigKey = inEdge ? `${c.id}:${songTime.toFixed(2)}` : c.id;
            break;
          }
        }
        let activeTransKey = '';
        for (let i = translationCues.length - 1; i >= 0; i--) {
          const c = translationCues[i];
          if (songTime >= c.startTime && songTime <= c.endTime) {
            const fadeDur = Math.min(0.15, (c.endTime - c.startTime) * 0.45);
            const inEdge = songTime - c.startTime < fadeDur || c.endTime - songTime < fadeDur;
            activeTransKey = inEdge ? `${c.id}:${songTime.toFixed(2)}` : c.id;
            break;
          }
        }
        let ovKey = '';
        for (let i = 0; i < textOverlays.length; i++) {
          const o = textOverlays[i];
          if (!o.visible || !o.text.trim()) continue;
          if (o.alwaysVisible) {
            ovKey += `${o.id}:1|`;
          } else if (songTime >= o.startTime && songTime <= o.endTime) {
            const f = Math.min(Math.max(0, o.fadeDuration), (o.endTime - o.startTime) * 0.45);
            const inEdge = f > 0.005 && (songTime - o.startTime < f || o.endTime - songTime < f);
            ovKey += inEdge ? `${o.id}:${songTime.toFixed(2)}|` : `${o.id}:1|`;
          }
        }
        const staticKey = `${activeOrigKey}#${activeTransKey}#${ovKey}`;
        if (staticKey === lastStaticKey && frameIdx > 0) {
          skipDraw = true;
        } else {
          lastStaticKey = staticKey;
        }
      }

      if (!skipDraw) {
        const videoFrameData =
          videoSampler && videoSampler.hasActiveSequence()
            ? await videoSampler.getFrameAt(useOriginalVideoAudio ? relSec : songTime)
            : null;
        if (isCancelled) return;

        renderStudioFrame({
          ctx: exportCtx,
          width: refDims.width,
          height: refDims.height,
          currentTime: songTime,
          backgroundImage,
          backgroundVideo: videoFrameData,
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
        });

        if (previewCtx && frameIdx % 4 === 0) {
          previewCtx.save();
          previewCtx.setTransform(1, 0, 0, 1, 0, 0);
          previewCtx.imageSmoothingEnabled = true;
          previewCtx.imageSmoothingQuality = 'high';
          previewCtx.drawImage(exportCanvas, 0, 0, previewCanvas.width, previewCanvas.height);
          previewCtx.restore();
        }
      }

      const timestampUs = Math.round(relSec * 1_000_000);
      const videoFrame = new VideoFrame(exportCanvas, {
        timestamp: timestampUs,
        duration: frameDurationUs,
      });

      videoEncoder.encode(videoFrame, { keyFrame: frameIdx % keyFrameInterval === 0 });
      videoFrame.close();

      while (videoEncoder.encodeQueueSize > 14) {
        if (isCancelled) return;
        if (encoderFailure) throw encoderFailure;
        await yieldToEventLoop();
      }

      const wallNow = performance.now();
      if (wallNow - lastProgressEmitMs >= 200 || frameIdx === totalFrames - 1) {
        lastProgressEmitMs = wallNow;
        const elapsedMs = wallNow - startWallMs;
        const fraction = (frameIdx + 1) / totalFrames;
        const basePercent = videoSampler ? 10 : 3;
        const estTotalMs = fraction > 0.02 ? elapsedMs / fraction : null;
        const remainingMs = estTotalMs !== null ? Math.max(0, estTotalMs - elapsedMs) : null;

        onProgress(
          makeProgress('mp4', {
            status: 'rendering',
            percent: Math.min(98, Math.round(basePercent + fraction * (98 - basePercent))),
            currentTime: songTime,
            totalDuration: clipDuration,
            elapsedMs,
            remainingMs,
            mimeType: 'video/mp4',
            encoderLabel: plan.label,
            downloadUrl: null,
            fileSizeBytes: null,
            errorMessage: null,
          }),
        );
        await yieldToEventLoop();
      }
    }

    if (isCancelled) return;
    if (encoderFailure) throw encoderFailure;

    onProgress(
      makeProgress('mp4', {
        status: 'finalizing',
        percent: 99,
        currentTime: clipEnd,
        totalDuration: clipDuration,
        elapsedMs: performance.now() - startWallMs,
        remainingMs: 0,
        mimeType: 'video/mp4',
        encoderLabel: plan.label,
        downloadUrl: null,
        fileSizeBytes: null,
        errorMessage: null,
      }),
    );

    await Promise.all([videoEncoder.flush(), audioEncoder.flush()]);
    if (isCancelled) return;
    if (encoderFailure) throw encoderFailure;

    videoEncoder.close();
    audioEncoder.close();
    activeVideoEncoder = null;
    activeAudioEncoder = null;

    muxer.finalize();
    cleanupResources();

    const mp4Blob = new Blob([target.buffer], { type: 'video/mp4' });
    const downloadUrl = URL.createObjectURL(mp4Blob);
    const finalName = buildExportFileName(
      audioFileName,
      aspectRatio,
      quality,
      'mp4',
      isTrimmed,
      clipStart,
      clipEnd,
    );
    triggerFileDownload(downloadUrl, finalName);

    onProgress(
      makeProgress('mp4', {
        status: 'completed',
        percent: 100,
        currentTime: clipEnd,
        totalDuration: clipDuration,
        elapsedMs: performance.now() - startWallMs,
        remainingMs: 0,
        mimeType: 'video/mp4',
        encoderLabel: plan.label,
        downloadUrl,
        fileSizeBytes: mp4Blob.size,
        errorMessage: null,
      }),
    );
  };

  const runMediaRecorderExport = async (): Promise<void> => {
    const format = selectSupportedRecorderFormat();
    const wasLooping = audioElement.loop;

    onProgress(
      makeProgress(format.ext, {
        status: 'preparing',
        percent: 0,
        currentTime: clipStart,
        totalDuration: clipDuration,
        elapsedMs: 0,
        remainingMs: clipDuration * 1000,
        mimeType: format.mimeType,
        encoderLabel: format.label,
        downloadUrl: null,
        fileSizeBytes: null,
        errorMessage: null,
      }),
    );

    try {
      const { mediaStreamDestination } = await ensureAudioGraphReady();
      if (isCancelled) return;

      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = outDims.width;
      exportCanvas.height = outDims.height;
      exportCanvas.style.position = 'fixed';
      exportCanvas.style.left = '-99999px';
      exportCanvas.style.top = '0';
      exportCanvas.style.pointerEvents = 'none';
      document.body.appendChild(exportCanvas);
      activeExportCanvas = exportCanvas;

      const exportCtx = exportCanvas.getContext('2d', { alpha: false });
      if (!exportCtx) throw new Error('امکان ایجاد بوم ضبط ویدیو وجود ندارد.');

      const previewCtx = previewCanvas.getContext('2d');

      let rtSampler: ExportSequenceVideoSampler | null = null;
      if (hasBackgroundVideo) {
        rtSampler = new ExportSequenceVideoSampler(
          videoSources,
          videoClips,
          videoStartOffset,
          videoTailRepeat,
          outDims,
          fps,
        );
        activeVideoSampler = rtSampler;
        await rtSampler.init(false, () => isCancelled);
        if (isCancelled) {
          audioElement.loop = wasLooping;
          cleanupResources();
          return;
        }
        await rtSampler.getFrameAt(clipStart);
      }

      audioElement.pause();
      audioElement.loop = false;
      await seekAudioTo(audioElement, clipStart);
      if (isCancelled) {
        audioElement.loop = wasLooping;
        cleanupResources();
        return;
      }

      const openingVideoFrame =
        rtSampler && rtSampler.hasActiveSequence() ? rtSampler.syncRealtime(clipStart, false) : null;

      renderStudioFrame({
        ctx: exportCtx,
        width: refDims.width,
        height: refDims.height,
        currentTime: clipStart,
        backgroundImage,
        backgroundVideo: openingVideoFrame,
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
      });

      const canvasStream = exportCanvas.captureStream(fps);
      activeCanvasStream = canvasStream;

      const combinedStream = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...mediaStreamDestination.stream.getAudioTracks(),
      ]);

      const chunks: BlobPart[] = [];
      const recorderOptions: MediaRecorderOptions = {
        videoBitsPerSecond: targetVideoBitrate,
        audioBitsPerSecond: targetAudioBitrate,
      };
      if (MediaRecorder.isTypeSupported(format.mimeType)) {
        recorderOptions.mimeType = format.mimeType;
      }

      const recorder = new MediaRecorder(combinedStream, recorderOptions);
      activeRecorder = recorder;

      const recordingFinished = new Promise<Blob>((resolve, reject) => {
        recorder.ondataavailable = (event: BlobEvent) => {
          if (event.data && event.data.size > 0) chunks.push(event.data);
        };
        recorder.onerror = (event) => {
          reject(
            new Error(`خطا در ضبط ویدیو: ${(event as ErrorEvent).message || 'MediaRecorder failed'}`),
          );
        };
        recorder.onstop = () => {
          const finalMime = recorder.mimeType || format.mimeType;
          resolve(new Blob(chunks, { type: finalMime }));
        };
      });

      let exportCompleted = false;
      const startWallMs = performance.now();

      const finishRecording = () => {
        if (exportCompleted || isCancelled) return;
        exportCompleted = true;
        audioElement.pause();
        audioElement.loop = wasLooping;

        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        if (fallbackIntervalId !== null) {
          window.clearInterval(fallbackIntervalId);
          fallbackIntervalId = null;
        }
        if (cleanupListeners) {
          cleanupListeners();
          cleanupListeners = null;
        }

        onProgress(
          makeProgress(format.ext, {
            status: 'finalizing',
            percent: 99,
            currentTime: clipEnd,
            totalDuration: clipDuration,
            elapsedMs: performance.now() - startWallMs,
            remainingMs: 0,
            mimeType: recorder.mimeType || format.mimeType,
            encoderLabel: format.label,
            downloadUrl: null,
            fileSizeBytes: null,
            errorMessage: null,
          }),
        );

        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      };

      const handleEnded = () => {
        const endVideoFrame =
          rtSampler && rtSampler.hasActiveSequence() ? rtSampler.syncRealtime(clipEnd, false) : null;
        renderStudioFrame({
          ctx: exportCtx,
          width: refDims.width,
          height: refDims.height,
          currentTime: clipEnd,
          backgroundImage,
          backgroundVideo: endVideoFrame,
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
        });
        finishRecording();
      };

      audioElement.addEventListener('ended', handleEnded);
      cleanupListeners = () => {
        audioElement.removeEventListener('ended', handleEnded);
      };

      let lastProgressEmitMs = 0;
      let lastPaintWallMs = 0;
      const minFrameGapMs = Math.max(12, Math.floor(1000 / fps) - 2);

      const paintFrame = () => {
        if (isCancelled || exportCompleted) return;
        const wallNow = performance.now();
        if (wallNow - lastPaintWallMs < minFrameGapMs) return;
        lastPaintWallMs = wallNow;

        const rawNow = audioElement.currentTime;
        const clampedNow = Math.max(clipStart, Math.min(clipEnd, rawNow));

        const liveVideoFrame =
          rtSampler && rtSampler.hasActiveSequence()
            ? rtSampler.syncRealtime(clampedNow, !audioElement.paused && !audioElement.ended)
            : null;

        renderStudioFrame({
          ctx: exportCtx,
          width: refDims.width,
          height: refDims.height,
          currentTime: clampedNow,
          backgroundImage,
          backgroundVideo: liveVideoFrame,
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
        });

        if (previewCtx) {
          previewCtx.save();
          previewCtx.setTransform(1, 0, 0, 1, 0, 0);
          previewCtx.imageSmoothingEnabled = true;
          previewCtx.imageSmoothingQuality = 'high';
          previewCtx.drawImage(exportCanvas, 0, 0, previewCanvas.width, previewCanvas.height);
          previewCtx.restore();
        }

        if (wallNow - lastProgressEmitMs >= 100) {
          lastProgressEmitMs = wallNow;
          const elapsedMs = wallNow - startWallMs;
          const ratio = Math.max(0, Math.min(1, (clampedNow - clipStart) / clipDuration));
          const remainingMs = Math.max(0, (clipEnd - clampedNow) * 1000);

          onProgress(
            makeProgress(format.ext, {
              status: 'rendering',
              percent: Math.min(99, Math.round(ratio * 100)),
              currentTime: clampedNow,
              totalDuration: clipDuration,
              elapsedMs,
              remainingMs,
              mimeType: recorder.mimeType || format.mimeType,
              encoderLabel: format.label,
              downloadUrl: null,
              fileSizeBytes: null,
              errorMessage: null,
            }),
          );
        }

        if (audioElement.ended || rawNow >= clipEnd - 0.015) {
          finishRecording();
        }
      };

      const rafLoop = () => {
        if (isCancelled || exportCompleted) return;
        paintFrame();
        rafId = requestAnimationFrame(rafLoop);
      };

      recorder.start(1000);
      await audioElement.play();
      rafId = requestAnimationFrame(rafLoop);
      fallbackIntervalId = window.setInterval(() => {
        if (performance.now() - lastPaintWallMs > 60) paintFrame();
      }, 40);

      const blob = await recordingFinished;
      cleanupResources();
      if (isCancelled) return;

      const downloadUrl = URL.createObjectURL(blob);
      const finalName = buildExportFileName(
        audioFileName,
        aspectRatio,
        quality,
        format.ext,
        isTrimmed,
        clipStart,
        clipEnd,
      );
      triggerFileDownload(downloadUrl, finalName);

      onProgress(
        makeProgress(format.ext, {
          status: 'completed',
          percent: 100,
          currentTime: clipEnd,
          totalDuration: clipDuration,
          elapsedMs: performance.now() - startWallMs,
          remainingMs: 0,
          mimeType: blob.type || format.mimeType,
          encoderLabel: format.label,
          downloadUrl,
          fileSizeBytes: blob.size,
          errorMessage: null,
        }),
      );
    } finally {
      audioElement.loop = wasLooping;
    }
  };

  const promise = (async () => {
    if (!Number.isFinite(rawDuration) || rawDuration <= 0 || clipDuration < 0.25) {
      onProgress(
        makeProgress('mp4', {
          status: 'error',
          percent: 0,
          currentTime: 0,
          totalDuration: 0,
          elapsedMs: 0,
          remainingMs: null,
          mimeType: 'video/mp4',
          downloadUrl: null,
          fileSizeBytes: null,
          errorMessage: 'لطفاً یک ویدیو یا آهنگ انتخاب کنید و بازه معتبری مشخص نمایید.',
        }),
      );
      return;
    }

    try {
      // Force-load every selected Persian & Latin font before drawing a single export frame!
      const usedStyles: TrackStyle[] = [
        originalStyle,
        translationStyle,
        ...textOverlays.filter((o) => o.visible).map((o) => o.style),
      ];
      await ensureFontsLoadedForStyles(usedStyles);

      if (activeAudioSourceBlob) {
        const plan = await negotiateWebCodecsPlan(
          outDims.width,
          outDims.height,
          fps,
          targetVideoBitrate,
          targetAudioBitrate,
        );
        if (plan) {
          try {
            await runWebCodecsExport(plan, activeAudioSourceBlob);
            return;
          } catch (webCodecsErr) {
            if (isCancelled) return;
            cleanupResources();
            console.warn('WebCodecs export unavailable, falling back to MediaRecorder:', webCodecsErr);
          }
        }
      }

      if (isCancelled) return;
      if (!audioBlob) {
        throw new Error('برای خروجی ویدیو بدون آهنگ مجزا، از مرورگر Chrome یا Edge (دارای WebCodecs) استفاده کنید.');
      }
      await runMediaRecorderExport();
    } catch (err) {
      cleanupResources();
      audioElement.pause();
      if (isCancelled) return;

      const message =
        err instanceof Error ? err.message : 'هنگام ساخت ویدیو خطای غیرمنتظره‌ای رخ داد.';
      onProgress(
        makeProgress('mp4', {
          status: 'error',
          percent: 0,
          currentTime: clipStart,
          totalDuration: clipDuration,
          elapsedMs: 0,
          remainingMs: null,
          mimeType: 'video/mp4',
          downloadUrl: null,
          fileSizeBytes: null,
          errorMessage: message,
        }),
      );
    }
  })();

  return { cancel, promise };
}
