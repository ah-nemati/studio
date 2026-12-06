import type {
  AspectRatioKey,
  BackgroundConfig,
  ExportFps,
  ExportProgress,
  ExportQualityKey,
  SubtitleCue,
  TrackPositions,
  TrackStyle,
} from '../types/studio';
import {
  ASPECT_RATIOS,
  EXPORT_QUALITIES,
  getExportDimensions,
} from '../types/studio';
import { renderStudioFrame } from './canvasRenderer';

export interface VideoExportOptions {
  canvas: HTMLCanvasElement;
  audioElement: HTMLAudioElement;
  ensureAudioGraphReady: () => Promise<{
    analyser: AnalyserNode;
    mediaStreamDestination: MediaStreamAudioDestinationNode;
  }>;
  aspectRatio: AspectRatioKey;
  quality: ExportQualityKey;
  fps: ExportFps;
  /** Trim start in seconds (defaults to 0) */
  trimStart: number;
  /** Trim end in seconds (defaults to audio duration) */
  trimEnd: number;
  backgroundImage: HTMLImageElement | null;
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

const MIME_CANDIDATES: { mimeType: string; ext: 'mp4' | 'webm' }[] = [
  { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
  { mimeType: 'video/mp4;codecs=avc1,mp4a', ext: 'mp4' },
  { mimeType: 'video/mp4', ext: 'mp4' },
  { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
  { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
  { mimeType: 'video/webm', ext: 'webm' },
];

export function selectSupportedRecorderFormat(): {
  mimeType: string;
  ext: 'mp4' | 'webm';
} {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('MediaRecorder API is not supported in this browser.');
  }

  for (const candidate of MIME_CANDIDATES) {
    if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
      return candidate;
    }
  }

  return { mimeType: 'video/webm', ext: 'webm' };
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

/**
 * Exports either the full song or a selected trimmed range [trimStart, trimEnd]
 * at the chosen quality (480p, 720p, 1080p, 2K) and frame rate (30/60 FPS) by
 * combining canvas.captureStream(fps) with Web Audio API's MediaStreamAudioDestinationNode.
 */
export function startVideoExport(options: VideoExportOptions): VideoExportController {
  let isCancelled = false;
  let activeRecorder: MediaRecorder | null = null;
  let activeCanvasStream: MediaStream | null = null;
  let rafId: number | null = null;
  let fallbackIntervalId: number | null = null;
  let cleanupListeners: (() => void) | null = null;

  const {
    canvas,
    audioElement,
    ensureAudioGraphReady,
    aspectRatio,
    quality,
    fps,
    trimStart,
    trimEnd,
    backgroundImage,
    backgroundConfig,
    originalCues,
    translationCues,
    originalStyle,
    translationStyle,
    positions,
    audioFileName,
    onProgress,
  } = options;

  const format = selectSupportedRecorderFormat();
  const refDims = ASPECT_RATIOS[aspectRatio];
  const outDims = getExportDimensions(aspectRatio, quality);
  const qualityCfg = EXPORT_QUALITIES[quality];

  const rawDuration = Number.isFinite(audioElement.duration) ? audioElement.duration : 0;
  const clipStart = Math.max(0, Math.min(Math.max(0, rawDuration - 0.5), trimStart));
  const clipEnd = Math.max(
    Math.min(rawDuration, clipStart + 0.5),
    Math.min(rawDuration, trimEnd > 0 ? trimEnd : rawDuration),
  );
  const clipDuration = Math.max(0, clipEnd - clipStart);
  const isTrimmed = clipStart > 0.05 || (rawDuration > 0 && rawDuration - clipEnd > 0.05);

  const fileName = buildExportFileName(
    audioFileName,
    aspectRatio,
    quality,
    format.ext,
    isTrimmed,
    clipStart,
    clipEnd,
  );

  const restoreCanvasResolution = () => {
    if (canvas.width !== refDims.width) canvas.width = refDims.width;
    if (canvas.height !== refDims.height) canvas.height = refDims.height;
  };

  const stopLoopsAndStreams = () => {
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
  };

  const makeProgress = (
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
    fileExtension: format.ext,
    fileName,
  });

  const cancel = () => {
    if (isCancelled) return;
    isCancelled = true;
    stopLoopsAndStreams();
    audioElement.pause();

    if (activeRecorder && activeRecorder.state !== 'inactive') {
      try {
        activeRecorder.stop();
      } catch {
        // Ignore already-stopped recorder errors
      }
    }

    restoreCanvasResolution();

    onProgress(
      makeProgress({
        status: 'cancelled',
        percent: 0,
        currentTime: clipStart,
        totalDuration: clipDuration,
        elapsedMs: 0,
        remainingMs: null,
        mimeType: format.mimeType,
        downloadUrl: null,
        fileSizeBytes: null,
        errorMessage: null,
      }),
    );
  };

  const promise = (async () => {
    if (!Number.isFinite(rawDuration) || rawDuration <= 0 || clipDuration < 0.25) {
      onProgress(
        makeProgress({
          status: 'error',
          percent: 0,
          currentTime: 0,
          totalDuration: 0,
          elapsedMs: 0,
          remainingMs: null,
          mimeType: format.mimeType,
          downloadUrl: null,
          fileSizeBytes: null,
          errorMessage: 'Please upload an audio track and select a valid clip range.',
        }),
      );
      return;
    }

    onProgress(
      makeProgress({
        status: 'preparing',
        percent: 0,
        currentTime: clipStart,
        totalDuration: clipDuration,
        elapsedMs: 0,
        remainingMs: clipDuration * 1000,
        mimeType: format.mimeType,
        downloadUrl: null,
        fileSizeBytes: null,
        errorMessage: null,
      }),
    );

    const wasLooping = audioElement.loop;

    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Could not acquire 2D canvas rendering context.');
      }

      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }

      const { analyser, mediaStreamDestination } = await ensureAudioGraphReady();
      const freqBuffer = new Uint8Array(analyser.frequencyBinCount);

      if (isCancelled) return;

      // Set canvas backing store to the exact target export resolution (e.g. 480p / 720p / 1080p / 2K)
      canvas.width = outDims.width;
      canvas.height = outDims.height;

      audioElement.pause();
      audioElement.loop = false;
      await seekAudioTo(audioElement, clipStart);

      if (isCancelled) {
        audioElement.loop = wasLooping;
        restoreCanvasResolution();
        return;
      }

      // Paint crisp opening frame at exact clipStart before stream capture starts
      renderStudioFrame({
        ctx,
        width: refDims.width,
        height: refDims.height,
        currentTime: clipStart,
        backgroundImage,
        backgroundConfig,
        originalCues,
        translationCues,
        originalStyle,
        translationStyle,
        positions,
        frequencyData: freqBuffer,
      });

      const canvasStream = canvas.captureStream(fps);
      activeCanvasStream = canvasStream;

      const combinedStream = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...mediaStreamDestination.stream.getAudioTracks(),
      ]);

