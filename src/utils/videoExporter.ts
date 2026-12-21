import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import type {
  AspectRatioKey,
  BackgroundConfig,
  ExportCompressionMode,
  ExportFps,
  ExportProgress,
  ExportQualityKey,
  SubtitleCue,
  TrackPositions,
  TrackStyle,
  VideoBackgroundConfig,
} from '../types/studio';
import {
  ASPECT_RATIOS,
  DEFAULT_VIDEO_BACKGROUND_CONFIG,
  getExportDimensions,
  getMotionLevel,
  getTargetAudioBitrate,
  getTargetVideoBitrate,
} from '../types/studio';
import { syncVideoDecksToSongTime } from '../hooks/useBackgroundVideo';
import { OfflineSpectrumAnalyzer } from './audioFft';
import { renderStudioFrame, type BackgroundVideoFrame } from './canvasRenderer';
import {
  resolveVideoBounds,
  resolveVideoPlaybackSample,
  seekVideoElement,
  waitForVideoReady,
} from './videoTimeline';

export interface VideoExportOptions {
  canvas: HTMLCanvasElement;
  audioElement: HTMLAudioElement;
  audioBlob: Blob | null;
  ensureAudioGraphReady: () => Promise<{
    analyser: AnalyserNode;
    mediaStreamDestination: MediaStreamAudioDestinationNode;
  }>;
  aspectRatio: AspectRatioKey;
  quality: ExportQualityKey;
  fps: ExportFps;
  compression: ExportCompressionMode;
  /** Trim start in seconds (defaults to 0) */
  trimStart: number;
  /** Trim end in seconds (defaults to audio duration) */
  trimEnd: number;
  backgroundImage: HTMLImageElement | null;
  backgroundVideoBlob?: Blob | null;
  backgroundVideoDuration?: number;
  videoConfig?: VideoBackgroundConfig;
  backgroundConfig: BackgroundConfig;
  originalCues: SubtitleCue[];
  translationCues: SubtitleCue[];
  originalStyle: TrackStyle;
  translationStyle: TrackStyle;
  positions: TrackPositions;
  audioFileName: string;
  onProgress: (progress: ExportProgress) => void;
}

export interface VideoExportController {
  cancel: () => void;
  promise: Promise<void>;
}

// High-profile H.264 & VP9 only — avoids H.264 Baseline Level 3.0 (avc1.42E01E) which severely pixelates HD/2K video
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
    throw new Error('Neither WebCodecs nor MediaRecorder API is supported in this browser.');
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
  aspectRatio: AspectRatioKey,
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
  const ratioTag = aspectRatio.replace(':', 'x');
  const cutTag = isTrimmed
    ? `-cut-${formatFilenameTimestamp(clipStart)}-${formatFilenameTimestamp(clipEnd)}`
    : '';
  return `${base || 'lyric-video'}-${ratioTag}-${quality}${cutTag}.${ext}`;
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

const MAX_BOOMERANG_CACHE_FRAMES = 360;
const MAX_BOOMERANG_CACHE_BYTES = 80 * 1024 * 1024;

class ExportVideoSampler {
  private readonly blobUrl: string;
  private readonly config: VideoBackgroundConfig;
  private readonly fallbackDuration: number;
  private readonly outDims: { width: number; height: number };
  private readonly fps: ExportFps;

  private primary: HTMLVideoElement | null = null;
  private secondary: HTMLVideoElement | null = null;
  private duration = 0;
  private lastPrimaryTime = Number.NaN;
  private lastSecondaryTime = Number.NaN;

  private cachedFrames: Blob[] | null = null;
  private cachedWidth = 0;
  private cachedHeight = 0;
  private lastCachedIdx = -1;
  private lastBitmap: ImageBitmap | null = null;

  constructor(
    videoBlob: Blob,
    fallbackDuration: number,
    config: VideoBackgroundConfig,
    outDims: { width: number; height: number },
    fps: ExportFps,
  ) {
    this.blobUrl = URL.createObjectURL(videoBlob);
    this.fallbackDuration = fallbackDuration;
    this.config = config;
    this.outDims = outDims;
    this.fps = fps;
  }

