import type { VideoBackgroundConfig } from '../types/studio';

export const MIN_VIDEO_CLIP_SECONDS = 0.2;
export const MAX_VIDEO_CROSSFADE_SECONDS = 1.5;

export interface ResolvedVideoBounds {
  /** Safe upper bound inside the video file to avoid black EOF frames */
  maxSafeTime: number;
  clipStart: number;
  clipEnd: number;
  clipDuration: number;
  playbackRate: number;
  effectiveCrossfade: number;
  /** Repeat period length (seconds in scaled video time) */
  period: number;
}

export interface VideoPlaybackSample {
  /** Source timestamp (seconds) for the primary video frame */
  primaryTime: number;
  /** Source timestamp (seconds) for the incoming frame when crossfading across a loop seam */
  secondaryTime: number | null;
  /** Smoothstep blend factor (0..1) of secondary over primary */
  blendAlpha: number;
  /** Playback direction for live HTMLVideoElement playback optimization */
  direction: 'forward' | 'reverse' | 'hold';
  /** True when songTime is before startOffset (holds clipStart frame) */
  isBeforeStart: boolean;
  /** True when loopMode === 'hold' and playback reached clipEnd */
  isEndedHold: boolean;
  /** Monotonic cycle index for dual-deck A/B loop crossfading */
  cycleIndex: number;
  /** Position inside the current cycle (0..period) in scaled clip time */
  cycleLocalTime: number;
  /** Resolved bounds used to compute this sample */
  bounds: ResolvedVideoBounds;
}

