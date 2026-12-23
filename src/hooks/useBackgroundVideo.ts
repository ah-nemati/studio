import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { VideoSource, VideoTailRepeatMode } from '../types/studio';
import type { BackgroundVideoFrame } from '../utils/canvasRenderer';
import {
  resolveSequencePlaybackSample,
  type VideoSequenceLayout,
} from '../utils/videoTimeline';

const VIDEO_LOAD_ERROR =
  'این فرمت یا کدک ویدیو در مرورگر پشتیبانی نمی‌شود. لطفاً فایل MP4 (H.264) یا WebM امتحان کنید.';

function keepDeckSynced(
  video: HTMLVideoElement,
  targetTime: number,
  shouldPlay: boolean,
  playbackRate: number,
  seekThreshold = 0.025,
  driftThreshold = 0.16,
): void {
  if (!video.muted) video.muted = true;
  if (!video.playsInline) video.playsInline = true;

  if (Math.abs(video.playbackRate - playbackRate) > 0.01) {
    try {
      video.playbackRate = playbackRate;
    } catch {
      // Ignore browser rate clamping
    }
  }

  if (shouldPlay) {
    if (!video.seeking && Math.abs(video.currentTime - targetTime) > driftThreshold) {
      try {
        video.currentTime = targetTime;
      } catch {
        // Ignore seek error before metadata
      }
    }
    if (video.paused || video.ended) {
      video.play().catch(() => {
        // Ignore autoplay abort during fast scrubbing
      });
    }
  } else {
    if (!video.paused) {
      video.pause();
    }
    if (!video.seeking && Math.abs(video.currentTime - targetTime) > seekThreshold) {
      try {
        video.currentTime = targetTime;
      } catch {
        // Ignore seek error before metadata
      }
    }
  }
}

function probeVideoFile(
  url: string,
  timeoutMs = 6000,
): Promise<{ duration: number; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const probe = document.createElement('video');
    probe.muted = true;
    probe.playsInline = true;
    probe.preload = 'metadata';

    let settled = false;
    const cleanup = () => {
      window.clearTimeout(timer);
      probe.removeEventListener('loadedmetadata', onMeta);
      probe.removeEventListener('error', onError);
      probe.pause();
      probe.removeAttribute('src');
      probe.load();
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('زمان خواندن مشخصات ویدیو به پایان رسید.'));
    }, timeoutMs);

    const onMeta = () => {
      if (settled) return;
      const dur = Number.isFinite(probe.duration) ? probe.duration : 0;
      if (dur <= 0) {
        settled = true;
        cleanup();
        reject(new Error(VIDEO_LOAD_ERROR));
        return;
      }
      settled = true;
      const w = probe.videoWidth;
      const h = probe.videoHeight;
      cleanup();
      resolve({ duration: dur, width: w, height: h });
    };

    const onError = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(VIDEO_LOAD_ERROR));
    };

    probe.addEventListener('loadedmetadata', onMeta);
    probe.addEventListener('error', onError);
    probe.src = url;
    probe.load();
  });
}

async function extractVideoThumbnails(
  url: string,
  duration: number,
  count = 6,
): Promise<string[]> {
  if (!Number.isFinite(duration) || duration <= 0.1) return [];
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  const seekTo = (time: number): Promise<void> =>
    new Promise((resolve) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        video.removeEventListener('seeked', onSeek);
        resolve();
      }, 900);
      const onSeek = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve();
      };
      video.addEventListener('seeked', onSeek, { once: true });
      try {
        video.currentTime = Math.max(0, Math.min(Math.max(0, duration - 0.05), time));
      } catch {
        settled = true;
        window.clearTimeout(timer);
        resolve();
      }
    });

  const thumbs: string[] = [];
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 54;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return [];

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('thumb-timeout')), 3500);
      video.addEventListener(
        'loadeddata',
        () => {
          window.clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
      video.addEventListener(
        'error',
        () => {
          window.clearTimeout(timer);
          reject(new Error('thumb-error'));
        },
        { once: true },
      );
      video.src = url;
      video.load();
    });

    const vw = video.videoWidth || 16;
    const vh = video.videoHeight || 9;
    const scale = Math.max(canvas.width / vw, canvas.height / vh);
    const dw = vw * scale;
    const dh = vh * scale;
    const dx = (canvas.width - dw) / 2;
    const dy = (canvas.height - dh) / 2;

    for (let i = 0; i < count; i++) {
      const frac = count > 1 ? i / (count - 1) : 0;
      const t = Math.min(Math.max(0, duration - 0.06), frac * Math.max(0, duration - 0.06));
      await seekTo(t);
      if (video.readyState >= 2) {
        ctx.drawImage(video, dx, dy, dw, dh);
        thumbs.push(canvas.toDataURL('image/jpeg', 0.62));
      }
    }
  } catch {
    return [];
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    canvas.width = 0;
    canvas.height = 0;
  }

  return thumbs;
}

