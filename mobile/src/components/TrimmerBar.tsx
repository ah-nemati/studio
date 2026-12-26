import React, { useMemo, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { TrimRange } from '../types/studio';
import { formatTimeDisplay } from '../utils/subtitleParser';

interface TrimmerBarProps {
  hasAudio: boolean;
  audioDuration: number;
  audioTrim: TrimRange;
  currentTime: number;
  isPlaying: boolean;
  hasVideo: boolean;
  videoDuration: number;
  videoTrim: TrimRange;
  disabled: boolean;
  onTogglePlay: () => void;
  onSeek: (seconds: number) => void;
  onAudioTrimChange: (next: TrimRange) => void;
  onVideoTrimChange: (next: TrimRange) => void;
  onResetTrim: (mode: 'song' | 'video') => void;
}

const MIN_SONG_SPAN = 0.5;
const MIN_VIDEO_SPAN = 0.3;

export function TrimmerBar({
  hasAudio,
  audioDuration,
  audioTrim,
  currentTime,
  isPlaying,
  hasVideo,
  videoDuration,
  videoTrim,
  disabled,
  onTogglePlay,
  onSeek,
  onAudioTrimChange,
  onVideoTrimChange,
  onResetTrim,
}: TrimmerBarProps) {
  const [mode, setMode] = useState<'song' | 'video'>('song');
  const [trackW, setTrackW] = useState(1);

  const activeMode: 'song' | 'video' =
    !hasAudio && hasVideo ? 'video' : mode === 'video' && hasVideo ? 'video' : 'song';
  const isVideo = activeMode === 'video';
  const totalDur = isVideo ? Math.max(0, videoDuration) : Math.max(0, audioDuration);
  const trim = isVideo ? videoTrim : audioTrim;
  const minSpan = isVideo ? MIN_VIDEO_SPAN : MIN_SONG_SPAN;

  const selStart = Math.max(0, Math.min(Math.max(0, totalDur - minSpan), trim.start));
  const selEnd = Math.max(
    Math.min(totalDur, selStart + minSpan),
    Math.min(totalDur, trim.end > 0 ? trim.end : totalDur),
  );
  const isTrimmed = totalDur > 0 && (selStart > 0.05 || totalDur - selEnd > 0.08);
  const selLen = Math.max(0, selEnd - selStart);

  const startPct = totalDur > 0 ? (selStart / totalDur) * 100 : 0;
  const endPct = totalDur > 0 ? (selEnd / totalDur) * 100 : 100;
  const playheadPct =
    !isVideo && totalDur > 0 ? Math.max(0, Math.min(100, (currentTime / totalDur) * 100)) : 0;

  const stateRef = useRef({
    trackW,
    totalDur,
    selStart,
    selEnd,
    minSpan,
    isVideo,
    disabled,
    onAudioTrimChange,
    onVideoTrimChange,
    onSeek,
  });
  stateRef.current = {
    trackW,
    totalDur,
    selStart,
    selEnd,
    minSpan,
    isVideo,
    disabled,
    onAudioTrimChange,
    onVideoTrimChange,
    onSeek,
  };

  const startBaseRef = useRef(0);
  const endBaseRef = useRef(0);

  const startHandlePan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !stateRef.current.disabled,
        onMoveShouldSetPanResponder: () => !stateRef.current.disabled,
        onPanResponderGrant: () => {
          startBaseRef.current = stateRef.current.selStart;
        },
        onPanResponderMove: (_, gs) => {
          const s = stateRef.current;
          if (s.totalDur <= 0 || s.trackW <= 1) return;
          const deltaSec = (gs.dx / s.trackW) * s.totalDur;
          const next = Math.max(0, Math.min(s.selEnd - s.minSpan, startBaseRef.current + deltaSec));
          const rounded = Number(next.toFixed(2));
          if (s.isVideo) {
            s.onVideoTrimChange({ start: rounded, end: s.selEnd });
          } else {
            s.onAudioTrimChange({ start: rounded, end: s.selEnd });
            s.onSeek(rounded);
          }
        },
      }),
    [],
  );

  const endHandlePan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !stateRef.current.disabled,
        onMoveShouldSetPanResponder: () => !stateRef.current.disabled,
        onPanResponderGrant: () => {
          endBaseRef.current = stateRef.current.selEnd;
        },
        onPanResponderMove: (_, gs) => {
          const s = stateRef.current;
          if (s.totalDur <= 0 || s.trackW <= 1) return;
          const deltaSec = (gs.dx / s.trackW) * s.totalDur;
          const next = Math.min(
            s.totalDur,
            Math.max(s.selStart + s.minSpan, endBaseRef.current + deltaSec),
          );
          const rounded = Number(next.toFixed(2));
          if (s.isVideo) {
            s.onVideoTrimChange({ start: s.selStart, end: rounded });
          } else {
            s.onAudioTrimChange({ start: s.selStart, end: rounded });
            s.onSeek(rounded);
          }
        },
      }),
    [],
  );

  if (!hasAudio && !hasVideo) {
    return null;
  }

  const onTrackLayout = (e: LayoutChangeEvent) => {
    setTrackW(Math.max(1, e.nativeEvent.layout.width));
  };

  const handleTrackPress = (evt: { nativeEvent: { locationX: number } }) => {
    if (disabled || totalDur <= 0 || (!hasAudio && !isVideo)) return;
    const frac = Math.max(0, Math.min(1, evt.nativeEvent.locationX / trackW));
    onSeek(frac * totalDur);
  };

  return (
    <View style={styles.wrap}>
      {/* Row 1: Play + Time + Optional Song/Video Switch + Reset */}
      <View style={styles.topRow}>
        <View style={styles.controlsRight}>
          <Pressable
            onPress={onTogglePlay}
            disabled={(!hasAudio && !hasVideo) || disabled}
            style={[styles.playBtn, ((!hasAudio && !hasVideo) || disabled) && styles.btnDisabled]}
          >
            <Text style={styles.playIcon}>{isPlaying ? '❚❚' : '▶'}</Text>
          </Pressable>
          <Text style={styles.timeText}>
            {isVideo
              ? `${formatTimeDisplay(selStart)} – ${formatTimeDisplay(selEnd)}`
              : `${formatTimeDisplay(currentTime)} / ${formatTimeDisplay(totalDur)}`}
          </Text>
        </View>

        <View style={styles.controlsLeft}>
          {isTrimmed && (
            <Pressable
              onPress={() => onResetTrim(activeMode)}
              disabled={disabled}
              style={styles.resetBtn}
            >
              <Text style={styles.resetText}>کامل</Text>
            </Pressable>
          )}
          {hasVideo && hasAudio && (
            <View style={styles.switchWrap}>
              <Pressable
                onPress={() => setMode('song')}
                style={[styles.switchPill, activeMode === 'song' && styles.switchPillActive]}
              >
                <Text style={[styles.switchText, activeMode === 'song' && styles.switchTextActive]}>
                  آهنگ
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setMode('video')}
                style={[styles.switchPill, activeMode === 'video' && styles.switchPillActiveAmber]}
              >
                <Text
                  style={[styles.switchText, activeMode === 'video' && styles.switchTextActive]}
                >
                  ویدیو
                </Text>
              </Pressable>
            </View>
          )}
        </View>
      </View>

      {/* Row 2: Visual Thumb Trimmer Track (always LTR so drag directions match visually) */}
      <View style={styles.trackContainer} onLayout={onTrackLayout}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleTrackPress}>
          <View style={styles.trackBg}>
            {/* Decorative clean waveform bars */}
            <View style={styles.barsRow}>
              {Array.from({ length: 36 }).map((_, i) => {
                const h = 24 + ((i * 37) % 58);
                return (
                  <View
                    key={i}
                    style={[
                      styles.bar,
                      {
                        height: `${h}%`,
                        backgroundColor: isVideo ? '#52525b' : '#3f3f46',
                      },
                    ]}
                  />
                );
              })}
            </View>
          </View>
        </Pressable>

        {/* Active highlighted selection */}
        <View
          pointerEvents="none"
          style={[
            styles.selection,
            {
              left: `${startPct}%`,
              width: `${Math.max(2, endPct - startPct)}%`,
              borderColor: isVideo ? '#fbbf24' : '#38bdf8',
              backgroundColor: isVideo ? 'rgba(251,191,36,0.14)' : 'rgba(56,189,248,0.14)',
            },
          ]}
        />

        {/* Dimmed left & right cut tails */}
        <View pointerEvents="none" style={[styles.dimTail, { left: 0, width: `${startPct}%` }]} />
        <View
          pointerEvents="none"
          style={[styles.dimTail, { left: `${endPct}%`, width: `${100 - endPct}%` }]}
        />

        {/* Playhead line (song mode) */}
        {!isVideo && (
          <View
            pointerEvents="none"
            style={[styles.playhead, { left: `${playheadPct}%` }]}
          />
        )}

        {/* Big thumb start handle */}
        <View
          {...startHandlePan.panHandlers}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 6 }}
          style={[
            styles.handle,
            {
              left: `${startPct}%`,
              backgroundColor: isVideo ? '#fbbf24' : '#38bdf8',
            },
          ]}
        >
          <View style={styles.handleGrip} />
        </View>

        {/* Big thumb end handle */}
        <View
          {...endHandlePan.panHandlers}
          hitSlop={{ top: 10, bottom: 10, left: 6, right: 10 }}
          style={[
            styles.handle,
            {
              left: `${endPct}%`,
              marginLeft: -22,
              backgroundColor: isVideo ? '#fbbf24' : '#38bdf8',
            },
          ]}
        >
          <View style={styles.handleGrip} />
        </View>
      </View>

      {/* Row 3: Selection duration readout */}
      <View style={styles.metaRow}>
        <Text style={styles.metaText}>شروع: {formatTimeDisplay(selStart)}</Text>
        <Text style={[styles.metaAccent, { color: isVideo ? '#fbbf24' : '#38bdf8' }]}>
          بخش انتخابی: {formatTimeDisplay(selLen)}
        </Text>
        <Text style={styles.metaText}>پایان: {formatTimeDisplay(selEnd)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: '#0d0e14',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 6,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  controlsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  controlsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  playBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#38bdf8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnDisabled: {
    opacity: 0.45,
  },
  playIcon: {
    color: '#090a0e',
    fontSize: 13,
    fontWeight: '700',
  },
  timeText: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 12,
    color: '#e4e4e7',
    writingDirection: 'ltr',
  },
  resetBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  resetText: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 11,
    color: '#e4e4e7',
  },
  switchWrap: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: 10,
    padding: 2,
    gap: 2,
  },
  switchPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  switchPillActive: {
    backgroundColor: '#38bdf8',
  },
  switchPillActiveAmber: {
    backgroundColor: '#fbbf24',
  },
  switchText: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 11,
    color: '#a1a1aa',
  },
  switchTextActive: {
    color: '#090a0e',
  },
  trackContainer: {
    height: 44,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#18181f',
    position: 'relative',
    direction: 'ltr',
  },
  trackBg: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: '70%',
  },
  bar: {
    width: 3,
    borderRadius: 2,
  },
  dimTail: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.58)',
  },
  selection: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderTopWidth: 2,
    borderBottomWidth: 2,
  },
  playhead: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: '#ffffff',
  },
  handle: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 22,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handleGrip: {
    width: 3,
    height: 18,
    borderRadius: 2,
    backgroundColor: '#090a0e',
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  metaText: {
    fontFamily: 'Vazirmatn',
    fontSize: 10,
    color: '#71717a',
  },
  metaAccent: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 11,
  },
});