export interface VideoLoopStats {
  clipDuration: number;
  effectiveDurationOnSong: number;
  /** Approximate number of forward/boomerang repetitions needed to cover the song */
  repeatCount: number;
  summaryLabel: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function smoothstep(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/**
 * Computes safe trimmed clip boundaries and crossfade length for a source video.
 * Keeps clipEnd ~40ms before exact EOF so browsers never render a blank/black tail frame.
 */
export function resolveVideoBounds(
  videoDuration: number,
  config: VideoBackgroundConfig,
): ResolvedVideoBounds {
  const safeDur = Number.isFinite(videoDuration) && videoDuration > 0 ? videoDuration : 0;
  const maxSafeTime = safeDur > 0.08 ? Math.max(0, safeDur - 0.04) : safeDur;

  const clipStart = clamp(
    Number.isFinite(config.trimStart) ? config.trimStart : 0,
    0,
    Math.max(0, maxSafeTime - Math.min(MIN_VIDEO_CLIP_SECONDS, maxSafeTime)),
  );

  const requestedEnd =
    Number.isFinite(config.trimEnd) && config.trimEnd > 0 ? config.trimEnd : safeDur;
  const minEnd = Math.min(maxSafeTime, clipStart + MIN_VIDEO_CLIP_SECONDS);
  const clipEnd = clamp(requestedEnd, minEnd, maxSafeTime);
  const clipDuration = Math.max(0.05, clipEnd - clipStart);

  const playbackRate = clamp(
    Number.isFinite(config.playbackRate) ? config.playbackRate : 1,
    0.25,
    2.0,
  );

  const maxAllowedCrossfade = getMaxCrossfadeForDuration(clipDuration);
  const effectiveCrossfade =
    config.loopMode === 'loop' && maxAllowedCrossfade > 0
      ? clamp(Number.isFinite(config.crossfade) ? config.crossfade : 0, 0, maxAllowedCrossfade)
      : 0;

  const period =
    config.loopMode === 'loop' && effectiveCrossfade > 0.02
      ? Math.max(0.1, clipDuration - effectiveCrossfade)
      : config.loopMode === 'pingpong'
        ? clipDuration * 2
        : clipDuration;

  return {
    maxSafeTime,
    clipStart,
    clipEnd,
    clipDuration,
    playbackRate,
    effectiveCrossfade: effectiveCrossfade > 0.02 ? effectiveCrossfade : 0,
    period,
  };
}

/**
 * Returns the maximum safe crossfade overlap for a trimmed clip length.
 */
export function getMaxCrossfadeForDuration(clipDuration: number): number {
  if (clipDuration <= 0.6) return 0;
  return Number(Math.min(MAX_VIDEO_CROSSFADE_SECONDS, (clipDuration - 0.3) * 0.4).toFixed(2));
}

/**
 * Deterministically maps a song timestamp (seconds) onto the source video clip timestamp(s).
 * Shared by live preview, timeline scrubbing, and offline/realtime video export.
 */
export function resolveVideoPlaybackSample(
  songTime: number,
  config: VideoBackgroundConfig,
  videoDuration: number,
): VideoPlaybackSample {
  const bounds = resolveVideoBounds(videoDuration, config);
  const { clipStart, clipEnd, clipDuration, playbackRate, effectiveCrossfade, period } = bounds;
  const startOffset = Math.max(0, Number.isFinite(config.startOffset) ? config.startOffset : 0);
  const elapsedOnSong = Math.max(0, songTime) - startOffset;

  if (videoDuration <= 0 || elapsedOnSong < 0) {
    return {
      primaryTime: clipStart,
      secondaryTime: null,
      blendAlpha: 0,
      direction: 'hold',
      isBeforeStart: elapsedOnSong < 0,
      isEndedHold: false,
      cycleIndex: 0,
      cycleLocalTime: 0,
      bounds,
    };
  }

  const mapped = elapsedOnSong * playbackRate;

  if (config.loopMode === 'hold') {
    if (mapped >= clipDuration) {
      return {
        primaryTime: clipEnd,
        secondaryTime: null,
        blendAlpha: 0,
        direction: 'hold',
        isBeforeStart: false,
        isEndedHold: true,
        cycleIndex: 0,
        cycleLocalTime: clipDuration,
        bounds,
      };
    }

    return {
      primaryTime: clamp(clipStart + mapped, clipStart, clipEnd),
      secondaryTime: null,
      blendAlpha: 0,
      direction: 'forward',
      isBeforeStart: false,
      isEndedHold: false,
      cycleIndex: 0,
      cycleLocalTime: mapped,
      bounds,
    };
  }

  if (config.loopMode === 'pingpong') {
    const cycleIndex = Math.floor(mapped / period);
    const local = mapped - cycleIndex * period;

    if (local < clipDuration) {
      return {
        primaryTime: clamp(clipStart + local, clipStart, clipEnd),
        secondaryTime: null,
        blendAlpha: 0,
        direction: 'forward',
        isBeforeStart: false,
        isEndedHold: false,
        cycleIndex,
        cycleLocalTime: local,
        bounds,
      };
    }

    return {
      primaryTime: clamp(clipEnd - (local - clipDuration), clipStart, clipEnd),
      secondaryTime: null,
      blendAlpha: 0,
      direction: 'reverse',
      isBeforeStart: false,
      isEndedHold: false,
      cycleIndex,
      cycleLocalTime: local,
      bounds,
    };
  }

  // Standard loop (with optional seamless constant-period A/B cross-dissolve)
  const cycleIndex = Math.floor(mapped / period);
  const local = mapped - cycleIndex * period;

  if (effectiveCrossfade > 0 && cycleIndex > 0 && local < effectiveCrossfade) {
    const outgoingTime = clamp(clipStart + period + local, clipStart, clipEnd);
    const incomingTime = clamp(clipStart + local, clipStart, clipEnd);
    return {
      primaryTime: outgoingTime,
      secondaryTime: incomingTime,
      blendAlpha: smoothstep(local / effectiveCrossfade),
      direction: 'forward',
      isBeforeStart: false,
      isEndedHold: false,
      cycleIndex,
      cycleLocalTime: local,
      bounds,
    };
  }

  return {
    primaryTime: clamp(clipStart + local, clipStart, clipEnd),
    secondaryTime: null,
    blendAlpha: 0,
    direction: 'forward',
    isBeforeStart: false,
    isEndedHold: false,
    cycleIndex,
    cycleLocalTime: local,
    bounds,
  };
}

/**
 * Computes human-friendly coverage stats explaining how the short clip spans the full song.
 */
export function getVideoLoopStats(
  audioDuration: number,
  config: VideoBackgroundConfig,
  videoDuration: number,
): VideoLoopStats {
  const bounds = resolveVideoBounds(videoDuration, config);
  const effectiveDurationOnSong = bounds.clipDuration / bounds.playbackRate;
  const startOffset = Math.max(0, Number.isFinite(config.startOffset) ? config.startOffset : 0);
  const remainingSong = Math.max(0, audioDuration - startOffset);

  if (remainingSong <= 0 || effectiveDurationOnSong <= 0) {
    return {
      clipDuration: bounds.clipDuration,
      effectiveDurationOnSong,
      repeatCount: 1,
      summaryLabel: `${effectiveDurationOnSong.toFixed(1)}s clip`,
    };
  }

  if (config.loopMode === 'hold') {
    const holdsTail = remainingSong > effectiveDurationOnSong + 0.05;
    return {
      clipDuration: bounds.clipDuration,
      effectiveDurationOnSong,
      repeatCount: 1,
      summaryLabel: holdsTail
        ? `Plays ${effectiveDurationOnSong.toFixed(1)}s, then holds last frame`
        : `Plays once (${effectiveDurationOnSong.toFixed(1)}s)`,
    };
  }

  const effectivePeriodOnSong = bounds.period / bounds.playbackRate;
  const repeatCount = Math.max(1, Math.ceil(remainingSong / Math.max(0.05, effectivePeriodOnSong)));
  if (config.loopMode === 'pingpong') {
    return {
      clipDuration: bounds.clipDuration,
      effectiveDurationOnSong,
      repeatCount,
      summaryLabel:
        repeatCount > 1
          ? `Boomerangs ~${repeatCount}× across song`
          : `1 boomerang cycle covers song`,
    };
  }

  return {
    clipDuration: bounds.clipDuration,
    effectiveDurationOnSong,
    repeatCount,
    summaryLabel:
      repeatCount > 1 ? `Loops ~${repeatCount}× across song` : `1 loop covers full song`,
  };
}

/**
 * Waits for an HTMLVideoElement to finish seeking to targetTime without hanging on broken codecs.
 */
export function seekVideoElement(
  video: HTMLVideoElement,
  targetTime: number,
  timeoutMs = 500,
): Promise<void> {
  const safeMax =
    Number.isFinite(video.duration) && video.duration > 0.08
      ? Math.max(0, video.duration - 0.04)
      : Math.max(0, video.duration || targetTime);
  const clamped = clamp(targetTime, 0, Math.max(0, safeMax));

  if (
    Math.abs(video.currentTime - clamped) < 0.008 &&
    video.readyState >= 2 &&
    !video.seeking
  ) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    let settled = false;
    let timerId = 0;

    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timerId);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', finish);
      resolve();
    };