let sourceCounter = 1;

export interface BackgroundVideoEngine {
  primaryVideoRef: React.RefObject<HTMLVideoElement | null>;
  secondaryVideoRef: React.RefObject<HTMLVideoElement | null>;
  sources: VideoSource[];
  sourceDurations: Record<string, number>;
  error: string | null;
  frameRevision: number;
  addVideoFile: (file: File) => Promise<VideoSource | null>;
  removeSource: (sourceId: string) => void;
  clearAllSources: () => void;
  pause: () => void;
  syncSequenceToSongTime: (
    songTime: number,
    isPlaying: boolean,
    layout: VideoSequenceLayout,
    tailRepeat: VideoTailRepeatMode,
  ) => BackgroundVideoFrame | null;
}

export function useBackgroundVideo(): BackgroundVideoEngine {
  const primaryVideoRef = useRef<HTMLVideoElement | null>(null);
  const secondaryVideoRef = useRef<HTMLVideoElement | null>(null);
  const isSongPlayingRef = useRef(false);
  const deckSourceRef = useRef<{ primary: string | null; secondary: string | null }>({
    primary: null,
    secondary: null,
  });

  const [sources, setSources] = useState<VideoSource[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [frameRevision, setFrameRevision] = useState(0);

  const sourcesRef = useRef<VideoSource[]>([]);
  sourcesRef.current = sources;

  const sourceDurations = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of sources) {
      map[s.id] = s.duration;
    }
    return map;
  }, [sources]);

  useEffect(() => {
    const primary = primaryVideoRef.current;
    const secondary = secondaryVideoRef.current;
    if (!primary) return;

    const bumpIfPaused = () => {
      if (!isSongPlayingRef.current) {
        setFrameRevision((prev) => prev + 1);
      }
    };

    const bumpAlways = () => {
      setFrameRevision((prev) => prev + 1);
    };

    primary.addEventListener('loadeddata', bumpAlways);
    primary.addEventListener('seeked', bumpIfPaused);
    if (secondary) {
      secondary.addEventListener('loadeddata', bumpIfPaused);
      secondary.addEventListener('seeked', bumpIfPaused);
    }

    return () => {
      primary.removeEventListener('loadeddata', bumpAlways);
      primary.removeEventListener('seeked', bumpIfPaused);
      if (secondary) {
        secondary.removeEventListener('loadeddata', bumpIfPaused);
        secondary.removeEventListener('seeked', bumpIfPaused);
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      for (const s of sourcesRef.current) {
        URL.revokeObjectURL(s.url);
      }
    };
  }, []);

  const ensureDeckSrc = useCallback(
    (deckKey: 'primary' | 'secondary', el: HTMLVideoElement, source: VideoSource) => {
      if (deckSourceRef.current[deckKey] === source.id && el.src === source.url) {
        return;
      }
      el.pause();
      el.muted = true;
      el.playsInline = true;
      el.src = source.url;
      el.load();
      deckSourceRef.current[deckKey] = source.id;
    },
    [],
  );

  const addVideoFile = useCallback(async (file: File): Promise<VideoSource | null> => {
    setError(null);
    const url = URL.createObjectURL(file);
    try {
      const meta = await probeVideoFile(url);
      sourceCounter += 1;
      const newSource: VideoSource = {
        id: `vsrc-${Date.now().toString(36)}-${sourceCounter}`,
        blob: file,
        url,
        duration: meta.duration,
        info: {
          name: file.name,
          size: file.size,
          width: meta.width,
          height: meta.height,
          duration: meta.duration,
          isDemo: false,
        },
      };

      setSources((prev) => [...prev, newSource]);

      // Extract real filmstrip thumbnails asynchronously without blocking video readiness
      void extractVideoThumbnails(url, meta.duration, 6).then((thumbs) => {
        if (thumbs.length === 0) return;
        setSources((prev) =>
          prev.map((s) => (s.id === newSource.id ? { ...s, thumbnails: thumbs } : s)),
        );
      });

      // Preload primary deck immediately if it is currently empty
      const primary = primaryVideoRef.current;
      if (primary && !deckSourceRef.current.primary) {
        primary.muted = true;
        primary.playsInline = true;
        primary.src = url;
        primary.load();
        deckSourceRef.current.primary = newSource.id;
      }

      return newSource;
    } catch (err) {
      URL.revokeObjectURL(url);
      setError(err instanceof Error ? err.message : VIDEO_LOAD_ERROR);
      return null;
    }
  }, []);

  const removeSource = useCallback((sourceId: string) => {
    setSources((prev) => {
      const target = prev.find((s) => s.id === sourceId);
      if (target) {
        URL.revokeObjectURL(target.url);
      }
      return prev.filter((s) => s.id !== sourceId);
    });

    if (deckSourceRef.current.primary === sourceId && primaryVideoRef.current) {
      primaryVideoRef.current.pause();
      primaryVideoRef.current.removeAttribute('src');
      primaryVideoRef.current.load();
      deckSourceRef.current.primary = null;
    }
    if (deckSourceRef.current.secondary === sourceId && secondaryVideoRef.current) {
      secondaryVideoRef.current.pause();
      secondaryVideoRef.current.removeAttribute('src');
      secondaryVideoRef.current.load();
      deckSourceRef.current.secondary = null;
    }
    setFrameRevision((prev) => prev + 1);
  }, []);

  const clearAllSources = useCallback(() => {
    for (const s of sourcesRef.current) {
      URL.revokeObjectURL(s.url);
    }
    if (primaryVideoRef.current) {
      primaryVideoRef.current.pause();
      primaryVideoRef.current.removeAttribute('src');
      primaryVideoRef.current.load();
    }
    if (secondaryVideoRef.current) {
      secondaryVideoRef.current.pause();
      secondaryVideoRef.current.removeAttribute('src');
      secondaryVideoRef.current.load();
    }
    deckSourceRef.current = { primary: null, secondary: null };
    setSources([]);
    setError(null);
    setFrameRevision((prev) => prev + 1);
  }, []);

  const pause = useCallback(() => {
    isSongPlayingRef.current = false;
    primaryVideoRef.current?.pause();
    secondaryVideoRef.current?.pause();
  }, []);

  const syncSequenceToSongTime = useCallback(
    (
      songTime: number,
      isPlaying: boolean,
      layout: VideoSequenceLayout,
      tailRepeat: VideoTailRepeatMode,
    ): BackgroundVideoFrame | null => {
      isSongPlayingRef.current = isPlaying;
      const primaryEl = primaryVideoRef.current;
      const secondaryEl = secondaryVideoRef.current;
      if (!primaryEl || layout.items.length === 0) return null;

      const sample = resolveSequencePlaybackSample(songTime, layout, tailRepeat);
      if (!sample) return null;

      const primarySource = sourcesRef.current.find((s) => s.id === sample.primary.sourceId);
      if (!primarySource) return null;

      // Alternate decks by clip index parity during crossfades so clips hand off smoothly
      const primaryOnA = sample.primary.clipIndex % 2 === 0;
      const pEl = primaryOnA ? primaryEl : secondaryEl ?? primaryEl;
      const sEl = primaryOnA ? secondaryEl : primaryEl;
      const pKey = primaryOnA ? 'primary' : 'secondary';
      const sKey = primaryOnA ? 'secondary' : 'primary';

      ensureDeckSrc(pKey, pEl, primarySource);

      const pPlayForward =
        isPlaying && !sample.isBeforeStart && !sample.isEndedHold && sample.primary.direction === 'forward';
      const pSeekThreshold = isPlaying && sample.primary.direction === 'reverse' ? 0.018 : 0.025;
      keepDeckSynced(pEl, sample.primary.sourceTime, pPlayForward, sample.primary.playbackRate, pSeekThreshold, 0.18);

      if (sample.secondary && sEl && sEl !== pEl) {
        const secSource = sourcesRef.current.find((s) => s.id === sample.secondary?.sourceId);
        if (secSource) {
          ensureDeckSrc(sKey, sEl, secSource);
          const sPlayForward =
            isPlaying && !sample.isBeforeStart && !sample.isEndedHold && sample.secondary.direction === 'forward';
          const sSeekThreshold = isPlaying && sample.secondary.direction === 'reverse' ? 0.018 : 0.025;
          keepDeckSynced(
            sEl,
            sample.secondary.sourceTime,
            sPlayForward,
            sample.secondary.playbackRate,
            sSeekThreshold,
            0.18,
          );

          const pReady = pEl.readyState >= 2 && pEl.videoWidth > 0;
          const sReady = sEl.readyState >= 2 && sEl.videoWidth > 0;
          if (pReady && sReady) {
            return { primary: pEl, secondary: sEl, blendAlpha: sample.blendAlpha };
          }
          if (sReady) return { primary: sEl };
          if (pReady) return { primary: pEl };
          return null;
        }
      } else if (sEl && sEl !== pEl && !sEl.paused) {
        sEl.pause();
      }

      if (pEl.readyState >= 2 && pEl.videoWidth > 0) {
        return { primary: pEl };
      }
      if (sEl && sEl !== pEl && sEl.readyState >= 2 && sEl.videoWidth > 0) {
        return { primary: sEl };
      }
      return null;
    },
    [ensureDeckSrc],
  );

  return {
    primaryVideoRef,
    secondaryVideoRef,
    sources,
    sourceDurations,
    error,
    frameRevision,
    addVideoFile,
    removeSource,
    clearAllSources,
    pause,
    syncSequenceToSongTime,
  };
}
