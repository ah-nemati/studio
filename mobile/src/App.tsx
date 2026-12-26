import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useVideoPlayer } from 'expo-video';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';

import {
  cancelExport,
  exportVideo,
  probeMedia,
  subscribeExportProgress,
} from '../modules/lyricforge-exporter';
import {
  computeMatchedOutputDimensions,
  DEFAULT_ORIGINAL_STYLE,
  DEFAULT_POSITIONS,
  DEFAULT_TRANSLATION_STYLE,
  getMaxSafeVideoTime,
  type BackgroundMediaType,
  type BoxPosition,
  type LogoRegion,
  type SelectedAudio,
  type SelectedVisualMedia,
  type TextOverlay,
  type TrackStyle,
  type TrimRange,
  type VideoTailRepeatMode,
} from './types/studio';
import { BUNDLED_FONT_ASSETS } from './utils/fonts';
import {
  AUDIO_MIME_TYPES,
  IMAGE_MIME_TYPES,
  isAllowedAudioName,
  isAllowedImageName,
  isAllowedSubtitleName,
  isAllowedVideoOrGifName,
  isGifName,
  SUBTITLE_MIME_TYPES,
  VIDEO_AND_GIF_MIME_TYPES,
} from './utils/mediaFormats';
import { getActiveCue, getCueFadeOpacity, parseSubtitles } from './utils/subtitleParser';
import { PreviewStage } from './components/PreviewStage';
import { TrimmerBar } from './components/TrimmerBar';
import { MediaPanel } from './components/MediaPanel';
import { TextPanel } from './components/TextPanel';
import { FontPanel } from './components/FontPanel';
import { ExportModal, type ExportUiState } from './components/ExportModal';

type BottomTab = 'media' | 'text' | 'font';

const DEFAULT_CROSSFADE_SEC = 0.85;

function smoothstep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

