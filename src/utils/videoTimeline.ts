import type {
  VideoClipDirection,
  VideoClipSegment,
  VideoTailRepeatMode,
} from '../types/studio';

export const MIN_VIDEO_CLIP_SECONDS = 0.2;
export const MAX_VIDEO_CROSSFADE_SECONDS = 1.5;
export const DEFAULT_SEAMLESS_CROSSFADE_SECONDS = 0.85;
export const MAX_AUTO_FILL_CLIPS = 64;

export interface SequenceClipLayoutItem {
  clip: VideoClipSegment;
  clipIndex: number;
  sourceDuration: number;
  maxSafeTime: number;
  clipStart: number;
  clipEnd: number;
  clipDuration: number;
  playbackRate: number;
  timelineDuration: number;
  effectiveCrossfadeIn: number;
  effectiveGapBefore: number;
  timelineStart: number;
  timelineEnd: number;
}

export interface VideoSequenceLayout {
  items: SequenceClipLayoutItem[];
  startOffset: number;
  endTime: number;
  sequenceDuration: number;
}

export interface SequenceClipSample {
  clipId: string;
  clipIndex: number;
  sourceId: string;
  sourceTime: number;
  direction: VideoClipDirection;
  playbackRate: number;
}

export interface SequencePlaybackSample {
  primary: SequenceClipSample;
  secondary: SequenceClipSample | null;
  blendAlpha: number;
  isBeforeStart: boolean;
  isEndedHold: boolean;
  cycleIndex: number;
  /** True when blending end of previous loop cycle seamlessly into start of next cycle */
  isLoopWrap?: boolean;
}

