import { useCallback, useEffect, useRef, useState } from 'react';
import type { MediaFileInfo, VideoBackgroundConfig } from '../types/studio';
import type { BackgroundVideoFrame } from '../utils/canvasRenderer';
import { resolveVideoPlaybackSample } from '../utils/videoTimeline';

const VIDEO_LOAD_ERROR =
  "This video format or codec isn't supported by your browser. Try MP4 (H.264) or WebM.";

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
      // Some browsers restrict extreme rates; ignore safely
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
        // Ignore autoplay interruption / aborted play when paused rapidly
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

/**
 * Shared real-time synchronizer driving one or two muted HTMLVideoElements in lockstep
 * with the song timeline (used by live PreviewCanvas and real-time MediaRecorder fallback).
 */
export function syncVideoDecksToSongTime(
  primary: HTMLVideoElement | null,
  secondary: HTMLVideoElement | null,
  songTime: number,
  isPlaying: boolean,
  videoDuration: number,
  config: VideoBackgroundConfig,
): BackgroundVideoFrame | null {
  if (!primary || videoDuration <= 0 || primary.readyState < 1) {
    return null;
  }

  const sample = resolveVideoPlaybackSample(songTime, config, videoDuration);
  const { effectiveCrossfade, clipStart, period, playbackRate } = sample.bounds;
  const useDualDeck =
    Boolean(secondary && secondary.src) && config.loopMode === 'loop' && effectiveCrossfade > 0;

  if (useDualDeck && secondary && secondary.readyState >= 1) {
    const evenCycle = sample.cycleIndex % 2 === 0;
    const incomingEl = evenCycle ? primary : secondary;
    const outgoingEl = evenCycle ? secondary : primary;

    if (sample.secondaryTime !== null) {
      keepDeckSynced(outgoingEl, sample.primaryTime, isPlaying, playbackRate, 0.025, 0.16);
      keepDeckSynced(incomingEl, sample.secondaryTime, isPlaying, playbackRate, 0.025, 0.16);

      const outgoingReady = outgoingEl.readyState >= 2 && outgoingEl.videoWidth > 0;
      const incomingReady = incomingEl.readyState >= 2 && incomingEl.videoWidth > 0;
      if (outgoingReady && incomingReady) {
        return {
          primary: outgoingEl,
          secondary: incomingEl,
          blendAlpha: sample.blendAlpha,
        };
      }
      if (incomingReady) return { primary: incomingEl };
      if (outgoingReady) return { primary: outgoingEl };
      return null;
    }

    keepDeckSynced(
      incomingEl,
      sample.primaryTime,
      isPlaying && sample.direction === 'forward',
      playbackRate,
      0.025,
      0.16,
    );

    // Pre-warm the idle deck at clipStart shortly before the crossfade overlap begins
    if (!outgoingEl.paused) {
      outgoingEl.pause();
    }
    const prewarmThreshold = Math.max(effectiveCrossfade, period - 1.2);
    if (
      sample.cycleLocalTime >= prewarmThreshold &&
      !outgoingEl.seeking &&
      Math.abs(outgoingEl.currentTime - clipStart) > 0.05
    ) {
      try {
        outgoingEl.currentTime = clipStart;
      } catch {
        // Ignore
      }
    }

    if (incomingEl.readyState >= 2 && incomingEl.videoWidth > 0) {
      return { primary: incomingEl };
    }
    if (outgoingEl.readyState >= 2 && outgoingEl.videoWidth > 0) {
      return { primary: outgoingEl };
    }
    return null;
  }

  // Single-deck mode (standard loop without crossfade, boomerang pingpong, or hold)
  if (secondary && !secondary.paused) {
    secondary.pause();
  }

  const shouldPlayForward = isPlaying && sample.direction === 'forward';
  const seekThreshold = isPlaying && sample.direction === 'reverse' ? 0.018 : 0.025;
  keepDeckSynced(primary, sample.primaryTime, shouldPlayForward, playbackRate, seekThreshold, 0.16);

  if (primary.readyState >= 2 && primary.videoWidth > 0) {
    return { primary };
  }
  return null;
}

export interface BackgroundVideoEngine {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  secondaryVideoRef: React.RefObject<HTMLVideoElement | null>;
  videoInfo: MediaFileInfo | null;
  videoUrl: string | null;
  duration: number;
  error: string | null;
  /** Increments when a paused seek or initial frame finishes decoding, triggering canvas repaint */
  frameRevision: number;
  loadVideoFile: (file: File, onLoaded?: (duration: number) => void) => void;
  removeVideo: () => void;
  pause: () => void;
  getVideoBlob: () => Blob | null;
  syncToSongTime: (
    songTime: number,
    isPlaying: boolean,
    config: VideoBackgroundConfig,
  ) => BackgroundVideoFrame | null;
}