function StudioApp() {
  const [fontsLoaded] = useFonts(BUNDLED_FONT_ASSETS);

  const [activeTab, setActiveTab] = useState<BottomTab>('media');
  const [mediaMode, setMediaMode] = useState<BackgroundMediaType>('video');
  const [audio, setAudio] = useState<SelectedAudio | null>(null);
  const [media, setMedia] = useState<SelectedVisualMedia | null>(null);
  const [tailRepeat, setTailRepeat] = useState<VideoTailRepeatMode>('loop');
  const [mediaError, setMediaError] = useState<string | null>(null);

  const [audioTrim, setAudioTrim] = useState<TrimRange>({ start: 0, end: 0 });
  const [videoTrim, setVideoTrim] = useState<TrimRange>({ start: 0, end: 0 });

  const [originalRaw, setOriginalRaw] = useState('');
  const [originalHint, setOriginalHint] = useState<string | undefined>(undefined);
  const [translationRaw, setTranslationRaw] = useState('');
  const [translationHint, setTranslationHint] = useState<string | undefined>(undefined);

  const [originalStyle, setOriginalStyle] = useState<TrackStyle>(DEFAULT_ORIGINAL_STYLE);
  const [translationStyle, setTranslationStyle] = useState<TrackStyle>(DEFAULT_TRANSLATION_STYLE);
  const [originalPos, setOriginalPos] = useState<BoxPosition>(DEFAULT_POSITIONS.original);
  const [translationPos, setTranslationPos] = useState<BoxPosition>(DEFAULT_POSITIONS.translation);

  const [overlays, setOverlays] = useState<TextOverlay[]>([]);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>('original');
  const [logoRegions, setLogoRegions] = useState<LogoRegion[]>([]);
  const [selectedLogoRegionId, setSelectedLogoRegionId] = useState<string | null>(null);

  const [secondaryOpacity, setSecondaryOpacity] = useState(0);

  const [exportState, setExportState] = useState<ExportUiState>({
    visible: false,
    status: 'exporting',
    percent: 0,
    stage: 'preparing',
    outWidth: 1080,
    outHeight: 1920,
    durationSec: 0,
    errorMessage: null,
    result: null,
  });

  const isExporting = exportState.visible && exportState.status === 'exporting';

  const audioPlayer = useAudioPlayer(audio?.uri ?? null, { updateInterval: 100 });
  const audioStatus = useAudioPlayerStatus(audioPlayer);

  // Dual VideoView players: unmute primaryVideo when no external song is added so the video's original audio plays!
  const primaryVideo = useVideoPlayer(media?.kind === 'video' ? media.uri : null, (p) => {
    p.muted = Boolean(audio);
    p.loop = false;
  });
  const secondaryVideo = useVideoPlayer(media?.kind === 'video' ? media.uri : null, (p) => {
    p.muted = true;
    p.loop = false;
  });

  // Track video-only playback position & play state when no external song is loaded
  const [videoTime, setVideoTime] = useState(0);
  const [videoPlaying, setVideoPlaying] = useState(false);

  useEffect(() => {
    primaryVideo.muted = Boolean(audio);
  }, [audio, primaryVideo]);

  useEffect(() => {
    if (audio || media?.kind !== 'video') {
      setVideoPlaying(false);
      return;
    }
    const id = setInterval(() => {
      setVideoTime(primaryVideo.currentTime || 0);
      setVideoPlaying(Boolean(primaryVideo.playing));
    }, 100);
    return () => clearInterval(id);
  }, [audio, media?.kind, primaryVideo]);

  // Update real duration if audio probe returned 0
  useEffect(() => {
    if (audio && audio.duration <= 0 && audioStatus.duration > 0.2) {
      const dur = audioStatus.duration;
      setAudio((prev) => (prev ? { ...prev, duration: dur } : prev));
      setAudioTrim({ start: 0, end: dur });
    }
  }, [audio, audioStatus.duration]);

  const safeAudioDur = audio?.duration || audioStatus.duration || 0;
  const activeAudioStart = Math.max(0, Math.min(safeAudioDur, audioTrim.start));
  const activeAudioEnd =
    audioTrim.end > activeAudioStart + 0.4 ? Math.min(safeAudioDur, audioTrim.end) : safeAudioDur;
  const hasVideoOnly = !audio && media?.kind === 'video';
  const currentTime = hasVideoOnly ? videoTime : audioStatus.currentTime || 0;
  const isPlaying = hasVideoOnly ? videoPlaying : audioStatus.playing;

  // Enforce song trim boundaries during live preview playback
  useEffect(() => {
    if (!audio || !audioStatus.playing || safeAudioDur <= 0) return;
    if ((audioStatus.currentTime || 0) >= activeAudioEnd - 0.08) {
      audioPlayer.pause();
      audioPlayer.seekTo(activeAudioStart);
    }
  }, [audio, audioStatus.playing, audioStatus.currentTime, activeAudioStart, activeAudioEnd, safeAudioDur, audioPlayer]);

  // Sync dual video decks to song playhead with smooth 0.85s crossfade wrap
  const safeVideoMax = media?.kind === 'video' ? getMaxSafeVideoTime(media.duration) : 0;
  const clipStart = Math.max(0, Math.min(safeVideoMax, videoTrim.start));
  const clipEnd =
    videoTrim.end > clipStart + 0.25 ? Math.min(safeVideoMax, videoTrim.end) : safeVideoMax;
  const clipLen = Math.max(0, clipEnd - clipStart);

  // Enforce video trim end boundary in video-only mode
  useEffect(() => {
    if (!hasVideoOnly || !videoPlaying || clipLen <= 0.1) return;
    if (videoTime >= clipEnd - 0.08) {
      primaryVideo.pause();
      primaryVideo.currentTime = clipStart;
      setVideoTime(clipStart);
      setVideoPlaying(false);
    }
  }, [hasVideoOnly, videoPlaying, videoTime, clipStart, clipEnd, clipLen, primaryVideo]);

  const lastPrimarySeekRef = useRef(-1);
  const lastSecondarySeekRef = useRef(-1);

  useEffect(() => {
    if (!media || media.kind !== 'video' || clipLen <= 0.1) {
      setSecondaryOpacity(0);
      return;
    }

    // In video-only mode, primaryVideo plays natively with its own audio track
    if (!audio) {
      setSecondaryOpacity(0);
      if (secondaryVideo.playing) secondaryVideo.pause();
      return;
    }

    const relSong = Math.max(0, currentTime - activeAudioStart);
    const fadeWindow =
      tailRepeat === 'loop' && clipLen > 2.0
        ? Math.min(DEFAULT_CROSSFADE_SEC, clipLen * 0.2)
        : 0;

    if (tailRepeat === 'hold') {
      const target = Math.min(clipEnd, clipStart + relSong);
      setSecondaryOpacity(0);
      if (isPlaying && relSong < clipLen) {
        if (!primaryVideo.playing) primaryVideo.play();
        if (Math.abs((primaryVideo.currentTime || 0) - target) > 0.35) {
          primaryVideo.currentTime = target;
        }
      } else {
        if (primaryVideo.playing) primaryVideo.pause();
        if (Math.abs(lastPrimarySeekRef.current - target) > 0.08) {
          primaryVideo.currentTime = target;
          lastPrimarySeekRef.current = target;
        }
      }
      if (secondaryVideo.playing) secondaryVideo.pause();
      return;
    }

    // Seamless crossfade loop
    const cycleSpan = Math.max(0.25, clipLen - fadeWindow);
    const localInCycle = relSong % cycleSpan;
    const isInWrap = fadeWindow > 0.05 && relSong >= cycleSpan && localInCycle < fadeWindow;

    if (isInWrap) {
      const alpha = smoothstep(localInCycle / fadeWindow);
      const outTime = Math.max(clipStart, clipEnd - fadeWindow + localInCycle);
      const inTime = clipStart + localInCycle;
      setSecondaryOpacity(alpha);
      if (isPlaying) {
        if (!primaryVideo.playing) primaryVideo.play();
        if (!secondaryVideo.playing) secondaryVideo.play();
        if (Math.abs((primaryVideo.currentTime || 0) - outTime) > 0.35) {
          primaryVideo.currentTime = outTime;
        }
        if (Math.abs((secondaryVideo.currentTime || 0) - inTime) > 0.35) {
          secondaryVideo.currentTime = inTime;
        }
      } else {
        if (primaryVideo.playing) primaryVideo.pause();
        if (secondaryVideo.playing) secondaryVideo.pause();
        if (Math.abs(lastPrimarySeekRef.current - outTime) > 0.08) {
          primaryVideo.currentTime = outTime;
          lastPrimarySeekRef.current = outTime;
        }
        if (Math.abs(lastSecondarySeekRef.current - inTime) > 0.08) {
          secondaryVideo.currentTime = inTime;
          lastSecondarySeekRef.current = inTime;
        }
      }
    } else {
      const target = Math.min(clipEnd, clipStart + localInCycle);
      setSecondaryOpacity(0);
      if (isPlaying) {
        if (!primaryVideo.playing) primaryVideo.play();
        if (secondaryVideo.playing) secondaryVideo.pause();
        if (Math.abs((primaryVideo.currentTime || 0) - target) > 0.35) {
          primaryVideo.currentTime = target;
        }
      } else {
        if (primaryVideo.playing) primaryVideo.pause();
        if (secondaryVideo.playing) secondaryVideo.pause();
        if (Math.abs(lastPrimarySeekRef.current - target) > 0.08) {
          primaryVideo.currentTime = target;
          lastPrimarySeekRef.current = target;
        }
      }
    }
  }, [
    audio,
    media,
    tailRepeat,
    clipStart,
    clipEnd,
    clipLen,
    currentTime,
    activeAudioStart,
    isPlaying,
    primaryVideo,
    secondaryVideo,
  ]);

  // Subscribe to native Media3 export progress events
  useEffect(() => {
    const sub = subscribeExportProgress((ev) => {
      setExportState((prev) =>
        prev.visible && prev.status === 'exporting'
          ? { ...prev, percent: ev.percent, stage: ev.stage }
          : prev,
      );
    });
    return () => sub.remove();
  }, []);

  // Parsed subtitles
  const originalParsed = useMemo(
    () => parseSubtitles(originalRaw, originalHint, safeAudioDur || undefined),
    [originalRaw, originalHint, safeAudioDur],
  );
  const translationParsed = useMemo(
    () => parseSubtitles(translationRaw, translationHint, safeAudioDur || undefined),
    [translationRaw, translationHint, safeAudioDur],
  );

  const activeOriginalCue = useMemo(
    () => getActiveCue(originalParsed.cues, currentTime),
    [originalParsed.cues, currentTime],
  );
  const activeTranslationCue = useMemo(
    () => getActiveCue(translationParsed.cues, currentTime),
    [translationParsed.cues, currentTime],
  );

  const originalOpacity = activeOriginalCue ? getCueFadeOpacity(activeOriginalCue, currentTime) : 0;
  const translationOpacity = activeTranslationCue
    ? getCueFadeOpacity(activeTranslationCue, currentTime)
    : 0;

  const visibleOverlays = useMemo(
    () =>
      overlays.filter((ov) =>
        ov.alwaysVisible ? true : currentTime >= ov.startTime && currentTime <= ov.endTime,
      ),
    [overlays, currentTime],
  );

  // Pickers
  const handlePickAudio = useCallback(async () => {
    setMediaError(null);
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: AUDIO_MIME_TYPES,
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      if (!isAllowedAudioName(asset.name, asset.mimeType)) {
        setMediaError('فقط فایل‌های صوتی MP3 / WAV / M4A / AAC / OGG / FLAC مجاز هستند.');
        return;
      }
      const probe = await probeMedia(asset.uri, 'audio').catch(() => ({
        durationMs: 0,
        width: 0,
        height: 0,
        mimeType: '',
        isAnimatedGif: false,
      }));
      const dur = probe.durationMs > 0 ? probe.durationMs / 1000 : 0;
      setAudio({
        uri: asset.uri,
        name: asset.name,
        size: asset.size ?? 0,
        duration: dur,
      });
      setAudioTrim({ start: 0, end: dur });
      Haptics.selectionAsync().catch(() => {});
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'خطا در انتخاب فایل آهنگ.');
    }
  }, []);

  const loadVisualAsset = useCallback(
    async (uri: string, name: string, mime: string | null | undefined, mode: BackgroundMediaType) => {
      if (mode === 'image') {
        if (!isAllowedImageName(name, mime)) {
          setMediaError('فقط عکس‌های JPG / JPEG / PNG / WebP مجاز هستند.');
          return;
        }
      } else if (!isAllowedVideoOrGifName(name, mime)) {
        setMediaError('فقط ویدیوهای MP4 / MOV / WebM / MKV و فایل‌های GIF مجاز هستند.');
        return;
      }

      const isGif = isGifName(name, mime);
      const probe = await probeMedia(uri, isGif ? 'image' : mode === 'image' ? 'image' : 'video');
      const kind: 'image' | 'video' | 'gif' =
        probe.isAnimatedGif || isGif ? 'gif' : mode === 'image' ? 'image' : 'video';
      const durSec = probe.durationMs > 0 ? probe.durationMs / 1000 : 0;

      setMedia({
        uri,
        name,
        kind,
        width: probe.width || 1080,
        height: probe.height || 1920,
        duration: durSec,
      });
      if (kind === 'video') {
        setVideoTrim({ start: 0, end: getMaxSafeVideoTime(durSec) });
      }
      setMediaError(null);
      Haptics.selectionAsync().catch(() => {});
    },
    [],
  );

  const handlePickFromGallery = useCallback(
    async (mode: BackgroundMediaType) => {
      setMediaError(null);
      try {
        const res = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: mode === 'video' ? ['videos'] : ['images'],
          allowsEditing: false,
          quality: 1,
        });
        if (res.canceled || !res.assets?.[0]) return;
        const a = res.assets[0];
        const fallbackName = a.fileName ?? `media.${mode === 'video' ? 'mp4' : 'jpg'}`;
        await loadVisualAsset(a.uri, fallbackName, a.mimeType, mode);
      } catch (err) {
        setMediaError(err instanceof Error ? err.message : 'خطا در انتخاب از گالری.');
      }
    },
    [loadVisualAsset],
  );

  const handlePickFromFiles = useCallback(
    async (mode: BackgroundMediaType) => {
      setMediaError(null);
      try {
        const res = await DocumentPicker.getDocumentAsync({
          type: mode === 'video' ? VIDEO_AND_GIF_MIME_TYPES : IMAGE_MIME_TYPES,
          copyToCacheDirectory: true,
          multiple: false,
        });
        if (res.canceled || !res.assets?.[0]) return;
        const a = res.assets[0];
        await loadVisualAsset(a.uri, a.name, a.mimeType, mode);
      } catch (err) {
        setMediaError(err instanceof Error ? err.message : 'خطا در انتخاب فایل.');
      }
    },
    [loadVisualAsset],
  );

  const handlePickSubtitleFile = useCallback(async (track: 'original' | 'translation') => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: SUBTITLE_MIME_TYPES,
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const a = res.assets[0];
      if (!isAllowedSubtitleName(a.name)) {
        Alert.alert('فرمت نامعتبر', 'فقط فایل‌های SRT / VTT / LRC پشتیبانی می‌شوند.');
        return;
      }
      const response = await fetch(a.uri);
      const raw = await response.text();
      if (track === 'original') {
        setOriginalRaw(raw);
        setOriginalHint(a.name);
      } else {
        setTranslationRaw(raw);
        setTranslationHint(a.name);
      }
      Haptics.selectionAsync().catch(() => {});
    } catch {
      Alert.alert('خطا', 'خواندن فایل زیرنویس ناموفق بود.');
    }
  }, []);

  const handleTogglePlay = useCallback(() => {
    if (audio) {
      if (isPlaying) {
        audioPlayer.pause();
      } else {
        if (currentTime < activeAudioStart || currentTime >= activeAudioEnd - 0.1) {
          audioPlayer.seekTo(activeAudioStart);
        }
        audioPlayer.play();
      }
      return;
    }
    if (media?.kind === 'video') {
      if (videoPlaying) {
        primaryVideo.pause();
        setVideoPlaying(false);
      } else {
        if (videoTime < clipStart || videoTime >= clipEnd - 0.1) {
          primaryVideo.currentTime = clipStart;
          setVideoTime(clipStart);
        }
        primaryVideo.play();
        setVideoPlaying(true);
      }
    }
  }, [
    audio,
    media?.kind,
    isPlaying,
    videoPlaying,
    videoTime,
    clipStart,
    clipEnd,
    currentTime,
    activeAudioStart,
    activeAudioEnd,
    audioPlayer,
    primaryVideo,
  ]);

  const handleSeek = useCallback(
    (seconds: number) => {
      if (audio) {
        audioPlayer.seekTo(Math.max(0, Math.min(safeAudioDur, seconds)));
        return;
      }
      if (media?.kind === 'video') {
        const clamped = Math.max(0, Math.min(safeVideoMax, seconds));
        primaryVideo.currentTime = clamped;
        setVideoTime(clamped);
      }
    },
    [audio, media?.kind, safeAudioDur, safeVideoMax, audioPlayer, primaryVideo],
  );

  const handleResetTrim = useCallback(
    (mode: 'song' | 'video') => {
      if (mode === 'video' && media?.kind === 'video') {
        setVideoTrim({ start: 0, end: getMaxSafeVideoTime(media.duration) });
      } else if (safeAudioDur > 0) {
        setAudioTrim({ start: 0, end: safeAudioDur });
      }
    },
    [media, safeAudioDur],
  );

  const canExport = Boolean(media && (media.kind === 'video' || audio));

  const handleStartExport = useCallback(async () => {
    if (!media) {
      setActiveTab('media');
      Alert.alert('عکس یا ویدیو انتخاب نشده', 'ابتدا یک عکس، ویدیو یا GIF انتخاب کنید.');
      return;
    }
    if (!audio && media.kind !== 'video') {
      setActiveTab('media');
      Alert.alert('آهنگ انتخاب نشده', 'برای ساخت ویدیو از روی عکس یا GIF، ابتدا یک آهنگ انتخاب کنید.');
      return;
    }

    audioPlayer.pause();
    primaryVideo.pause();
    secondaryVideo.pause();

    // Android 7–9 gallery save permission check (Android 10+ uses MediaStore scoped storage directly)
    if (Platform.OS === 'android' && Platform.Version < 29) {
      try {
        await MediaLibrary.requestPermissionsAsync(true);
      } catch {
        // Proceed even if denied; user can still share directly
      }
    }

    const useExternalAudio = Boolean(audio);
    const startSec = useExternalAudio ? Math.max(0, activeAudioStart) : Math.max(0, clipStart);
    const endSec = useExternalAudio
      ? activeAudioEnd > startSec + 0.4
        ? activeAudioEnd
        : Math.max(startSec + 1, safeAudioDur)
      : clipEnd > startSec + 0.25
        ? clipEnd
        : Math.max(startSec + 0.5, safeVideoMax);
    const exportDurSec = Math.max(0.5, endSec - startSec);
    const dims = computeMatchedOutputDimensions(media.width, media.height);

    const nameSource = audio?.name || media.name;
    const safeBase = nameSource
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, '-')
      .slice(0, 32);
    const fileName = `${safeBase || 'LyricForge'}-${dims.width}x${dims.height}.mp4`;

    // Shift subtitles & timed overlays relative to trimmed start
    const cuePayloads = [
      ...originalParsed.cues
        .filter((c) => c.endTime > startSec && c.startTime < endSec)
        .map((c) => ({
          id: `orig-${c.id}`,
          text: c.text,
          startMs: Math.max(0, Math.round((c.startTime - startSec) * 1000)),
          endMs: Math.min(Math.round(exportDurSec * 1000), Math.round((c.endTime - startSec) * 1000)),
          track: 'original' as const,
          posX: originalPos.x,
          posY: originalPos.y,
          direction: 'auto' as const,
          style: originalStyle,
        })),
      ...translationParsed.cues
        .filter((c) => c.endTime > startSec && c.startTime < endSec)
        .map((c) => ({
          id: `tr-${c.id}`,
          text: c.text,
          startMs: Math.max(0, Math.round((c.startTime - startSec) * 1000)),
          endMs: Math.min(Math.round(exportDurSec * 1000), Math.round((c.endTime - startSec) * 1000)),
          track: 'translation' as const,
          posX: translationPos.x,
          posY: translationPos.y,
          direction: 'auto' as const,
          style: translationStyle,
        })),
    ];

    const overlayPayloads = overlays
      .filter((ov) => ov.text.trim().length > 0)
      .filter((ov) => ov.alwaysVisible || (ov.endTime > startSec && ov.startTime < endSec))
      .map((ov) => ({
        id: ov.id,
        text: ov.text,
        alwaysVisible: ov.alwaysVisible,
        startMs: ov.alwaysVisible ? 0 : Math.max(0, Math.round((ov.startTime - startSec) * 1000)),
        endMs: ov.alwaysVisible
          ? Math.round(exportDurSec * 1000)
          : Math.min(Math.round(exportDurSec * 1000), Math.round((ov.endTime - startSec) * 1000)),
        posX: ov.position.x,
        posY: ov.position.y,
        direction: ov.direction,
        style: ov.style,
      }));

    setExportState({
      visible: true,
      status: 'exporting',
      percent: 2,
      stage: 'preparing',
      outWidth: dims.width,
      outHeight: dims.height,
      durationSec: exportDurSec,
      errorMessage: null,
      result: null,
    });

    await activateKeepAwakeAsync('export').catch(() => {});
    try {
      const result = await exportVideo({
        audioUri: audio?.uri ?? '',
        audioStartMs: useExternalAudio ? Math.round(startSec * 1000) : 0,
        audioEndMs: useExternalAudio ? Math.round(endSec * 1000) : 0,
        mediaType: media.kind,
        mediaUri: media.uri,
        outputWidth: dims.width,
        outputHeight: dims.height,
        fps: media.kind === 'image' ? 15 : 24,
        videoStartMs: Math.round(clipStart * 1000),
        videoEndMs: Math.round(clipEnd * 1000),
        tailRepeat,
        fileName,
        cues: cuePayloads,
        overlays: overlayPayloads,
        logoRegions: logoRegions.map((r) => ({
          x: r.x,
          y: r.y,
          width: r.width,
          height: r.height,
          mode: r.mode,
          strength: r.strength,
        })),
      });

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setExportState((prev) => ({
        ...prev,
        status: 'done',
        percent: 100,
        stage: 'saving',
        result,
      }));
    } catch (err) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setExportState((prev) => ({
        ...prev,
        status: 'error',
        errorMessage: err instanceof Error ? err.message : 'ساخت ویدیو انجام نشد.',
      }));
    } finally {
      deactivateKeepAwake('export').catch(() => {});
    }
  }, [
    audio,
    media,
    activeAudioStart,
    activeAudioEnd,
    safeAudioDur,
    originalParsed.cues,
    translationParsed.cues,
    originalPos,
    translationPos,
    originalStyle,
    translationStyle,
    overlays,
    logoRegions,
    clipStart,
    clipEnd,
    safeVideoMax,
    tailRepeat,
    audioPlayer,
    primaryVideo,
    secondaryVideo,
  ]);

  const handleCancelExport = useCallback(() => {
    cancelExport();
    deactivateKeepAwake('export').catch(() => {});
    setExportState((prev) => ({ ...prev, visible: false }));
  }, []);

  const handleShare = useCallback(async (localUri: string) => {
    const canShare = await Sharing.isAvailableAsync();
    if (!canShare) {
      Alert.alert('ناموجود', 'امکان اشتراک‌گذاری روی این دستگاه فعال نیست.');
      return;
    }
    await Sharing.shareAsync(localUri, {
      mimeType: 'video/mp4',
      dialogTitle: 'اشتراک‌گذاری ویدیو',
    });
  }, []);

  if (!fontsLoaded) {
    return (
      <View style={styles.loadingWrap}>
        <ActivityIndicator size="large" color="#38bdf8" />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Top Single-Row Header */}
        <View style={styles.header}>
          <Text style={styles.brand}>لیریک‌فورج</Text>
          <Pressable
            onPress={handleStartExport}
            disabled={isExporting || !canExport}
            style={[
              styles.exportBtn,
              (!canExport || isExporting) && styles.exportBtnDisabled,
            ]}
          >
            <Text style={styles.exportBtnText}>خروجی MP4</Text>
          </Pressable>
        </View>

        {/* Live Exact-Aspect Preview */}
        <View style={styles.previewWrap}>
          <PreviewStage
            media={media}
            primaryPlayer={primaryVideo}
            secondaryPlayer={secondaryVideo}
            secondaryOpacity={secondaryOpacity}
            activeOriginalCue={activeOriginalCue}
            originalOpacity={originalOpacity}
            originalStyle={originalStyle}
            originalPos={originalPos}
            activeTranslationCue={activeTranslationCue}
            translationOpacity={translationOpacity}
            translationStyle={translationStyle}
            translationPos={translationPos}
            visibleOverlays={visibleOverlays}
            logoRegions={logoRegions}
            selectedLogoRegionId={selectedLogoRegionId}
            selectedLayerId={selectedLayerId}
            onSelectLogoRegion={setSelectedLogoRegionId}
            onUpdateLogoRegion={(id, patch) =>
              setLogoRegions((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)))
            }
            onSelectLayer={setSelectedLayerId}
            onMoveOriginal={setOriginalPos}
            onMoveTranslation={setTranslationPos}
            onMoveOverlay={(id, pos) =>
              setOverlays((prev) => prev.map((o) => (o.id === id ? { ...o, position: pos } : o)))
            }
          />
        </View>

        {/* Tactile Song & Video Trimmer */}
        <TrimmerBar
          hasAudio={Boolean(audio)}
          audioDuration={safeAudioDur}
          audioTrim={{ start: activeAudioStart, end: activeAudioEnd }}
          currentTime={currentTime}
          isPlaying={isPlaying}
          hasVideo={media?.kind === 'video'}
          videoDuration={safeVideoMax}
          videoTrim={{ start: clipStart, end: clipEnd }}
          disabled={isExporting}
          onTogglePlay={handleTogglePlay}
          onSeek={handleSeek}
          onAudioTrimChange={setAudioTrim}
          onVideoTrimChange={setVideoTrim}
          onResetTrim={handleResetTrim}
        />

        {/* Active Bottom Sheet Panel */}
        <View style={styles.panelWrap}>
          {activeTab === 'media' ? (
            <MediaPanel
              audio={audio}
              media={media}
              mediaMode={mediaMode}
              tailRepeat={tailRepeat}
              logoRegions={logoRegions}
              selectedLogoRegionId={selectedLogoRegionId}
              errorMessage={mediaError}
              disabled={isExporting}
              onPickAudio={handlePickAudio}
              onRemoveAudio={() => {
                audioPlayer.pause();
                setAudio(null);
                setAudioTrim({ start: 0, end: 0 });
              }}
              onMediaModeChange={setMediaMode}
              onPickFromGallery={handlePickFromGallery}
              onPickFromFiles={handlePickFromFiles}
              onRemoveMedia={() => setMedia(null)}
              onTailRepeatChange={setTailRepeat}
              onAddLogoRegion={() => {
                const id = `logo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
                setLogoRegions((prev) => [
                  ...prev,
                  {
                    id,
                    x: Math.max(0.05, 0.72 - prev.length * 0.04),
                    y: Math.max(0.05, 0.82 - prev.length * 0.04),
                    width: 0.22,
                    height: 0.1,
                    mode: 'delogo',
                    strength: 75,
                  },
                ]);
                setSelectedLogoRegionId(id);
              }}
              onUpdateLogoRegion={(id, patch) =>
                setLogoRegions((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)))
              }
              onDeleteLogoRegion={(id) => {
                setLogoRegions((prev) => prev.filter((r) => r.id !== id));
                setSelectedLogoRegionId((cur) => (cur === id ? null : cur));
              }}
              onSelectLogoRegion={setSelectedLogoRegionId}
            />
          ) : activeTab === 'text' ? (
            <TextPanel
              originalRaw={originalRaw}
              originalParsed={originalParsed}
              translationRaw={translationRaw}
              translationParsed={translationParsed}
              overlays={overlays}
              selectedOverlayId={selectedLayerId}
              currentTime={currentTime}
              audioDuration={safeAudioDur}
              audioTrim={{ start: activeAudioStart, end: activeAudioEnd }}
              disabled={isExporting}
              onOriginalChange={(raw, hint) => {
                setOriginalRaw(raw);
                if (hint !== undefined) setOriginalHint(hint);
              }}
              onTranslationChange={(raw, hint) => {
                setTranslationRaw(raw);
                if (hint !== undefined) setTranslationHint(hint);
              }}
              onPickSubtitleFile={handlePickSubtitleFile}
              onAddOverlay={(ov) => setOverlays((prev) => [...prev, ov])}
              onUpdateOverlay={(id, patch) =>
                setOverlays((prev) => prev.map((o) => (o.id === id ? { ...o, ...patch } : o)))
              }
              onDeleteOverlay={(id) => {
                setOverlays((prev) => prev.filter((o) => o.id !== id));
                if (selectedLayerId === id) setSelectedLayerId('original');
              }}
              onSelectOverlay={(id) => setSelectedLayerId(id)}
            />
          ) : (
            <FontPanel
              hasOriginalCues={originalParsed.cues.length > 0}
              hasTranslationCues={translationParsed.cues.length > 0}
              originalStyle={originalStyle}
              translationStyle={translationStyle}
              overlays={overlays}
              selectedTarget={selectedLayerId ?? 'original'}
              disabled={isExporting}
              onSelectTarget={(t) => setSelectedLayerId(t)}
              onChangeOriginalStyle={(patch) => setOriginalStyle((s) => ({ ...s, ...patch }))}
              onChangeTranslationStyle={(patch) =>
                setTranslationStyle((s) => ({ ...s, ...patch }))
              }
              onChangeOverlayStyle={(id, patch) =>
                setOverlays((prev) =>
                  prev.map((o) => (o.id === id ? { ...o, style: { ...o.style, ...patch } } : o)),
                )
              }
            />
          )}
        </View>

        {/* Bottom 3-Tab Navigation */}
        <View style={styles.bottomNav}>
          {(
            [
              { id: 'media', label: 'رسانه', icon: '🎬' },
              { id: 'text', label: 'متن', icon: '✍️' },
              { id: 'font', label: 'فونت', icon: 'آ' },
            ] as { id: BottomTab; label: string; icon: string }[]
          ).map((t) => {
            const active = activeTab === t.id;
            return (
              <Pressable
                key={t.id}
                onPress={() => setActiveTab(t.id)}
                style={[styles.navItem, active && styles.navItemActive]}
              >
                <Text style={[styles.navIcon, active && styles.navIconActive]}>{t.icon}</Text>
                <Text style={[styles.navLabel, active && styles.navLabelActive]}>{t.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <ExportModal
          state={exportState}
          onCancel={handleCancelExport}
          onShare={handleShare}
          onClose={() => setExportState((prev) => ({ ...prev, visible: false }))}
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StudioApp />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loadingWrap: {
    flex: 1,
    backgroundColor: '#090a0e',
    alignItems: 'center',
    justifyContent: 'center',
  },
  safe: {
    flex: 1,
    backgroundColor: '#090a0e',
  },
  flex: {
    flex: 1,
  },
  header: {
    height: 52,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#0d0e14',
    borderBottomWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  brand: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 16,
    color: '#f8fafc',
  },
  exportBtn: {
    backgroundColor: '#38bdf8',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 12,
  },
  exportBtnDisabled: {
    opacity: 0.45,
  },
  exportBtnText: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 13,
    color: '#090a0e',
  },
  previewWrap: {
    flex: 1.05,
    minHeight: 210,
  },
  panelWrap: {
    flex: 1.15,
    backgroundColor: '#090a0e',
  },
  bottomNav: {
    flexDirection: 'row',
    height: 62,
    backgroundColor: '#0d0e14',
    borderTopWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 6,
  },
  navItem: {
    flex: 1,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  navItemActive: {
    backgroundColor: 'rgba(56,189,248,0.16)',
  },
  navIcon: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 15,
    color: '#71717a',
  },
  navIconActive: {
    color: '#38bdf8',
  },
  navLabel: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 11,
    color: '#71717a',
  },
  navLabelActive: {
    color: '#e0f2fe',
  },
});