  getVideoDuration(): number {
    return this.duration;
  }

  getPrimaryElement(): HTMLVideoElement | null {
    return this.primary;
  }

  getSecondaryElement(): HTMLVideoElement | null {
    return this.secondary;
  }

  async init(
    buildPingPongCache: boolean,
    isCancelled: () => boolean,
    onCacheProgress?: (fraction: number) => void,
  ): Promise<void> {
    this.primary = createHiddenExportVideo(this.blobUrl);
    await waitForVideoReady(this.primary, 6000);
    if (isCancelled()) return;

    this.duration =
      Number.isFinite(this.primary.duration) && this.primary.duration > 0
        ? this.primary.duration
        : this.fallbackDuration;

    const bounds = resolveVideoBounds(this.duration, this.config);
    const needsSecondary = this.config.loopMode === 'loop' && bounds.effectiveCrossfade > 0;
    if (needsSecondary) {
      this.secondary = createHiddenExportVideo(this.blobUrl);
      await waitForVideoReady(this.secondary, 6000);
      if (isCancelled()) return;
    }

    // Build a fast forward-decoded JPEG frame cache for boomerang export so reverse halves
    // never suffer slow backwards H.264 GOP re-decoding on every frame.
    if (buildPingPongCache && this.config.loopMode === 'pingpong' && this.duration > 0) {
      await this.tryBuildPingPongCache(bounds.clipStart, bounds.clipEnd, bounds.clipDuration, bounds.playbackRate, isCancelled, onCacheProgress);
    }
  }

  private async tryBuildPingPongCache(
    clipStart: number,
    clipEnd: number,
    clipDuration: number,
    playbackRate: number,
    isCancelled: () => boolean,
    onCacheProgress?: (fraction: number) => void,
  ): Promise<void> {
    const video = this.primary;
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) return;

    const effectiveClipDuration = clipDuration / playbackRate;
    const rawFrameCount = Math.max(2, Math.round(effectiveClipDuration * this.fps));
    const frameCount = Math.min(MAX_BOOMERANG_CACHE_FRAMES, rawFrameCount);
    if (rawFrameCount > MAX_BOOMERANG_CACHE_FRAMES && clipDuration > 18) {
      // Very long clip — skip cache and seek directly to preserve memory
      return;
    }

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
    let totalBytes = 0;