export interface SequenceCoverageStats {
  totalVideoDuration: number;
  coveredEndTime: number;
  targetEndTime: number;
  shortfallSec: number;
  clipCount: number;
  isCovered: boolean;
  summaryLabel: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function smoothstep(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

let clipSeqCounter = 1;

export function createVideoClipId(prefix = 'clip'): string {
  clipSeqCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${clipSeqCounter}`;
}

export function getMaxSafeSourceTime(sourceDuration: number): number {
  const safeDur = Number.isFinite(sourceDuration) && sourceDuration > 0 ? sourceDuration : 0;
  // Many MP4 containers (e.g. AI-generated 8s clips) have AAC audio tails 40–100ms longer
  // than the last H.264 video frame; stay comfortably before EOF so looping never stalls/jumps.
  if (safeDur > 1.0) return Math.max(0, safeDur - 0.15);
  return safeDur > 0.15 ? Math.max(0, safeDur - 0.06) : safeDur;
}

export function getMaxCrossfadeBetween(prevTimelineDur: number, nextTimelineDur: number): number {
  const shortest = Math.min(prevTimelineDur, nextTimelineDur);
  if (shortest <= 0.5) return 0;
  return Number(Math.min(MAX_VIDEO_CROSSFADE_SECONDS, (shortest - 0.2) * 0.4).toFixed(2));
}

export function createClipFromSource(
  sourceId: string,
  sourceDuration: number,
  label = 'ویدیو',
): VideoClipSegment {
  const maxSafeTime = getMaxSafeSourceTime(sourceDuration);
  return {
    id: createVideoClipId('clip'),
    sourceId,
    label,
    trimStart: 0,
    trimEnd: Number(maxSafeTime.toFixed(2)),
    playbackRate: 1,
    direction: 'forward',
    crossfadeIn: 0,
  };
}

/**
 * Computes deterministic timeline start/end bounds for every clip in the video sequence,
 * clamping trims safely before EOF and resolving crossfade overlaps cleanly.
 */
export function layoutVideoSequence(
  clips: VideoClipSegment[],
  startOffset: number,
  sourceDurations: Record<string, number>,
): VideoSequenceLayout {
  const safeOffset = Math.max(0, Number.isFinite(startOffset) ? startOffset : 0);
  const items: SequenceClipLayoutItem[] = [];

  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];
    const sourceDuration = sourceDurations[clip.sourceId] ?? 0;
    if (!Number.isFinite(sourceDuration) || sourceDuration <= 0) continue;

    const maxSafeTime = getMaxSafeSourceTime(sourceDuration);
    const clipStart = clamp(
      Number.isFinite(clip.trimStart) ? clip.trimStart : 0,
      0,
      Math.max(0, maxSafeTime - Math.min(MIN_VIDEO_CLIP_SECONDS, maxSafeTime)),
    );
    const requestedEnd =
      Number.isFinite(clip.trimEnd) && clip.trimEnd > 0 ? clip.trimEnd : maxSafeTime;
    const minEnd = Math.min(maxSafeTime, clipStart + MIN_VIDEO_CLIP_SECONDS);
    const clipEnd = clamp(requestedEnd, minEnd, maxSafeTime);
    const clipDuration = Math.max(0.05, clipEnd - clipStart);
    const playbackRate = clamp(
      Number.isFinite(clip.playbackRate) ? clip.playbackRate : 1,
      0.25,
      2.5,
    );
    const timelineDuration = clipDuration / playbackRate;

    const prev = items.length > 0 ? items[items.length - 1] : null;
    const effectiveGapBefore =
      prev && Number.isFinite(clip.gapBefore) && (clip.gapBefore ?? 0) > 0.02
        ? Math.max(0, clip.gapBefore ?? 0)
        : 0;
    const maxFade =
      prev && effectiveGapBefore === 0
        ? getMaxCrossfadeBetween(prev.timelineDuration, timelineDuration)
        : 0;
    const rawFade = Number.isFinite(clip.crossfadeIn) ? clip.crossfadeIn : 0;
    const effectiveCrossfadeIn =
      prev && maxFade > 0 && rawFade > 0.02 ? clamp(rawFade, 0, maxFade) : 0;

    const timelineStart = prev
      ? Math.max(prev.timelineStart + 0.05, prev.timelineEnd - effectiveCrossfadeIn + effectiveGapBefore)
      : safeOffset;
    const timelineEnd = timelineStart + timelineDuration;

    items.push({
      clip,
      clipIndex: items.length,
      sourceDuration,
      maxSafeTime,
      clipStart,
      clipEnd,
      clipDuration,
      playbackRate,
      timelineDuration,
      effectiveCrossfadeIn,
      effectiveGapBefore,
      timelineStart,
      timelineEnd,
    });
  }

  const endTime = items.length > 0 ? items[items.length - 1].timelineEnd : safeOffset;
  return {
    items,
    startOffset: safeOffset,
    endTime,
    sequenceDuration: Math.max(0, endTime - safeOffset),
  };
}

function sampleLayoutItem(
  item: SequenceClipLayoutItem,
  localTimelineTime: number,
  invertDirection: boolean,
): SequenceClipSample {
  const relSong = clamp(localTimelineTime - item.timelineStart, 0, item.timelineDuration);
  const offsetInSource = relSong * item.playbackRate;
  const effectiveDirection: VideoClipDirection = invertDirection
    ? item.clip.direction === 'forward'
      ? 'reverse'
      : 'forward'
    : item.clip.direction;

  const sourceTime =
    effectiveDirection === 'forward'
      ? clamp(item.clipStart + offsetInSource, item.clipStart, item.clipEnd)
      : clamp(item.clipEnd - offsetInSource, item.clipStart, item.clipEnd);

  return {
    clipId: item.clip.id,
    clipIndex: item.clipIndex,
    sourceId: item.clip.sourceId,
    sourceTime,
    direction: effectiveDirection,
    playbackRate: item.playbackRate,
  };
}

/**
 * Deterministically maps a song timestamp (seconds) onto one or two video clips
 * inside the sequence (with optional tail looping/boomerang after the last clip).
 * Shared identically by live preview, timeline scrubbing, and offline MP4 export.
 */
export function resolveSequencePlaybackSample(
  songTime: number,
  layout: VideoSequenceLayout,
  tailRepeat: VideoTailRepeatMode,
): SequencePlaybackSample | null {
  const { items, startOffset, endTime, sequenceDuration } = layout;
  if (items.length === 0) return null;

  const safeTime = Math.max(0, Number.isFinite(songTime) ? songTime : 0);

  // Before startOffset -> freeze on opening frame of clip 0
  if (safeTime < startOffset) {
    const first = items[0];
    const firstFrame = sampleLayoutItem(first, first.timelineStart, false);
    return {
      primary: firstFrame,
      secondary: null,
      blendAlpha: 0,
      isBeforeStart: true,
      isEndedHold: false,
      cycleIndex: 0,
    };
  }

  let mappedTime = safeTime;
  let cycleIndex = 0;
  let invertDirection = false;
  let isEndedHold = false;

  if (tailRepeat === 'loop' && sequenceDuration > 0.05) {
    const loopWrapFade =
      sequenceDuration > 2.0
        ? Math.min(DEFAULT_SEAMLESS_CROSSFADE_SECONDS, sequenceDuration * 0.2)
        : 0;
    const effectiveCycleSpan = Math.max(0.2, sequenceDuration - loopWrapFade);
    const elapsed = safeTime - startOffset;

    if (elapsed >= effectiveCycleSpan) {
      cycleIndex = Math.floor(elapsed / effectiveCycleSpan);
      const localInCycle = elapsed - cycleIndex * effectiveCycleSpan;

      if (loopWrapFade > 0.02 && localInCycle < loopWrapFade) {
        const alpha = smoothstep(localInCycle / loopWrapFade);
        const lastItem = items[items.length - 1];
        const firstItem = items[0];
        const outgoingTime = Math.max(
          lastItem.timelineStart,
          endTime - loopWrapFade + localInCycle,
        );
        const outgoing = sampleLayoutItem(lastItem, outgoingTime, false);
        const incoming = sampleLayoutItem(firstItem, firstItem.timelineStart + localInCycle, false);
        return {
          primary: outgoing,
          secondary: incoming,
          blendAlpha: alpha,
          isBeforeStart: false,
          isEndedHold: false,
          cycleIndex,
          isLoopWrap: true,
        };
      }

      mappedTime = startOffset + localInCycle;
    }
  } else if (safeTime >= endTime && sequenceDuration > 0.05) {
    if (tailRepeat === 'hold') {
      mappedTime = endTime;
      isEndedHold = true;
    } else {
      // pingpong across the whole edited sequence
      const elapsed = safeTime - startOffset;
      const doubleSpan = sequenceDuration * 2;
      cycleIndex = Math.floor(elapsed / doubleSpan);
      const local = elapsed - cycleIndex * doubleSpan;
      if (local <= sequenceDuration) {
        mappedTime = startOffset + local;
        invertDirection = false;
      } else {
        mappedTime = endTime - (local - sequenceDuration);
        invertDirection = true;
      }
    }
  }

  // Locate active clip (check crossfade overlap zones from latest to earliest)
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    if (mappedTime < item.timelineStart) continue;

    // Inside crossfade dissolve between clip (i-1) and clip (i)
    if (
      i > 0 &&
      item.effectiveCrossfadeIn > 0.02 &&
      mappedTime < item.timelineStart + item.effectiveCrossfadeIn
    ) {
      const prev = items[i - 1];
      const alpha = smoothstep((mappedTime - item.timelineStart) / item.effectiveCrossfadeIn);
      const outgoing = sampleLayoutItem(prev, mappedTime, invertDirection);
      const incoming = sampleLayoutItem(item, mappedTime, invertDirection);
      if (invertDirection) {
        return {
          primary: incoming,
          secondary: outgoing,
          blendAlpha: 1 - alpha,
          isBeforeStart: false,
          isEndedHold,
          cycleIndex,
        };
      }
      return {
        primary: outgoing,
        secondary: incoming,
        blendAlpha: alpha,
        isBeforeStart: false,
        isEndedHold,
        cycleIndex,
      };
    }

    // If mappedTime sits inside a manual gap before clip (i+1), hold clip i's last frame cleanly
    const isInGap = mappedTime > item.timelineEnd;
    if (isInGap) {
      return {
        primary: sampleLayoutItem(item, item.timelineEnd, invertDirection),
        secondary: null,
        blendAlpha: 0,
        isBeforeStart: false,
        isEndedHold: true,
        cycleIndex,
      };
    }

    return {
      primary: sampleLayoutItem(item, mappedTime, invertDirection),
      secondary: null,
      blendAlpha: 0,
      isBeforeStart: false,
      isEndedHold,
      cycleIndex,
    };
  }

  const fallbackFirst = sampleLayoutItem(items[0], items[0].timelineStart, invertDirection);
  return {
    primary: fallbackFirst,
    secondary: null,
    blendAlpha: 0,
    isBeforeStart: false,
    isEndedHold,
    cycleIndex,
  };
}

/**
 * Computes human-readable Persian coverage info comparing the video sequence length
 * against the active song end time.
 */
export function getSequenceCoverageStats(
  layout: VideoSequenceLayout,
  targetEndTime: number,
  tailRepeat: VideoTailRepeatMode,
): SequenceCoverageStats {
  const safeTarget = Math.max(0, Number.isFinite(targetEndTime) ? targetEndTime : 0);
  const shortfallSec = Math.max(0, safeTarget - layout.endTime);
  const isCovered = layout.items.length > 0 && shortfallSec <= 0.12;

  let summaryLabel = 'بدون ویدیو';
  if (layout.items.length > 0) {
    if (isCovered) {
      summaryLabel = `پوشش کامل (${layout.items.length} کلیپ)`;
    } else if (tailRepeat === 'loop') {
      summaryLabel = `تکرار خودکار تا پایان آهنگ (${layout.items.length} کلیپ)`;
    } else if (tailRepeat === 'pingpong') {
      summaryLabel = `بومرنگ خودکار تا پایان آهنگ (${layout.items.length} کلیپ)`;
    } else {
      summaryLabel = `${shortfallSec.toFixed(1)} ثانیه کوتاه‌تر از آهنگ`;
    }
  }

  return {
    totalVideoDuration: layout.sequenceDuration,
    coveredEndTime: layout.endTime,
    targetEndTime: safeTarget,
    shortfallSec,
    clipCount: layout.items.length,
    isCovered,
    summaryLabel,
  };
}

/**
 * Moves a clip cleanly to a target index in the sequence while resetting stale crossfade on clip 0.
 */
export function reorderVideoClip(
  clips: VideoClipSegment[],
  clipId: string,
  targetIndex: number,
): VideoClipSegment[] {
  const fromIdx = clips.findIndex((c) => c.id === clipId);
  if (fromIdx === -1) return clips;
  const clampedTarget = clamp(targetIndex, 0, clips.length - 1);
  if (clampedTarget === fromIdx) return clips;

  const next = [...clips];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(clampedTarget, 0, { ...moved, gapBefore: 0 });
  if (next[0]) {
    next[0] = { ...next[0], crossfadeIn: 0, gapBefore: 0 };
  }
  return next;
}

/**
 * Splits a clip cleanly at a given timeline timestamp while preserving playback continuity
 * for both forward and reverse clips.
 */
export function splitClipAtTimelineTime(
  clips: VideoClipSegment[],
  layout: VideoSequenceLayout,
  timelineTime: number,
): { clips: VideoClipSegment[]; newSelectedId: string } | null {
  const targetItem = layout.items.find(
    (item) =>
      timelineTime > item.timelineStart + 0.2 && timelineTime < item.timelineEnd - 0.2,
  );
  if (!targetItem) return null;

  const { clip, clipStart, clipEnd, playbackRate, timelineStart } = targetItem;
  const splitSourceDelta = (timelineTime - timelineStart) * playbackRate;

  const splitPoint =
    clip.direction === 'forward'
      ? clamp(clipStart + splitSourceDelta, clipStart + MIN_VIDEO_CLIP_SECONDS, clipEnd - MIN_VIDEO_CLIP_SECONDS)
      : clamp(clipEnd - splitSourceDelta, clipStart + MIN_VIDEO_CLIP_SECONDS, clipEnd - MIN_VIDEO_CLIP_SECONDS);

  if (splitPoint <= clipStart + 0.1 || splitPoint >= clipEnd - 0.1) {
    return null;
  }

  const firstHalf: VideoClipSegment =
    clip.direction === 'forward'
      ? {
          ...clip,
          trimStart: Number(clipStart.toFixed(2)),
          trimEnd: Number(splitPoint.toFixed(2)),
        }
      : {
          ...clip,
          trimStart: Number(splitPoint.toFixed(2)),
          trimEnd: Number(clipEnd.toFixed(2)),
        };

  const secondId = createVideoClipId('clip');
  const secondHalf: VideoClipSegment =
    clip.direction === 'forward'
      ? {
          ...clip,
          id: secondId,
          trimStart: Number(splitPoint.toFixed(2)),
          trimEnd: Number(clipEnd.toFixed(2)),
          crossfadeIn: 0,
        }
      : {
          ...clip,
          id: secondId,
          trimStart: Number(clipStart.toFixed(2)),
          trimEnd: Number(splitPoint.toFixed(2)),
          crossfadeIn: 0,
        };

  const idx = clips.findIndex((c) => c.id === clip.id);
  if (idx === -1) return null;

  const next = [...clips.slice(0, idx), firstHalf, secondHalf, ...clips.slice(idx + 1)];
  return { clips: next, newSelectedId: secondId };
}

/**
 * Duplicates the current clip sequence to fill up to targetEndTime on the song timeline.
 * Optionally alternates forward/reverse (boomerang) and trims the last copy to end precisely.
 */
export function buildAutoFilledClips(
  existingClips: VideoClipSegment[],
  startOffset: number,
  targetEndTime: number,
  sourceDurations: Record<string, number>,
  options: { boomerang: boolean; crossfade: number },
): { clips: VideoClipSegment[]; usedTailFallback: boolean } {
  const layout = layoutVideoSequence(existingClips, startOffset, sourceDurations);
  if (layout.items.length === 0 || targetEndTime <= layout.endTime + 0.1) {
    return { clips: existingClips, usedTailFallback: false };
  }

  const template = layout.items;
  const result: VideoClipSegment[] = [...existingClips];
  let cursorEnd = layout.endTime;
  let step = 0;

  while (cursorEnd < targetEndTime - 0.1 && result.length < MAX_AUTO_FILL_CLIPS) {
    const templateItem = template[step % template.length];
    const passNumber = Math.floor(step / template.length) + 1;
    const shouldReverse = options.boomerang ? passNumber % 2 === 1 : false;
    const nextDir: VideoClipDirection = shouldReverse
      ? templateItem.clip.direction === 'forward'
        ? 'reverse'
        : 'forward'
      : templateItem.clip.direction;

    const maxFade = getMaxCrossfadeBetween(
      templateItem.timelineDuration,
      templateItem.timelineDuration,
    );
    const fade = options.boomerang ? 0 : Math.min(options.crossfade, maxFade);
    const effectiveStart = Math.max(startOffset, cursorEnd - fade);
    const remainingSong = targetEndTime - effectiveStart;
    const fullDur = templateItem.timelineDuration;

    let nextTrimStart = templateItem.clipStart;
    let nextTrimEnd = templateItem.clipEnd;

    if (remainingSong < fullDur - 0.05 && remainingSong >= MIN_VIDEO_CLIP_SECONDS / templateItem.playbackRate) {
      const neededSource = remainingSong * templateItem.playbackRate;
      if (nextDir === 'forward') {
        nextTrimEnd = Math.min(templateItem.clipEnd, templateItem.clipStart + neededSource);
      } else {
        nextTrimStart = Math.max(templateItem.clipStart, templateItem.clipEnd - neededSource);
      }
    }

    const addedDur = Math.max(0.05, (nextTrimEnd - nextTrimStart) / templateItem.playbackRate);
    result.push({
      ...templateItem.clip,
      id: createVideoClipId('clip'),
      trimStart: Number(nextTrimStart.toFixed(2)),
      trimEnd: Number(nextTrimEnd.toFixed(2)),
      direction: nextDir,
      crossfadeIn: Number(fade.toFixed(2)),
    });

    cursorEnd = effectiveStart + addedDur;
    step += 1;
  }

  return {
    clips: result,
    usedTailFallback: cursorEnd < targetEndTime - 0.25,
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
    Number.isFinite(video.duration) && video.duration > 0.4
      ? Math.max(0, video.duration - 0.08)
      : Number.isFinite(video.duration) && video.duration > 0.08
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
export function waitForVideoReady(video: HTMLVideoElement, timeoutMs = 4500): Promise<void> {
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
        reject(new Error('زمان بارگذاری ویدیو به پایان رسید.'));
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
        new Error('این فرمت یا کدک ویدیو در مرورگر پشتیبانی نمی‌شود. لطفاً MP4 (H.264) یا WebM امتحان کنید.'),
      );
    };

    video.addEventListener('loadeddata', onReady, { once: true });
    video.addEventListener('canplay', onReady, { once: true });
    video.addEventListener('error', onError, { once: true });
  });
}