export function useBackgroundVideo(): BackgroundVideoEngine {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const secondaryVideoRef = useRef<HTMLVideoElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const videoBlobRef = useRef<Blob | null>(null);
  const pendingOnLoadedRef = useRef<((duration: number) => void) | null>(null);
  const isSongPlayingRef = useRef(false);

  const [videoInfo, setVideoInfo] = useState<MediaFileInfo | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [frameRevision, setFrameRevision] = useState(0);

  // Wire persistent DOM listeners on primary & secondary <video> elements
  useEffect(() => {
    const primary = videoRef.current;
    const secondary = secondaryVideoRef.current;
    if (!primary) return;

    const bumpIfPaused = () => {
      if (!isSongPlayingRef.current) {
        setFrameRevision((prev) => prev + 1);
      }
    };

    const handleLoadedMetadata = () => {
      const dur = Number.isFinite(primary.duration) ? primary.duration : 0;
      setDuration(dur);
      setError(null);
      setVideoInfo((prev) =>
        prev
          ? {
              ...prev,
              width: primary.videoWidth || prev.width,
              height: primary.videoHeight || prev.height,
              duration: dur,
            }
          : prev,
      );
      if (dur > 0 && pendingOnLoadedRef.current) {
        const cb = pendingOnLoadedRef.current;
        pendingOnLoadedRef.current = null;
        cb(dur);
      }
    };

    const handleLoadedData = () => {
      setVideoInfo((prev) =>
        prev
          ? {
              ...prev,
              width: primary.videoWidth || prev.width,
              height: primary.videoHeight || prev.height,
            }
          : prev,
      );
      setFrameRevision((prev) => prev + 1);
    };

    const handleError = () => {
      if (!objectUrlRef.current) return;
      pendingOnLoadedRef.current = null;
      setError(VIDEO_LOAD_ERROR);
      setDuration(0);
      setVideoInfo(null);
    };

    primary.addEventListener('loadedmetadata', handleLoadedMetadata);
    primary.addEventListener('durationchange', handleLoadedMetadata);
    primary.addEventListener('loadeddata', handleLoadedData);
    primary.addEventListener('seeked', bumpIfPaused);
    primary.addEventListener('error', handleError);

    if (secondary) {
      secondary.addEventListener('loadeddata', bumpIfPaused);
      secondary.addEventListener('seeked', bumpIfPaused);
    }

    return () => {
      primary.removeEventListener('loadedmetadata', handleLoadedMetadata);
      primary.removeEventListener('durationchange', handleLoadedMetadata);
      primary.removeEventListener('loadeddata', handleLoadedData);
      primary.removeEventListener('seeked', bumpIfPaused);
      primary.removeEventListener('error', handleError);
      if (secondary) {
        secondary.removeEventListener('loadeddata', bumpIfPaused);
        secondary.removeEventListener('seeked', bumpIfPaused);
      }
    };
  }, []);

  // Cleanup object URL on unmount
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  const loadVideoFile = useCallback((file: File, onLoaded?: (dur: number) => void) => {
    const primary = videoRef.current;
    const secondary = secondaryVideoRef.current;
    if (!primary) return;

    primary.pause();
    secondary?.pause();

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }

    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    videoBlobRef.current = file;
    pendingOnLoadedRef.current = onLoaded ?? null;

    setError(null);
    setDuration(0);
    setVideoUrl(url);
    setVideoInfo({
      name: file.name,
      size: file.size,
      isDemo: false,
    });

    primary.muted = true;
    primary.playsInline = true;
    primary.src = url;
    primary.load();

    if (secondary) {
      secondary.muted = true;
      secondary.playsInline = true;
      secondary.src = url;
      secondary.load();
    }
  }, []);

  const removeVideo = useCallback(() => {
    const primary = videoRef.current;
    const secondary = secondaryVideoRef.current;
    pendingOnLoadedRef.current = null;

    if (primary) {
      primary.pause();
      primary.removeAttribute('src');
      primary.load();
    }
    if (secondary) {
      secondary.pause();
      secondary.removeAttribute('src');
      secondary.load();
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }

    videoBlobRef.current = null;
    setVideoUrl(null);
    setVideoInfo(null);
    setDuration(0);
    setError(null);
    setFrameRevision((prev) => prev + 1);
  }, []);

  const pause = useCallback(() => {
    isSongPlayingRef.current = false;
    videoRef.current?.pause();
    secondaryVideoRef.current?.pause();
  }, []);

  const getVideoBlob = useCallback((): Blob | null => videoBlobRef.current, []);

  const syncToSongTime = useCallback(
    (
      songTime: number,
      isPlaying: boolean,
      config: VideoBackgroundConfig,
    ): BackgroundVideoFrame | null => {
      isSongPlayingRef.current = isPlaying;
      return syncVideoDecksToSongTime(
        videoRef.current,
        secondaryVideoRef.current,
        songTime,
        isPlaying,
        duration,
        config,
      );
    },
    [duration],
  );

  return {
    videoRef,
    secondaryVideoRef,
    videoInfo,
    videoUrl,
    duration,
    error,
    frameRevision,
    loadVideoFile,
    removeVideo,
    pause,
    getVideoBlob,
    syncToSongTime,
  };
}