    const onSeeked = () => {
      if (video.readyState >= 2) {
        finish();
        return;
      }
      const onReady = () => {
        video.removeEventListener('loadeddata', onReady);
        video.removeEventListener('canplay', onReady);
        finish();
      };
      video.addEventListener('loadeddata', onReady, { once: true });
      video.addEventListener('canplay', onReady, { once: true });
    };

    video.addEventListener('seeked', onSeeked, { once: true });
    video.addEventListener('error', finish, { once: true });
    timerId = window.setTimeout(finish, timeoutMs);

    try {
      video.currentTime = clamped;
    } catch {
      finish();
    }
  });
}

/**
 * Waits until an HTMLVideoElement has decoded its first frame (readyState >= 2).
 */
export function waitForVideoReady(video: HTMLVideoElement, timeoutMs = 4000): Promise<void> {
  if (video.readyState >= 2 && video.videoWidth > 0) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const timerId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      if (video.readyState >= 1) {
        resolve();
      } else {
        reject(new Error('Timed out while loading the background video.'));
      }
    }, timeoutMs);

    const cleanup = () => {
      window.clearTimeout(timerId);
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('canplay', onReady);
      video.removeEventListener('error', onError);
    };

    const onReady = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    const onError = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        new Error(
          "This video format or codec isn't supported by your browser. Try MP4 (H.264) or WebM.",
        ),
      );
    };

    video.addEventListener('loadeddata', onReady, { once: true });
    video.addEventListener('canplay', onReady, { once: true });
    video.addEventListener('error', onError, { once: true });
  });
}
