import React, { useMemo, useRef, useState } from 'react';
import {
  Image,
  LayoutChangeEvent,
  PanResponder,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { VideoView, type VideoPlayer } from 'expo-video';
import type {
  BoxPosition,
  LogoRegion,
  SelectedVisualMedia,
  SubtitleCue,
  TextOverlay,
  TrackStyle,
} from '../types/studio';
import { resolvePreviewFontName } from '../utils/fonts';
import { resolveTextDirection } from '../utils/subtitleParser';

interface PreviewStageProps {
  media: SelectedVisualMedia | null;
  primaryPlayer: VideoPlayer;
  secondaryPlayer: VideoPlayer;
  secondaryOpacity: number;
  activeOriginalCue: SubtitleCue | null;
  originalOpacity: number;
  originalStyle: TrackStyle;
  originalPos: BoxPosition;
  activeTranslationCue: SubtitleCue | null;
  translationOpacity: number;
  translationStyle: TrackStyle;
  translationPos: BoxPosition;
  visibleOverlays: TextOverlay[];
  logoRegions: LogoRegion[];
  selectedLogoRegionId: string | null;
  selectedLayerId: string | null;
  onSelectLogoRegion: (id: string | null) => void;
  onUpdateLogoRegion: (id: string, patch: Partial<LogoRegion>) => void;
  onSelectLayer: (id: string | null) => void;
  onMoveOriginal: (pos: BoxPosition) => void;
  onMoveTranslation: (pos: BoxPosition) => void;
  onMoveOverlay: (id: string, pos: BoxPosition) => void;
}

interface DraggableTextProps {
  id: string;
  text: string;
  position: BoxPosition;
  style: TrackStyle;
  opacity: number;
  direction: 'auto' | 'rtl' | 'ltr';
  stageWidth: number;
  stageHeight: number;
  selected: boolean;
  onSelect: () => void;
  onMove: (pos: BoxPosition) => void;
}

function hexToRgba(hex: string, alpha01: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, alpha01))})`;
}

function DraggableText({
  text,
  position,
  style,
  opacity,
  direction,
  stageWidth,
  stageHeight,
  selected,
  onSelect,
  onMove,
}: DraggableTextProps) {
  const [measured, setMeasured] = useState({ w: 0, h: 0 });
  const startPosRef = useRef<BoxPosition>(position);
  const stageRef = useRef({ w: stageWidth, h: stageHeight });
  stageRef.current = { w: stageWidth, h: stageHeight };
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const posRef = useRef(position);
  posRef.current = position;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, gs) => Math.abs(gs.dx) > 2 || Math.abs(gs.dy) > 2,
        onPanResponderGrant: () => {
          startPosRef.current = { ...posRef.current };
          onSelectRef.current();
        },
        onPanResponderMove: (_, gs) => {
          const { w, h } = stageRef.current;
          if (w <= 1 || h <= 1) return;
          const nextX = Math.max(0.08, Math.min(0.92, startPosRef.current.x + gs.dx / w));
          const nextY = Math.max(0.08, Math.min(0.92, startPosRef.current.y + gs.dy / h));
          onMoveRef.current({ x: nextX, y: nextY });
        },
      }),
    [],
  );

  if (!text.trim() || opacity <= 0.01) return null;

  const refScale = Math.min(stageWidth, stageHeight) / 1080;
  const fontSize = Math.max(11, style.fontSize * refScale * 1.15);
  const isRtl = resolveTextDirection(text, direction, true);
  const isTall =
    style.fontFamily === 'IranNastaliq' ||
    style.fontFamily === 'Gulzar' ||
    style.fontFamily === 'Noto Nastaliq Urdu';

  const padX = style.paddingX * refScale;
  const padY = style.paddingY * refScale + (isTall ? fontSize * 0.22 : 0);
  const radius = style.borderRadius * refScale;
  const boxBg =
    style.boxOpacity > 0.5 ? hexToRgba(style.boxColor, style.boxOpacity / 100) : 'transparent';

  return (
    <View
      {...panResponder.panHandlers}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (Math.abs(width - measured.w) > 1 || Math.abs(height - measured.h) > 1) {
          setMeasured({ w: width, h: height });
        }
      }}
      style={[
        styles.draggableAnchor,
        {
          left: position.x * stageWidth - measured.w / 2,
          top: position.y * stageHeight - measured.h / 2,
          maxWidth: stageWidth * 0.88,
          opacity: measured.w > 0 ? opacity : 0,
          backgroundColor: boxBg,
          paddingHorizontal: padX,
          paddingVertical: padY,
          borderRadius: radius,
          borderWidth: selected ? 1.5 : 0,
          borderColor: selected ? '#38bdf8' : 'transparent',
        },
      ]}
    >
      <Text
        style={[
          styles.overlayText,
          {
            fontFamily: resolvePreviewFontName(style.fontFamily, style.fontWeight),
            fontSize,
            lineHeight: isTall ? fontSize * 1.95 : fontSize * 1.45,
            color: style.textColor,
            writingDirection: isRtl ? 'rtl' : 'ltr',
            textShadowColor: style.textShadow ? 'rgba(0,0,0,0.85)' : 'transparent',
            textShadowOffset: { width: 0, height: style.textShadow ? Math.max(1, fontSize * 0.08) : 0 },
            textShadowRadius: style.textShadow ? Math.max(2, fontSize * 0.22) : 0,
          },
        ]}
      >
        {text.trim()}
      </Text>
    </View>
  );
}

function LogoBoxOverlay({
  region,
  stageWidth,
  stageHeight,
  selected,
  onSelect,
  onUpdate,
}: {
  region: LogoRegion;
  stageWidth: number;
  stageHeight: number;
  selected: boolean;
  onSelect: () => void;
  onUpdate: (patch: Partial<LogoRegion>) => void;
}) {
  const regionRef = useRef(region);
  regionRef.current = region;
  const stageRef = useRef({ w: stageWidth, h: stageHeight });
  stageRef.current = { w: stageWidth, h: stageHeight };
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;

  const baseRef = useRef(region);

  const movePan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, gs) => Math.abs(gs.dx) > 2 || Math.abs(gs.dy) > 2,
        onPanResponderGrant: () => {
          baseRef.current = { ...regionRef.current };
          onSelectRef.current();
        },
        onPanResponderMove: (_, gs) => {
          const { w, h } = stageRef.current;
          if (w <= 1 || h <= 1) return;
          const nx = Math.max(0, Math.min(1 - baseRef.current.width, baseRef.current.x + gs.dx / w));
          const ny = Math.max(
            0,
            Math.min(1 - baseRef.current.height, baseRef.current.y + gs.dy / h),
          );
          onUpdateRef.current({ x: Number(nx.toFixed(4)), y: Number(ny.toFixed(4)) });
        },
      }),
    [],
  );

  const resizePan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          baseRef.current = { ...regionRef.current };
          onSelectRef.current();
        },
        onPanResponderMove: (_, gs) => {
          const { w, h } = stageRef.current;
          if (w <= 1 || h <= 1) return;
          const nw = Math.max(
            0.05,
            Math.min(1 - baseRef.current.x, baseRef.current.width + gs.dx / w),
          );
          const nh = Math.max(
            0.04,
            Math.min(1 - baseRef.current.y, baseRef.current.height + gs.dy / h),
          );
          onUpdateRef.current({ width: Number(nw.toFixed(4)), height: Number(nh.toFixed(4)) });
        },
      }),
    [],
  );

  const accent = region.mode === 'blur' ? '#fbbf24' : '#38bdf8';

  return (
    <View
      {...movePan.panHandlers}
      style={[
        styles.logoBox,
        {
          left: region.x * stageWidth,
          top: region.y * stageHeight,
          width: Math.max(24, region.width * stageWidth),
          height: Math.max(18, region.height * stageHeight),
          borderColor: selected ? accent : 'rgba(255,255,255,0.7)',
          backgroundColor:
            region.mode === 'blur' ? 'rgba(251,191,36,0.18)' : 'rgba(56,189,248,0.16)',
        },
      ]}
    >
      <Text style={[styles.logoLabel, { backgroundColor: accent }]}>
        {region.mode === 'blur' ? 'تار' : 'حذف لوگو'}
      </Text>
      <View
        {...resizePan.panHandlers}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        style={[styles.resizeHandle, { backgroundColor: accent }]}
      />
    </View>
  );
}

export function PreviewStage({
  media,
  primaryPlayer,
  secondaryPlayer,
  secondaryOpacity,
  activeOriginalCue,
  originalOpacity,
  originalStyle,
  originalPos,
  activeTranslationCue,
  translationOpacity,
  translationStyle,
  translationPos,
  visibleOverlays,
  logoRegions,
  selectedLogoRegionId,
  selectedLayerId,
  onSelectLogoRegion,
  onUpdateLogoRegion,
  onSelectLayer,
  onMoveOriginal,
  onMoveTranslation,
  onMoveOverlay,
}: PreviewStageProps) {
  const [box, setBox] = useState({ w: 0, h: 0 });

  const onContainerLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setBox({ w: width, h: height });
    }
  };

  // Fit exact native aspect ratio inside container with ZERO crop, ZERO blur, ZERO distortion
  const ratio = media && media.width > 0 && media.height > 0 ? media.width / media.height : 9 / 16;
  let stageW = box.w;
  let stageH = box.h;
  if (box.w > 0 && box.h > 0) {
    if (box.w / box.h > ratio) {
      stageH = box.h;
      stageW = stageH * ratio;
    } else {
      stageW = box.w;
      stageH = stageW / ratio;
    }
  }

  return (
    <View style={styles.outer} onLayout={onContainerLayout}>
      {stageW > 0 && stageH > 0 && (
        <View style={[styles.stage, { width: stageW, height: stageH }]}>
          {!media ? (
            <View style={styles.placeholder}>
              <Text style={styles.placeholderTitle}>عکس یا ویدیو را انتخاب کنید</Text>
              <Text style={styles.placeholderHint}>خروجی دقیقاً هم‌اندازه فایل شما و بدون برش</Text>
            </View>
          ) : media.kind === 'video' ? (
            <>
              <VideoView
                player={primaryPlayer}
                style={StyleSheet.absoluteFill}
                contentFit="contain"
                nativeControls={false}
              />
              {secondaryOpacity > 0.01 && (
                <View style={[StyleSheet.absoluteFill, { opacity: secondaryOpacity }]} pointerEvents="none">
                  <VideoView
                    player={secondaryPlayer}
                    style={StyleSheet.absoluteFill}
                    contentFit="contain"
                    nativeControls={false}
                  />
                </View>
              )}
            </>
          ) : (
            <Image
              source={{ uri: media.uri }}
              style={StyleSheet.absoluteFill}
              resizeMode="contain"
            />
          )}

          {/* Drag-anywhere text & logo removal overlays (LTR coordinate space to match native exporter) */}
          <View style={styles.overlayLayer} pointerEvents="box-none">
            {logoRegions.map((region) => (
              <LogoBoxOverlay
                key={region.id}
                region={region}
                stageWidth={stageW}
                stageHeight={stageH}
                selected={selectedLogoRegionId === region.id}
                onSelect={() => onSelectLogoRegion(region.id)}
                onUpdate={(patch) => onUpdateLogoRegion(region.id, patch)}
              />
            ))}

            {activeOriginalCue && (
              <DraggableText
                id="original"
                text={activeOriginalCue.text}
                position={originalPos}
                style={originalStyle}
                opacity={originalOpacity}
                direction="auto"
                stageWidth={stageW}
                stageHeight={stageH}
                selected={selectedLayerId === 'original'}
                onSelect={() => onSelectLayer('original')}
                onMove={onMoveOriginal}
              />
            )}

            {activeTranslationCue && (
              <DraggableText
                id="translation"
                text={activeTranslationCue.text}
                position={translationPos}
                style={translationStyle}
                opacity={translationOpacity}
                direction="auto"
                stageWidth={stageW}
                stageHeight={stageH}
                selected={selectedLayerId === 'translation'}
                onSelect={() => onSelectLayer('translation')}
                onMove={onMoveTranslation}
              />
            )}

            {visibleOverlays.map((ov) => (
              <DraggableText
                key={ov.id}
                id={ov.id}
                text={ov.text}
                position={ov.position}
                style={ov.style}
                opacity={1}
                direction={ov.direction}
                stageWidth={stageW}
                stageHeight={stageH}
                selected={selectedLayerId === ov.id}
                onSelect={() => onSelectLayer(ov.id)}
                onMove={(pos) => onMoveOverlay(ov.id, pos)}
              />
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    flex: 1,
    minHeight: 200,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#050609',
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  stage: {
    backgroundColor: '#090a0e',
    borderRadius: 14,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    gap: 8,
  },
  placeholderTitle: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 14,
    color: '#e4e4e7',
    textAlign: 'center',
  },
  placeholderHint: {
    fontFamily: 'Vazirmatn',
    fontSize: 11,
    color: '#71717a',
    textAlign: 'center',
  },
  overlayLayer: {
    ...StyleSheet.absoluteFillObject,
    direction: 'ltr',
  },
  draggableAnchor: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlayText: {
    textAlign: 'center',
  },
  logoBox: {
    position: 'absolute',
    borderWidth: 2,
    borderStyle: 'dashed',
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoLabel: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 9,
    color: '#090a0e',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 999,
    overflow: 'hidden',
  },
  resizeHandle: {
    position: 'absolute',
    right: -8,
    bottom: -8,
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: '#090a0e',
  },
});