    try {
      for (let i = 0; i < frameCount; i++) {
        if (isCancelled()) return;
        const frac = frameCount > 1 ? i / (frameCount - 1) : 0;
        const targetTime = clipStart + frac * (clipEnd - clipStart);
        await seekVideoElement(video, targetTime, 600);
        if (isCancelled()) return;

        sCtx.drawImage(video, 0, 0, w, h);
        const blob = await new Promise<Blob | null>((resolve) =>
          scratch.toBlob((b) => resolve(b), 'image/jpeg', 0.94),
        );
        if (!blob) {
          return;
        }
        totalBytes += blob.size;
        if (totalBytes > MAX_BOOMERANG_CACHE_BYTES) {
          // Gracefully fall back to direct seeking if clip exceeds memory budget
          return;
        }
        frames.push(blob);
        onCacheProgress?.((i + 1) / frameCount);
      }

      this.cachedFrames = frames;
      this.cachedWidth = w;
      this.cachedHeight = h;
    } finally {
      scratch.width = 0;
      scratch.height = 0;
    }
  }

  async getFrameAt(songTime: number): Promise<BackgroundVideoFrame | null> {
    if (!this.primary || this.duration <= 0) return null;

    const sample = resolveVideoPlaybackSample(songTime, this.config, this.duration);

    if (this.cachedFrames && this.cachedFrames.length > 0) {
      const { clipStart, clipDuration } = sample.bounds;
      const frac = Math.max(0, Math.min(1, (sample.primaryTime - clipStart) / clipDuration));
      const idx = Math.round(frac * (this.cachedFrames.length - 1));

      if (idx !== this.lastCachedIdx || !this.lastBitmap) {
        const nextBitmap = await createImageBitmap(this.cachedFrames[idx]);
        this.lastBitmap?.close();
        this.lastBitmap = nextBitmap;
        this.lastCachedIdx = idx;
      }

      return {
        primary: this.lastBitmap,
        primaryWidth: this.cachedWidth,
        primaryHeight: this.cachedHeight,
      };
    }

    const seekTasks: Promise<void>[] = [];
    if (Number.isNaN(this.lastPrimaryTime) || Math.abs(sample.primaryTime - this.lastPrimaryTime) >= 0.008) {
      this.lastPrimaryTime = sample.primaryTime;
      seekTasks.push(seekVideoElement(this.primary, sample.primaryTime, 600));
    }

    const useCrossfade = sample.secondaryTime !== null && this.secondary !== null;
    if (useCrossfade && this.secondary && sample.secondaryTime !== null) {
      if (
        Number.isNaN(this.lastSecondaryTime) ||
        Math.abs(sample.secondaryTime - this.lastSecondaryTime) >= 0.008
      ) {
        this.lastSecondaryTime = sample.secondaryTime;
        seekTasks.push(seekVideoElement(this.secondary, sample.secondaryTime, 600));
      }
    }

    if (seekTasks.length > 0) {
      await Promise.all(seekTasks);
    }

    if (useCrossfade && this.secondary && this.secondary.readyState >= 2) {
      return {
        primary: this.primary,
        secondary: this.secondary,
        blendAlpha: sample.blendAlpha,
      };
    }

    return { primary: this.primary };
  }

  dispose(): void {
    this.lastBitmap?.close();
    this.lastBitmap = null;
    this.cachedFrames = null;
    this.lastCachedIdx = -1;

    if (this.primary) {
      this.primary.pause();
      this.primary.removeAttribute('src');
      this.primary.load();
      this.primary.remove();
      this.primary = null;
    }
    if (this.secondary) {
      this.secondary.pause();
      this.secondary.removeAttribute('src');
      this.secondary.load();
      this.secondary.remove();
      this.secondary = null;
    }

    URL.revokeObjectURL(this.blobUrl);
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
      latencyMode: 'quality',
      ...(cand.muxer === 'avc' ? { avc: { format: 'avc' as const } } : {}),
    };

    try {
      const check = await VideoEncoder.isConfigSupported(qualityConfig);
      if (check.supported) {
        selectedVideo = {
          config: check.config ?? qualityConfig,
          muxer: cand.muxer,
          tag: cand.tag,
        };
        break;
      }
    } catch {
      // Try relaxed config below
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
        selectedVideo = {
          config: check.config ?? fallbackConfig,
          muxer: cand.muxer,
          tag: cand.tag,
        };
        break;
      }
    } catch {
      // Continue trying next candidate
    }
  }

  if (!selectedVideo) return null;

  // Test 48kHz stereo AAC first (universal MP4 compatibility), then Opus in MP4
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
        selectedAudio = {
          config: check.config ?? cfg,
          muxer: cand.muxer,
          tag: cand.tag,
        };
        break;
      }
    } catch {
      // Continue trying next audio codec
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

/**
 * Decodes source audio Blob and renders the exact [clipStart, clipEnd] slice
 * as a clean 48kHz stereo AudioBuffer with 5ms anti-click boundary fades.
 */
async function decodeAndSliceAudio(
  audioBlob: Blob,
  clipStart: number,
  clipDuration: number,
): Promise<AudioBuffer> {
  const sampleRate = 48000;
  const arrayBuffer = await audioBlob.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const decodeCtx = new AudioCtx();

  let decoded: AudioBuffer;
  try {
    decoded = await decodeCtx.decodeAudioData(arrayBuffer.slice(0));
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
  source.start(0, clipStart, clipDuration);

  return offlineCtx.startRendering();
}

/**
 * Exports either the full song or a selected trimmed range [trimStart, trimEnd]
 * at the chosen quality (480p, 720p, 1080p, 2K) and frame rate (30/60 FPS).
 *
 * Uses crisp offline WebCodecs (H.264 High Profile + AAC/Opus + mp4-muxer) whenever supported
 * for zero-pixelation, faster-than-realtime MP4 rendering, and automatically falls back
 * to High-Profile / VP9 MediaRecorder on browsers without full WebCodecs support.
 */
export function startVideoExport(options: VideoExportOptions): VideoExportController {
  let isCancelled = false;
  let activeRecorder: MediaRecorder | null = null;
  let activeCanvasStream: MediaStream | null = null;
  let activeExportCanvas: HTMLCanvasElement | null = null;
  let activeVideoEncoder: VideoEncoder | null = null;
  let activeAudioEncoder: AudioEncoder | null = null;
  let activeVideoSampler: ExportVideoSampler | null = null;
  let rafId: number | null = null;
  let fallbackIntervalId: number | null = null;
  let cleanupListeners: (() => void) | null = null;

  const {
    canvas: previewCanvas,
    audioElement,
    audioBlob,
    ensureAudioGraphReady,
    aspectRatio,
    quality,
    fps,
    compression,
    trimStart,
    trimEnd,
    backgroundImage,
    backgroundVideoBlob,
    backgroundVideoDuration = 0,
    videoConfig = DEFAULT_VIDEO_BACKGROUND_CONFIG,
    backgroundConfig,
    originalCues,
    translationCues,
    originalStyle,
    translationStyle,
    positions,
    audioFileName,
    onProgress,
  } = options;

  const hasBackgroundVideo = Boolean(backgroundVideoBlob);
  const refDims = ASPECT_RATIOS[aspectRatio];
  const outDims = getExportDimensions(aspectRatio, quality);
  const motionLevel = getMotionLevel(backgroundConfig, hasBackgroundVideo);
  const targetVideoBitrate = getTargetVideoBitrate(quality, fps, compression, motionLevel);
  const targetAudioBitrate = getTargetAudioBitrate(quality, compression);

  const rawDuration = Number.isFinite(audioElement.duration) ? audioElement.duration : 0;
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

  /**
   * Studio Offline WebCodecs Path (Zero-pixelation High-Profile H.264/VP9 MP4 + AAC/Opus)
   */
  const runWebCodecsExport = async (plan: WebCodecsPlan, sourceBlob: Blob): Promise<void> => {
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

    const slicedAudio = await decodeAndSliceAudio(sourceBlob, clipStart, clipDuration);
    if (isCancelled) return;

    let videoSampler: ExportVideoSampler | null = null;
    if (backgroundVideoBlob) {
      videoSampler = new ExportVideoSampler(
        backgroundVideoBlob,
        backgroundVideoDuration,
        videoConfig,
        outDims,
        fps,
      );
      activeVideoSampler = videoSampler;
      await videoSampler.init(
        true,
        () => isCancelled,
        (fraction) => {
          onProgress(
            makeProgress('mp4', {
              status: 'preparing',
              percent: Math.min(8, Math.max(2, Math.round(2 + fraction * 6))),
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
        },
      );
      if (isCancelled) return;
    }

    const spectrumAnalyzer = backgroundConfig.showVisualizer
      ? new OfflineSpectrumAnalyzer(slicedAudio)
      : null;

    // Dedicated high-res export canvas (isolated from PreviewCanvas React re-renders)
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = outDims.width;
    exportCanvas.height = outDims.height;
    activeExportCanvas = exportCanvas;

    const exportCtx = exportCanvas.getContext('2d', { alpha: false });
    if (!exportCtx) {
      throw new Error('Could not initialize 2D export canvas context.');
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
      output: (chunk, meta) => {
        muxer.addVideoChunk(chunk, meta);
      },
      error: (err) => {
        encoderFailure = err instanceof Error ? err : new Error(String(err));
      },
    });
    activeVideoEncoder = videoEncoder;
    videoEncoder.configure(plan.videoConfig);

    const audioEncoder = new AudioEncoder({
      output: (chunk, meta) => {
        muxer.addAudioChunk(chunk, meta);
      },
      error: (err) => {
        encoderFailure = err instanceof Error ? err : new Error(String(err));
      },
    });
    activeAudioEncoder = audioEncoder;
    audioEncoder.configure(plan.audioConfig);

    // 1. Encode crisp sliced stereo audio track (48kHz planar float32 chunks)
    const totalSamples = slicedAudio.length;
    const ch0 = slicedAudio.getChannelData(0);
    const ch1 = slicedAudio.getChannelData(1);
    const audioChunkFrames = 3840; // 80ms @ 48kHz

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

    // 2. Render & encode every video frame deterministically (zero dropped frames, zero rate-control pixelation)
    const totalFrames = Math.max(1, Math.round(clipDuration * fps));
    const frameDurationUs = Math.round(1_000_000 / fps);
    // Adaptive GOP: 8s keyframes for static backgrounds (tiny file size), 4s for animated scenes (YouTube/Instagram spec)
    const keyFrameInterval = motionLevel === 'static' ? fps * 8 : fps * 4;
    let lastProgressEmitMs = 0;

    for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
      if (isCancelled) return;
      if (encoderFailure) throw encoderFailure;

      const relSec = frameIdx / fps;
      const songTime = Math.min(clipEnd, clipStart + relSec);
      const freqData = spectrumAnalyzer ? spectrumAnalyzer.getBinsAt(relSec) : null;
      const videoFrameData = videoSampler ? await videoSampler.getFrameAt(songTime) : null;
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
        positions,
        frequencyData: freqData,
      });

      // Mirror periodic frame onto PreviewCanvas so user sees visual render progress smoothly
      if (previewCtx && frameIdx % 3 === 0) {
        previewCtx.save();
        previewCtx.setTransform(1, 0, 0, 1, 0, 0);
        previewCtx.imageSmoothingEnabled = true;
        previewCtx.imageSmoothingQuality = 'high';
        previewCtx.drawImage(exportCanvas, 0, 0, previewCanvas.width, previewCanvas.height);
        previewCtx.restore();
      }

      const timestampUs = Math.round(relSec * 1_000_000);
      const videoFrame = new VideoFrame(exportCanvas, {
        timestamp: timestampUs,
        duration: frameDurationUs,
      });

      videoEncoder.encode(videoFrame, {
        keyFrame: frameIdx % keyFrameInterval === 0,
      });
      videoFrame.close();

      // Prevent GPU/encoder queue pressure & keep UI responsive
      while (videoEncoder.encodeQueueSize > 6) {
        if (isCancelled) return;
        if (encoderFailure) throw encoderFailure;
        await yieldToEventLoop();
      }

      const wallNow = performance.now();
      if (wallNow - lastProgressEmitMs >= 90 || frameIdx === totalFrames - 1) {
        lastProgressEmitMs = wallNow;
        const elapsedMs = wallNow - startWallMs;
        const fraction = (frameIdx + 1) / totalFrames;
        const basePercent = videoSampler ? 8 : 3;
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

  /**
   * Upgraded Real-Time MediaRecorder Fallback (High Profile H.264 / VP9, dedicated canvas, clean pacing)
   */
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
      const { analyser, mediaStreamDestination } = await ensureAudioGraphReady();
      const freqBuffer = new Uint8Array(analyser.frequencyBinCount);

      if (isCancelled) return;

      // Dedicated off-viewport canvas attached to DOM so captureStream never collides with React PreviewCanvas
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
      if (!exportCtx) {
        throw new Error('Could not acquire 2D canvas rendering context.');
      }

      const previewCtx = previewCanvas.getContext('2d');

      let rtVideoSampler: ExportVideoSampler | null = null;
      if (backgroundVideoBlob) {
        rtVideoSampler = new ExportVideoSampler(
          backgroundVideoBlob,
          backgroundVideoDuration,
          videoConfig,
          outDims,
          fps,
        );
        activeVideoSampler = rtVideoSampler;
        await rtVideoSampler.init(false, () => isCancelled);
        if (isCancelled) {
          audioElement.loop = wasLooping;
          cleanupResources();
          return;
        }
        // Pre-seek to opening frame cleanly before recording begins
        await rtVideoSampler.getFrameAt(clipStart);
      }

      audioElement.pause();
      audioElement.loop = false;
      await seekAudioTo(audioElement, clipStart);

      if (isCancelled) {
        audioElement.loop = wasLooping;
        cleanupResources();
        return;
      }

      const openingVideoFrame = rtVideoSampler
        ? syncVideoDecksToSongTime(
            rtVideoSampler.getPrimaryElement(),
            rtVideoSampler.getSecondaryElement(),
            clipStart,
            false,
            rtVideoSampler.getVideoDuration(),
            videoConfig,
          )
        : null;

      // Paint opening frame cleanly before starting recorder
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
        positions,
        frequencyData: freqBuffer,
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
          if (event.data && event.data.size > 0) {
            chunks.push(event.data);
          }
        };
        recorder.onerror = (event) => {
          reject(
            new Error(`Recording error: ${(event as ErrorEvent).message || 'MediaRecorder failed'}`),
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
        analyser.getByteFrequencyData(freqBuffer);
        const endVideoFrame = rtVideoSampler
          ? syncVideoDecksToSongTime(
              rtVideoSampler.getPrimaryElement(),
              rtVideoSampler.getSecondaryElement(),
              clipEnd,
              false,
              rtVideoSampler.getVideoDuration(),
              videoConfig,
            )
          : null;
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
          positions,
          frequencyData: freqBuffer,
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
        analyser.getByteFrequencyData(freqBuffer);

        const liveVideoFrame = rtVideoSampler
          ? syncVideoDecksToSongTime(
              rtVideoSampler.getPrimaryElement(),
              rtVideoSampler.getSecondaryElement(),
              clampedNow,
              !audioElement.paused && !audioElement.ended,
              rtVideoSampler.getVideoDuration(),
              videoConfig,
            )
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
          positions,
          frequencyData: freqBuffer,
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
          const clipElapsedSec = Math.max(0, clampedNow - clipStart);
          const ratio = Math.max(0, Math.min(1, clipElapsedSec / clipDuration));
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

      // Use 1000ms chunk cadence (avoids 250ms GOP fragmentation & macroblock spikes)
      recorder.start(1000);
      await audioElement.play();

      rafId = requestAnimationFrame(rafLoop);
      // Only fires if tab throttles rAF (>60ms gap) — prevents double-painting jitter
      fallbackIntervalId = window.setInterval(() => {
        if (performance.now() - lastPaintWallMs > 60) {
          paintFrame();
        }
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
          errorMessage: 'Please upload an audio track and select a valid clip range.',
        }),
      );
      return;
    }

    try {
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }

      // Try Studio WebCodecs offline engine first for crisp, zero-pixelation MP4 output
      if (audioBlob) {
        const plan = await negotiateWebCodecsPlan(
          outDims.width,
          outDims.height,
          fps,
          targetVideoBitrate,
          targetAudioBitrate,
        );
        if (plan) {
          try {
            await runWebCodecsExport(plan, audioBlob);
            return;
          } catch (webCodecsErr) {
            if (isCancelled) return;
            cleanupResources();
            console.warn('WebCodecs export unavailable, falling back to MediaRecorder:', webCodecsErr);
          }
        }
      }

      if (isCancelled) return;
      await runMediaRecorderExport();
    } catch (err) {
      cleanupResources();
      audioElement.pause();
      if (isCancelled) return;

      const message =
        err instanceof Error ? err.message : 'An unexpected error occurred during video export.';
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