      const chunks: BlobPart[] = [];
      const fpsBoost = fps === 60 ? 1.35 : 1;
      const recorderOptions: MediaRecorderOptions = {
        videoBitsPerSecond: Math.round(qualityCfg.videoBitsPerSecond * fpsBoost),
        audioBitsPerSecond: qualityCfg.audioBitsPerSecond,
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
        stopLoopsAndStreams();
        audioElement.pause();
        audioElement.loop = wasLooping;

        onProgress(
          makeProgress({
            status: 'finalizing',
            percent: 99,
            currentTime: clipEnd,
            totalDuration: clipDuration,
            elapsedMs: performance.now() - startWallMs,
            remainingMs: 0,
            mimeType: recorder.mimeType || format.mimeType,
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
        renderStudioFrame({
          ctx,
          width: refDims.width,
          height: refDims.height,
          currentTime: clipEnd,
          backgroundImage,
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

      const paintFrame = () => {
        if (isCancelled || exportCompleted) return;

        const rawNow = audioElement.currentTime;
        const clampedNow = Math.max(clipStart, Math.min(clipEnd, rawNow));
        analyser.getByteFrequencyData(freqBuffer);

        renderStudioFrame({
          ctx,
          width: refDims.width,
          height: refDims.height,
          currentTime: clampedNow,
          backgroundImage,
          backgroundConfig,
          originalCues,
          translationCues,
          originalStyle,
          translationStyle,
          positions,
          frequencyData: freqBuffer,
        });

        const wallNow = performance.now();
        if (wallNow - lastProgressEmitMs >= 100) {
          lastProgressEmitMs = wallNow;
          const elapsedMs = wallNow - startWallMs;
          const clipElapsedSec = Math.max(0, clampedNow - clipStart);
          const ratio = Math.max(0, Math.min(1, clipElapsedSec / clipDuration));
          const remainingMs = Math.max(0, (clipEnd - clampedNow) * 1000);

          onProgress(
            makeProgress({
              status: 'rendering',
              percent: Math.min(99, Math.round(ratio * 100)),
              currentTime: clampedNow,
              totalDuration: clipDuration,
              elapsedMs,
              remainingMs,
              mimeType: recorder.mimeType || format.mimeType,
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

      recorder.start(250);
      await audioElement.play();

      rafId = requestAnimationFrame(rafLoop);
      fallbackIntervalId = window.setInterval(paintFrame, Math.round(1000 / fps));

      const blob = await recordingFinished;
      restoreCanvasResolution();
      if (isCancelled) return;

      const downloadUrl = URL.createObjectURL(blob);
      triggerFileDownload(downloadUrl, fileName);

      onProgress(
        makeProgress({
          status: 'completed',
          percent: 100,
          currentTime: clipEnd,
          totalDuration: clipDuration,
          elapsedMs: performance.now() - startWallMs,
          remainingMs: 0,
          mimeType: blob.type || format.mimeType,
          downloadUrl,
          fileSizeBytes: blob.size,
          errorMessage: null,
        }),
      );
    } catch (err) {
      stopLoopsAndStreams();
      audioElement.pause();
      audioElement.loop = wasLooping;
      restoreCanvasResolution();
      if (isCancelled) return;

      const message =
        err instanceof Error ? err.message : 'An unexpected error occurred during video export.';
      onProgress(
        makeProgress({
          status: 'error',
          percent: 0,
          currentTime: clipStart,
          totalDuration: clipDuration,
          elapsedMs: 0,
          remainingMs: null,
          mimeType: format.mimeType,
          downloadUrl: null,
          fileSizeBytes: null,
          errorMessage: message,
        }),
      );
    }
  })();

  return { cancel, promise };
}
