import type {
  AspectRatioKey,
  BackgroundConfig,
  ExportProgress,
  SubtitleCue,
  TrackPositions,
  TrackStyle,
} from '../types/studio';
import { ASPECT_RATIOS } from '../types/studio';
import { renderStudioFrame } from './canvasRenderer';

export interface VideoExportOptions {
  canvas: HTMLCanvasElement;
  audioElement: HTMLAudioElement;
  ensureAudioGraphReady: () => Promise<{
    analyser: AnalyserNode;
    mediaStreamDestination: MediaStreamAudioDestinationNode;
  }>;
  aspectRatio: AspectRatioKey;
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

function buildExportFileName(
  audioFileName: string,
  aspectRatio: AspectRatioKey,
  ext: 'mp4' | 'webm',
): string {
  const base = audioFileName
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const ratioTag = aspectRatio.replace(':', 'x');
  return `${base || 'lyric-video'}-${ratioTag}.${ext}`;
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

function seekAudioToZero(audio: HTMLAudioElement): Promise<void> {
  return new Promise((resolve) => {
    if (Math.abs(audio.currentTime) < 0.01) {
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
    audio.currentTime = 0;
    // Safety timeout in case seeked already fired synchronously
    setTimeout(finish, 400);
  });
}

/**
 * Exports the full synced lyric video from 00:00 to the end at 30 FPS by combining
 * canvas.captureStream(30) with Web Audio API's MediaStreamAudioDestinationNode inside MediaRecorder.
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
  const fileName = buildExportFileName(audioFileName, aspectRatio, format.ext);
  const dims = ASPECT_RATIOS[aspectRatio];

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

    onProgress({
      status: 'cancelled',
      percent: 0,
      currentTime: 0,
      totalDuration: Number.isFinite(audioElement.duration) ? audioElement.duration : 0,
      elapsedMs: 0,
      remainingMs: null,
      mimeType: format.mimeType,
      fileExtension: format.ext,
      downloadUrl: null,
      fileName,
      fileSizeBytes: null,
      errorMessage: null,
    });
  };

  const promise = (async () => {
    const totalDuration = audioElement.duration;
    if (!Number.isFinite(totalDuration) || totalDuration <= 0) {
      onProgress({
        status: 'error',
        percent: 0,
        currentTime: 0,
        totalDuration: 0,
        elapsedMs: 0,
        remainingMs: null,
        mimeType: format.mimeType,
        fileExtension: format.ext,
        downloadUrl: null,
        fileName,
        fileSizeBytes: null,
        errorMessage: 'Please upload or load an audio track before exporting.',
      });
      return;
    }

    onProgress({
      status: 'preparing',
      percent: 0,
      currentTime: 0,
      totalDuration,
      elapsedMs: 0,
      remainingMs: totalDuration * 1000,
      mimeType: format.mimeType,
      fileExtension: format.ext,
      downloadUrl: null,
      fileName,
      fileSizeBytes: null,
      errorMessage: null,
    });

    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Could not acquire 2D canvas rendering context.');
      }

      // Ensure fonts are fully loaded before capturing frames
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }

      const { analyser, mediaStreamDestination } = await ensureAudioGraphReady();
      const freqBuffer = new Uint8Array(analyser.frequencyBinCount);

      if (isCancelled) return;

      // Ensure canvas matches internal resolution and reset audio to 00:00
      if (canvas.width !== dims.width) canvas.width = dims.width;
      if (canvas.height !== dims.height) canvas.height = dims.height;

      const wasLooping = audioElement.loop;
      audioElement.pause();
      audioElement.loop = false;
      await seekAudioToZero(audioElement);

      if (isCancelled) {
        audioElement.loop = wasLooping;
        return;
      }

      // Paint initial frame at t = 0 so stream immediately has crisp video data
      renderStudioFrame({
        ctx,
        width: dims.width,
        height: dims.height,
        currentTime: 0,
        backgroundImage,
        backgroundConfig,
        originalCues,
        translationCues,
        originalStyle,
        translationStyle,
        positions,
        frequencyData: freqBuffer,
      });

      const canvasStream = canvas.captureStream(30);
      activeCanvasStream = canvasStream;

      const combinedStream = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...mediaStreamDestination.stream.getAudioTracks(),
      ]);

      const chunks: BlobPart[] = [];
      const recorderOptions: MediaRecorderOptions = {
        videoBitsPerSecond: 8_000_000,
        audioBitsPerSecond: 192_000,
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
          reject(new Error(`Recording error: ${(event as ErrorEvent).message || 'MediaRecorder failed'}`));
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

        onProgress({
          status: 'finalizing',
          percent: 99,
          currentTime: totalDuration,
          totalDuration,
          elapsedMs: performance.now() - startWallMs,
          remainingMs: 0,
          mimeType: recorder.mimeType || format.mimeType,
          fileExtension: format.ext,
          downloadUrl: null,
          fileName,
          fileSizeBytes: null,
          errorMessage: null,
        });

        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      };

      const handleEnded = () => {
        // Paint one final frame at exact totalDuration
        analyser.getByteFrequencyData(freqBuffer);
        renderStudioFrame({
          ctx,
          width: dims.width,
          height: dims.height,
          currentTime: totalDuration,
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

        const nowTime = Math.min(totalDuration, audioElement.currentTime);
        analyser.getByteFrequencyData(freqBuffer);

        renderStudioFrame({
          ctx,
          width: dims.width,
          height: dims.height,
          currentTime: nowTime,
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
          const ratio = Math.max(0, Math.min(1, nowTime / totalDuration));
          const remainingMs = Math.max(0, (totalDuration - nowTime) * 1000);

          onProgress({
            status: 'rendering',
            percent: Math.min(99, Math.round(ratio * 100)),
            currentTime: nowTime,
            totalDuration,
            elapsedMs,
            remainingMs,
            mimeType: recorder.mimeType || format.mimeType,
            fileExtension: format.ext,
            downloadUrl: null,
            fileName,
            fileSizeBytes: null,
            errorMessage: null,
          });
        }

        if (audioElement.ended || nowTime >= totalDuration - 0.02) {
          finishRecording();
        }
      };

      const rafLoop = () => {
        if (isCancelled || exportCompleted) return;
        paintFrame();
        rafId = requestAnimationFrame(rafLoop);
      };

      // Start recorder + audio playback synchronized from 00:00
      recorder.start(250);
      await audioElement.play();

      rafId = requestAnimationFrame(rafLoop);
      // 30 FPS fallback timer keeps frames updating even if tab temporarily loses rAF cadence
      fallbackIntervalId = window.setInterval(paintFrame, 33);

      const blob = await recordingFinished;
      if (isCancelled) return;

      const downloadUrl = URL.createObjectURL(blob);
      triggerFileDownload(downloadUrl, fileName);

      onProgress({
        status: 'completed',
        percent: 100,
        currentTime: totalDuration,
        totalDuration,
        elapsedMs: performance.now() - startWallMs,
        remainingMs: 0,
        mimeType: blob.type || format.mimeType,
        fileExtension: format.ext,
        downloadUrl,
        fileName,
        fileSizeBytes: blob.size,
        errorMessage: null,
      });
    } catch (err) {
      stopLoopsAndStreams();
      audioElement.pause();
      if (isCancelled) return;

      const message =
        err instanceof Error ? err.message : 'An unexpected error occurred during video export.';
      onProgress({
        status: 'error',
        percent: 0,
        currentTime: 0,
        totalDuration: Number.isFinite(audioElement.duration) ? audioElement.duration : 0,
        elapsedMs: 0,
        remainingMs: null,
        mimeType: format.mimeType,
        fileExtension: format.ext,
        downloadUrl: null,
        fileName,
        fileSizeBytes: null,
        errorMessage: message,
      });
    }
  })();

  return { cancel, promise };
}
