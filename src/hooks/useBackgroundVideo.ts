import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  computeMatchedOutputDimensions,
  FULLSCREEN_OUTPUT,
  type VideoSource,
  type VideoTailRepeatMode,
} from '../types/studio';
import {
  convertAnimatedTrackToMp4,
  decodeAnimatedMedia,
  disposeAnimatedTrack,
  sampleAnimatedFrame,
} from '../utils/animatedMedia';
import type { BackgroundVideoFrame } from '../utils/canvasRenderer';
import {
  isAnimatedCandidateFile,
  isAnimatedWebpFile,
  isVideoContainerFile,
} from '../utils/mediaFormats';
import {
  resolveSequencePlaybackSample,
  type VideoSequenceLayout,
} from '../utils/videoTimeline';

const VIDEO_LOAD_ERROR =
  'مرورگر قادر به پخش کدک این فایل نیست. لطفاً فرمت‌های MP4، WebM، MOV، MKV یا GIF استفاده کنید.';

function keepDeckSynced(
  video: HTMLVideoElement,
  targetTime: number,
  shouldPlay: boolean,
  playbackRate: number,
  seekThreshold = 0.025,
  driftThreshold = 1.1,
  shouldMute = true,
): void {
  if (video.muted !== shouldMute) video.muted = shouldMute;
  if (!video.playsInline) video.playsInline = true;

  if (shouldPlay) {
    const drift = targetTime - video.currentTime; // + means video is behind target
    const absDrift = Math.abs(drift);

    // Only hard-seek on large jumps (scrubbing/clip jump); for small drift gently nudge
    // playbackRate so single-keyframe H.264 videos never enter a seek-thrashing jump loop.
    if (!video.seeking && absDrift > driftThreshold) {
      try {
        video.currentTime = targetTime;
      } catch {
        // Ignore seek error before metadata
      }
    }

    const desiredRate =
      absDrift > 0.12 && absDrift <= driftThreshold
        ? Math.max(0.25, Math.min(2.5, playbackRate * (drift > 0 ? 1.06 : 0.94)))
        : playbackRate;

    if (Math.abs(video.playbackRate - desiredRate) > 0.01) {
      try {
        video.playbackRate = desiredRate;
      } catch {
        // Ignore browser rate clamping
      }
    }

    if (video.paused || video.ended) {
      video.play().catch(() => {
        // Ignore autoplay abort during fast scrubbing
      });
    }
  } else {
    if (Math.abs(video.playbackRate - playbackRate) > 0.01) {
      try {
        video.playbackRate = playbackRate;
      } catch {
        // Ignore browser rate clamping
      }
    }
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
  timeoutMs = 7000,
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
      reject(new Error('زمان خواندن مشخصات فایل ویدیو به پایان رسید.'));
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
  convertSourceToMp4: (
    sourceId: string,
    onProgress?: (percent: number) => void,
  ) => Promise<void>;
  pause: () => void;
  syncSequenceToSongTime: (
    songTime: number,
    isPlaying: boolean,
    layout: VideoSequenceLayout,
    tailRepeat: VideoTailRepeatMode,
    muteVideoAudio?: boolean,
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
    const bumpAlways = () => setFrameRevision((prev) => prev + 1);

    primary.addEventListener('loadeddata', bumpAlways);
    primary.addEventListener('seeked', bumpIfPaused);
    if (secondary) {
      secondary.addEventListener('loadeddata', bumpAlways);
      secondary.addEventListener('seeked', bumpIfPaused);
    }

    return () => {
      primary.removeEventListener('loadeddata', bumpAlways);
      primary.removeEventListener('seeked', bumpIfPaused);
      if (secondary) {
        secondary.removeEventListener('loadeddata', bumpAlways);
        secondary.removeEventListener('seeked', bumpIfPaused);
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      for (const s of sourcesRef.current) {
        URL.revokeObjectURL(s.url);
        disposeAnimatedTrack(s.animatedTrack);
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

    const isAnimated = isAnimatedCandidateFile(file) || (await isAnimatedWebpFile(file));
    if (!isAnimated && !isVideoContainerFile(file)) {
      setError('فقط فایل ویدیو (MP4, MOV, WebM, MKV...) یا GIF مجاز است.');
      return null;
    }

    // Handle animated GIF, APNG, and animated WebP natively -> works on timeline + converts to MP4!
    if (isAnimated) {
      try {
        const track = await decodeAnimatedMedia(file);
        if (!track) {
          setError('این فایل GIF/تصویر متحرک قابل خواندن نیست یا تنها یک فریم دارد.');
          return null;
        }
        const url = URL.createObjectURL(file);
        sourceCounter += 1;
        const newSource: VideoSource = {
          id: `gsrc-${Date.now().toString(36)}-${sourceCounter}`,
          blob: file,
          url,
          duration: track.totalDuration,
          mediaKind: 'gif',
          animatedTrack: track,
          thumbnails: track.thumbnails,
          info: {
            name: file.name,
            size: file.size,
            width: track.width,
            height: track.height,
            duration: track.totalDuration,
            isDemo: false,
          },
        };
        setSources((prev) => [...prev, newSource]);
        setFrameRevision((prev) => prev + 1);
        return newSource;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'خطا در خواندن فایل GIF.');
        return null;
      }
    }

    // Standard video container (MP4, WebM, MOV, MKV, AVI, OGV, 3GP, ...)
    const url = URL.createObjectURL(file);
    try {
      const meta = await probeVideoFile(url);
      sourceCounter += 1;
      const newSource: VideoSource = {
        id: `vsrc-${Date.now().toString(36)}-${sourceCounter}`,
        blob: file,
        url,
        duration: meta.duration,
        mediaKind: 'video',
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

      void extractVideoThumbnails(url, meta.duration, 6).then((thumbs) => {
        if (thumbs.length === 0) return;
        setSources((prev) =>
          prev.map((s) => (s.id === newSource.id ? { ...s, thumbnails: thumbs } : s)),
        );
      });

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
        disposeAnimatedTrack(target.animatedTrack);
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
      disposeAnimatedTrack(s.animatedTrack);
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

  const convertSourceToMp4 = useCallback(
    async (sourceId: string, onProgress?: (percent: number) => void): Promise<void> => {
      const src = sourcesRef.current.find((s) => s.id === sourceId);
      if (!src || !src.animatedTrack) return;

      const matched = computeMatchedOutputDimensions(
        src.animatedTrack.width,
        src.animatedTrack.height,
      );
      const { blob, ext } = await convertAnimatedTrackToMp4(
        src.animatedTrack,
        matched.width,
        matched.height,
        FULLSCREEN_OUTPUT.fps,
        onProgress,
      );

      const baseName = src.info.name.replace(/\.[^.]+$/, '') || 'converted';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${baseName}-fullscreen.${ext}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    },
    [],
  );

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
      muteVideoAudio = true,
    ): BackgroundVideoFrame | null => {
      isSongPlayingRef.current = isPlaying;
      const primaryEl = primaryVideoRef.current;
      const secondaryEl = secondaryVideoRef.current;
      if (layout.items.length === 0) return null;

      const sample = resolveSequencePlaybackSample(songTime, layout, tailRepeat);
      if (!sample) return null;

      const resolveOne = (
        clipSample: typeof sample.primary,
        deckKey: 'primary' | 'secondary',
        el: HTMLVideoElement | null,
        muteThisDeck: boolean,
      ): { source: HTMLVideoElement | ImageBitmap; width?: number; height?: number } | null => {
        const src = sourcesRef.current.find((s) => s.id === clipSample.sourceId);
        if (!src) return null;

        if (src.animatedTrack) {
          if (el && !el.paused) el.pause();
          const bmp = sampleAnimatedFrame(src.animatedTrack, clipSample.sourceTime);
          return bmp ? { source: bmp, width: bmp.width, height: bmp.height } : null;
        }

        if (!el) return null;
        ensureDeckSrc(deckKey, el, src);
        const playFwd =
          isPlaying && !sample.isBeforeStart && !sample.isEndedHold && clipSample.direction === 'forward';
        const seekThreshold = isPlaying && clipSample.direction === 'reverse' ? 0.08 : 0.025;
        keepDeckSynced(
          el,
          clipSample.sourceTime,
          playFwd,
          clipSample.playbackRate,
          seekThreshold,
          1.1,
          muteThisDeck,
        );
        return el.readyState >= 2 && el.videoWidth > 0 ? { source: el } : null;
      };

      const primaryCycle = sample.isLoopWrap ? Math.max(0, sample.cycleIndex - 1) : sample.cycleIndex;
      const primaryOnA = (sample.primary.clipIndex + primaryCycle) % 2 === 0;
      const pEl = primaryOnA ? primaryEl : secondaryEl ?? primaryEl;
      const sEl = primaryOnA ? secondaryEl : primaryEl;
      const pKey = primaryOnA ? 'primary' : 'secondary';
      const sKey = primaryOnA ? 'secondary' : 'primary';

      const primaryRes = resolveOne(sample.primary, pKey, pEl, muteVideoAudio);

      if (sample.secondary) {
        const secondaryRes = resolveOne(sample.secondary, sKey, sEl !== pEl ? sEl : null, true);
        if (primaryRes && secondaryRes) {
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
        if (secondaryRes) {
          return {
            primary: secondaryRes.source,
            primaryWidth: secondaryRes.width,
            primaryHeight: secondaryRes.height,
          };
        }
      } else if (sEl && sEl !== pEl) {
        // Pre-seek the idle deck to the incoming clip/loop start ~1.2s ahead so transitions never stutter
        const activeItem = layout.items[sample.primary.clipIndex];
        let upcomingSourceId: string | null = null;
        let upcomingTime = 0;

        if (activeItem && !sample.isBeforeStart) {
          const nextItem = layout.items[sample.primary.clipIndex + 1];
          if (nextItem) {
            const timeUntilNext = nextItem.timelineStart - songTime;
            if (timeUntilNext > 0 && timeUntilNext <= 1.2) {
              upcomingSourceId = nextItem.clip.sourceId;
              upcomingTime =
                nextItem.clip.direction === 'forward' ? nextItem.clipStart : nextItem.clipEnd;
            }
          } else if (tailRepeat === 'loop' && layout.sequenceDuration > 0.5) {
            const firstItem = layout.items[0];
            const remainingInCycle =
              activeItem.clip.direction === 'forward'
                ? (activeItem.clipEnd - sample.primary.sourceTime) / activeItem.playbackRate
                : (sample.primary.sourceTime - activeItem.clipStart) / activeItem.playbackRate;
            if (firstItem && remainingInCycle <= 1.6) {
              upcomingSourceId = firstItem.clip.sourceId;
              upcomingTime =
                firstItem.clip.direction === 'forward' ? firstItem.clipStart : firstItem.clipEnd;
            }
          }
        }

        if (upcomingSourceId) {
          const upSrc = sourcesRef.current.find((s) => s.id === upcomingSourceId);
          if (upSrc && !upSrc.animatedTrack) {
            ensureDeckSrc(sKey, sEl, upSrc);
            keepDeckSynced(sEl, upcomingTime, false, 1, 0.04, 0.2);
          } else if (!sEl.paused) {
            sEl.pause();
          }
        } else if (!sEl.paused) {
          sEl.pause();
        }
      }

      if (primaryRes) {
        return {
          primary: primaryRes.source,
          primaryWidth: primaryRes.width,
          primaryHeight: primaryRes.height,
        };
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
    convertSourceToMp4,
    pause,
    syncSequenceToSongTime,
  };
}
