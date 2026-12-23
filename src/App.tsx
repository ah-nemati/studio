import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clapperboard,
  Download,
  Image as ImageIcon,
  Languages,
  Loader2,
  Maximize2,
  Palette,
  Pause,
  Play,
  Scissors,
} from 'lucide-react';
import { ExportModal } from './components/ExportModal';
import { PreviewCanvas } from './components/PreviewCanvas';
import { SidebarControls } from './components/SidebarControls';
import { SubtitleEditor } from './components/SubtitleEditor';
import { TimelinePanel } from './components/TimelinePanel';
import { useAudioEngine } from './hooks/useAudioEngine';
import { useBackgroundVideo } from './hooks/useBackgroundVideo';
import type {
  AspectRatioKey,
  BackgroundConfig,
  BackgroundMediaType,
  BoxPosition,
  ExportProgress,
  ExportSettings,
  MediaFileInfo,
  TextDirection,
  TextOverlay,
  TrackKey,
  TrackPositions,
  TrackStyle,
  TrimRange,
  VideoClipSegment,
  VideoTailRepeatMode,
} from './types/studio';
import {
  computeMatchedOutputDimensions,
  DEFAULT_BACKGROUND_CONFIG,
  DEFAULT_EXPORT_SETTINGS,
  DEFAULT_ORIGINAL_STYLE,
  DEFAULT_POSITIONS,
  DEFAULT_TRANSLATION_STYLE,
  FULLSCREEN_OUTPUT,
  getMotionLevel,
} from './types/studio';
import {
  createDemoAudioBlob,
  createDemoBackgroundDataUrl,
  DEMO_ORIGINAL_SRT,
  DEMO_TRANSLATION_SRT,
} from './utils/demoAssets';
import { isAnimatedWebpFile } from './utils/mediaFormats';
import { formatTimeDisplay, parseSubtitles } from './utils/subtitleParser';
import { startVideoExport, type VideoExportController } from './utils/videoExporter';
import {
  buildAutoFilledClips,
  createClipFromSource,
  createVideoClipId,
  DEFAULT_SEAMLESS_CROSSFADE_SECONDS,
  getSequenceCoverageStats,
  layoutVideoSequence,
  reorderVideoClip,
  splitClipAtTimelineTime,
} from './utils/videoTimeline';

type StudioTab = 'media' | 'lyrics' | 'style';

const INITIAL_EXPORT_PROGRESS: ExportProgress = {
  status: 'idle',
  percent: 0,
  currentTime: 0,
  totalDuration: 0,
  clipStart: 0,
  clipEnd: 0,
  width: FULLSCREEN_OUTPUT.width,
  height: FULLSCREEN_OUTPUT.height,
  fps: FULLSCREEN_OUTPUT.fps,
  quality: FULLSCREEN_OUTPUT.quality,
  elapsedMs: 0,
  remainingMs: null,
  mimeType: 'video/mp4',
  fileExtension: 'mp4',
  downloadUrl: null,
  fileName: 'lyric-video-fullscreen.mp4',
  fileSizeBytes: null,
  errorMessage: null,
};

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgObjectUrlRef = useRef<string | null>(null);
  const exportControllerRef = useRef<VideoExportController | null>(null);
  const exportDownloadUrlRef = useRef<string | null>(null);

  const audioEngine = useAudioEngine();
  const videoEngine = useBackgroundVideo();

  const [activeTab, setActiveTab] = useState<StudioTab>('media');
  const aspectRatio: AspectRatioKey = '16:9';
  const [backgroundMode, setBackgroundMode] = useState<BackgroundMediaType>('image');
  const [backgroundConfig, setBackgroundConfig] = useState<BackgroundConfig>(
    DEFAULT_BACKGROUND_CONFIG,
  );
  const [backgroundImage, setBackgroundImage] = useState<HTMLImageElement | null>(null);
  const [backgroundPreviewUrl, setBackgroundPreviewUrl] = useState<string | null>(null);
  const [backgroundInfo, setBackgroundInfo] = useState<MediaFileInfo | null>(null);

  // Multi-clip video sequence state
  const [videoClips, setVideoClips] = useState<VideoClipSegment[]>([]);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [videoStartOffset, setVideoStartOffset] = useState(0);
  const [videoTailRepeat, setVideoTailRepeat] = useState<VideoTailRepeatMode>('loop');

  // Lyrics & Custom Text Overlays
  const [originalRaw, setOriginalRaw] = useState<string>(DEMO_ORIGINAL_SRT);
  const [originalHint, setOriginalHint] = useState<string | undefined>('demo-original.srt');
  const [translationRaw, setTranslationRaw] = useState<string>(DEMO_TRANSLATION_SRT);
  const [translationHint, setTranslationHint] = useState<string | undefined>('demo-persian.srt');
  const [originalDirection, setOriginalDirection] = useState<TextDirection>('auto');
  const [translationDirection, setTranslationDirection] = useState<TextDirection>('auto');
  const [textOverlays, setTextOverlays] = useState<TextOverlay[]>([]);
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);

  const [originalStyle, setOriginalStyle] = useState<TrackStyle>(DEFAULT_ORIGINAL_STYLE);
  const [translationStyle, setTranslationStyle] = useState<TrackStyle>(DEFAULT_TRANSLATION_STYLE);
  const [positions, setPositions] = useState<TrackPositions>(DEFAULT_POSITIONS);

  const [trimRange, setTrimRange] = useState<TrimRange>({ start: 0, end: 0 });
  const [isTrimOpen, setIsTrimOpen] = useState(false);
  const [isPreviewingCut, setIsPreviewingCut] = useState(false);

  const [exportSettings, setExportSettings] = useState<ExportSettings>(DEFAULT_EXPORT_SETTINGS);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress>(INITIAL_EXPORT_PROGRESS);

  const isExporting =
    exportProgress.status === 'preparing' ||
    exportProgress.status === 'rendering' ||
    exportProgress.status === 'finalizing';

  const originalParsed = useMemo(
    () => parseSubtitles(originalRaw, originalHint, audioEngine.duration || undefined),
    [originalRaw, originalHint, audioEngine.duration],
  );

  const translationParsed = useMemo(
    () => parseSubtitles(translationRaw, translationHint, audioEngine.duration || undefined),
    [translationRaw, translationHint, audioEngine.duration],
  );

  const videoLayout = useMemo(
    () => layoutVideoSequence(videoClips, videoStartOffset, videoEngine.sourceDurations),
    [videoClips, videoStartOffset, videoEngine.sourceDurations],
  );

  const hasCustomTrim =
    audioEngine.duration > 0 &&
    (trimRange.start > 0.05 || audioEngine.duration - (trimRange.end || audioEngine.duration) > 0.05);

  const targetSongEnd =
    hasCustomTrim && trimRange.end > 0 ? trimRange.end : audioEngine.duration;

  const videoCoverage = useMemo(
    () => getSequenceCoverageStats(videoLayout, targetSongEnd, videoTailRepeat),
    [videoLayout, targetSongEnd, videoTailRepeat],
  );

  const hasActiveVideo = backgroundMode === 'video' && videoLayout.items.length > 0;

  // Always match the exported frame to the uploaded photo, video, or GIF's exact dimensions
  // so 100% of the media is shown with zero cropping, zero blur, and zero side bars.
  const outputDims = useMemo(() => {
    if (hasActiveVideo) {
      const firstClip = videoLayout.items[0]?.clip;
      const firstSource = firstClip
        ? videoEngine.sources.find((s) => s.id === firstClip.sourceId)
        : undefined;
      if (firstSource?.info.width && firstSource?.info.height) {
        return computeMatchedOutputDimensions(firstSource.info.width, firstSource.info.height);
      }
    }
    if (backgroundImage && backgroundImage.naturalWidth > 0 && backgroundImage.naturalHeight > 0) {
      return computeMatchedOutputDimensions(
        backgroundImage.naturalWidth,
        backgroundImage.naturalHeight,
      );
    }
    return { width: FULLSCREEN_OUTPUT.width, height: FULLSCREEN_OUTPUT.height };
  }, [hasActiveVideo, videoLayout.items, videoEngine.sources, backgroundImage]);

  // Reset trim bounds when a new song loads
  useEffect(() => {
    if (audioEngine.duration > 0) {
      setTrimRange({ start: 0, end: audioEngine.duration });
      setExportSettings((prev) => ({ ...prev, useTrim: false }));
      setIsPreviewingCut(false);
    }
  }, [audioEngine.duration, audioEngine.audioInfo?.name]);

  // Stop cut preview at trim end
  useEffect(() => {
    if (!isPreviewingCut) return;
    if (!audioEngine.isPlaying) {
      setIsPreviewingCut(false);
      return;
    }
    if (audioEngine.currentTime >= trimRange.end - 0.03) {
      audioEngine.pause();
      audioEngine.seek(trimRange.end);
      setIsPreviewingCut(false);
    }
  }, [
    isPreviewingCut,
    audioEngine.isPlaying,
    audioEngine.currentTime,
    audioEngine.pause,
    audioEngine.seek,
    trimRange.end,
  ]);

  const loadImageFromSrc = useCallback(
    (src: string, info: MediaFileInfo, isObjectUrl: boolean) => {
      if (bgObjectUrlRef.current) {
        URL.revokeObjectURL(bgObjectUrlRef.current);
        bgObjectUrlRef.current = null;
      }
      if (isObjectUrl) bgObjectUrlRef.current = src;

      const img = new Image();
      img.onload = () => {
        setBackgroundImage(img);
        setBackgroundPreviewUrl(src);
        setBackgroundInfo({
          ...info,
          width: img.naturalWidth,
          height: img.naturalHeight,
        });
      };
      img.src = src;
    },
    [],
  );

  const loadDemoProject = useCallback(() => {
    videoEngine.clearAllSources();
    setVideoClips([]);
    setSelectedClipId(null);
    setVideoStartOffset(0);
    setVideoTailRepeat('hold');
    setBackgroundMode('image');

    const demoWav = createDemoAudioBlob(24);
    audioEngine.loadAudioBlob(
      demoWav,
      {
        name: 'midnight-echoes-demo.wav',
        size: demoWav.size,
        isDemo: true,
      },
      2.2,
    );

    const demoBg = createDemoBackgroundDataUrl();
    if (demoBg) {
      loadImageFromSrc(
        demoBg,
        {
          name: 'midnight-nebula-demo.jpg',
          size: demoBg.length,
          isDemo: true,
        },
        false,
      );
    }

    setOriginalRaw(DEMO_ORIGINAL_SRT);
    setOriginalHint('demo-original.srt');
    setTranslationRaw(DEMO_TRANSLATION_SRT);
    setTranslationHint('demo-persian.srt');
    setTextOverlays([]);
    setSelectedOverlayId(null);
    setPositions(DEFAULT_POSITIONS);
    setOriginalStyle(DEFAULT_ORIGINAL_STYLE);
    setTranslationStyle(DEFAULT_TRANSLATION_STYLE);
  }, [audioEngine.loadAudioBlob, loadImageFromSrc, videoEngine.clearAllSources]);

  useEffect(() => {
    loadDemoProject();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      if (bgObjectUrlRef.current) URL.revokeObjectURL(bgObjectUrlRef.current);
      if (exportDownloadUrlRef.current) URL.revokeObjectURL(exportDownloadUrlRef.current);
    };
  }, []);

  const handleAddVideoFile = useCallback(
    async (file: File) => {
      const added = await videoEngine.addVideoFile(file);
      if (!added) return;
      setBackgroundMode('video');
      const clip = createClipFromSource(added.id, added.duration, added.info.name);
      setVideoClips((prev) => [...prev, clip]);
      setSelectedClipId(clip.id);
    },
    [videoEngine.addVideoFile],
  );

  const handleBackgroundUpload = useCallback(
    (file: File) => {
      void (async () => {
        if (await isAnimatedWebpFile(file)) {
          await handleAddVideoFile(file);
          return;
        }
        videoEngine.pause();
        setBackgroundMode('image');
        const url = URL.createObjectURL(file);
        loadImageFromSrc(url, { name: file.name, size: file.size, isDemo: false }, true);
      })();
    },
    [loadImageFromSrc, videoEngine.pause, handleAddVideoFile],
  );

  const handleBackgroundRemove = useCallback(() => {
    if (bgObjectUrlRef.current) {
      URL.revokeObjectURL(bgObjectUrlRef.current);
      bgObjectUrlRef.current = null;
    }
    setBackgroundImage(null);
    setBackgroundPreviewUrl(null);
    setBackgroundInfo(null);
  }, []);

  const handleAppendClipFromSource = useCallback(
    (sourceId: string) => {
      const src = videoEngine.sources.find((s) => s.id === sourceId);
      if (!src) return;
      const clip = createClipFromSource(src.id, src.duration, src.info.name);
      setVideoClips((prev) => [...prev, clip]);
      setSelectedClipId(clip.id);
      setBackgroundMode('video');
    },
    [videoEngine.sources],
  );

  const handleRemoveVideoSource = useCallback(
    (sourceId: string) => {
      videoEngine.removeSource(sourceId);
      setVideoClips((prev) => {
        const next = prev.filter((c) => c.sourceId !== sourceId);
        if (next.length === 0) {
          setBackgroundMode('image');
          setSelectedClipId(null);
        } else if (selectedClipId && !next.some((c) => c.id === selectedClipId)) {
          setSelectedClipId(next[0].id);
        }
        return next;
      });
    },
    [videoEngine.removeSource, selectedClipId],
  );

  const handleUpdateClip = useCallback((clipId: string, patch: Partial<VideoClipSegment>) => {
    setVideoClips((prev) =>
      prev.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
    );
  }, []);

  const handleDuplicateClip = useCallback((clipId: string, reversed = false) => {
    setVideoClips((prev) => {
      const idx = prev.findIndex((c) => c.id === clipId);
      if (idx === -1) return prev;
      const original = prev[idx];
      const cloneId = createVideoClipId('clip');
      const clone: VideoClipSegment = {
        ...original,
        id: cloneId,
        direction: reversed
          ? original.direction === 'forward'
            ? 'reverse'
            : 'forward'
          : original.direction,
        crossfadeIn: reversed
          ? 0
          : Math.max(original.crossfadeIn, DEFAULT_SEAMLESS_CROSSFADE_SECONDS),
      };
      setSelectedClipId(cloneId);
      return [...prev.slice(0, idx + 1), clone, ...prev.slice(idx + 1)];
    });
  }, []);

  const handleToggleClipReverse = useCallback((clipId: string) => {
    setVideoClips((prev) =>
      prev.map((c) =>
        c.id === clipId
          ? { ...c, direction: c.direction === 'forward' ? 'reverse' : 'forward' }
          : c,
      ),
    );
  }, []);

  const handleSplitClipAtPlayhead = useCallback(() => {
    const res = splitClipAtTimelineTime(videoClips, videoLayout, audioEngine.currentTime);
    if (!res) return;
    setVideoClips(res.clips);
    setSelectedClipId(res.newSelectedId);
  }, [videoClips, videoLayout, audioEngine.currentTime]);

  const handleMoveClip = useCallback((clipId: string, delta: -1 | 1) => {
    setVideoClips((prev) => {
      const idx = prev.findIndex((c) => c.id === clipId);
      if (idx === -1) return prev;
      return reorderVideoClip(prev, clipId, idx + delta);
    });
  }, []);

  const handleReorderClip = useCallback((clipId: string, targetIndex: number) => {
    setVideoClips((prev) => reorderVideoClip(prev, clipId, targetIndex));
  }, []);

  const handleDeleteClip = useCallback(
    (clipId: string) => {
      setVideoClips((prev) => {
        if (prev.length <= 1) return prev;
        const next = prev.filter((c) => c.id !== clipId);
        if (selectedClipId === clipId) {
          setSelectedClipId(next[0]?.id ?? null);
        }
        return next;
      });
    },
    [selectedClipId],
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isExporting || isExportModalOpen) return;
      const target = event.target as HTMLElement | null;
      const isEditingText =
        target &&
        (target.tagName === 'TEXTAREA' ||
          target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (isEditingText) return;

      if (event.code === 'Space') {
        if (target?.tagName === 'BUTTON') return;
        event.preventDefault();
        setIsPreviewingCut(false);
        void audioEngine.togglePlayPause();
        return;
      }

      if (backgroundMode === 'video' && videoClips.length > 0 && selectedClipId) {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd') {
          event.preventDefault();
          handleDuplicateClip(selectedClipId, false);
        } else if (
          ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'b') ||
          (!event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase() === 's')
        ) {
          event.preventDefault();
          handleSplitClipAtPlayhead();
        } else if (
          (event.key === 'Delete' || event.key === 'Backspace') &&
          videoClips.length > 1
        ) {
          event.preventDefault();
          handleDeleteClip(selectedClipId);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    audioEngine.togglePlayPause,
    isExporting,
    isExportModalOpen,
    backgroundMode,
    videoClips.length,
    selectedClipId,
    handleDuplicateClip,
    handleSplitClipAtPlayhead,
    handleDeleteClip,
  ]);

  const handleAutoFillVideo = useCallback(
    (boomerang: boolean) => {
      if (videoClips.length === 0 || targetSongEnd <= 0) return;
      const { clips: filled, usedTailFallback } = buildAutoFilledClips(
        videoClips,
        videoStartOffset,
        targetSongEnd,
        videoEngine.sourceDurations,
        { boomerang, crossfade: DEFAULT_SEAMLESS_CROSSFADE_SECONDS },
      );
      setVideoClips(filled);
      if (usedTailFallback) {
        setVideoTailRepeat(boomerang ? 'pingpong' : 'loop');
      }
    },
    [videoClips, videoStartOffset, targetSongEnd, videoEngine.sourceDurations],
  );

  const handleBackgroundModeChange = useCallback(
    (mode: BackgroundMediaType) => {
      if (mode !== 'video') videoEngine.pause();
      setBackgroundMode(mode);
    },
    [videoEngine.pause],
  );

  const handlePositionChange = useCallback((targetId: string, pos: BoxPosition) => {
    if (targetId === 'original' || targetId === 'translation') {
      setPositions((prev) => ({
        ...prev,
        [targetId]: pos,
      }));
    } else {
      setTextOverlays((prev) =>
        prev.map((o) => (o.id === targetId ? { ...o, position: pos } : o)),
      );
    }
  }, []);

  const handleResetPositions = useCallback(() => {
    setPositions(DEFAULT_POSITIONS);
  }, []);

  const handleAddOverlay = useCallback((overlay: TextOverlay) => {
    setTextOverlays((prev) => [...prev, overlay]);
  }, []);

  const handleUpdateOverlay = useCallback((id: string, patch: Partial<TextOverlay>) => {
    setTextOverlays((prev) => prev.map((o) => (o.id === id ? { ...o, ...patch } : o)));
  }, []);

  const handleUpdateOverlayStyle = useCallback((id: string, patch: Partial<TrackStyle>) => {
    setTextOverlays((prev) =>
      prev.map((o) => (o.id === id ? { ...o, style: { ...o.style, ...patch } } : o)),
    );
  }, []);

  const handleDuplicateOverlay = useCallback((id: string) => {
    setTextOverlays((prev) => {
      const target = prev.find((o) => o.id === id);
      if (!target) return prev;
      const clone: TextOverlay = {
        ...target,
        id: `ov-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        position: {
          x: target.position.x,
          y: Math.min(0.92, target.position.y + 0.08),
        },
        style: { ...target.style },
      };
      setSelectedOverlayId(clone.id);
      return [...prev, clone];
    });
  }, []);

  const handleDeleteOverlay = useCallback(
    (id: string) => {
      setTextOverlays((prev) => prev.filter((o) => o.id !== id));
      if (selectedOverlayId === id) setSelectedOverlayId(null);
    },
    [selectedOverlayId],
  );

  const handleTrimRangeChange = useCallback(
    (next: TrimRange) => {
      setTrimRange(next);
      const dur = audioEngine.duration;
      const isCustom = dur > 0 && (next.start > 0.05 || dur - next.end > 0.05);
      setExportSettings((prev) => ({ ...prev, useTrim: isCustom }));
    },
    [audioEngine.duration],
  );

  const handleResetTrim = useCallback(() => {
    setTrimRange({ start: 0, end: audioEngine.duration });
    setExportSettings((prev) => ({ ...prev, useTrim: false }));
    setIsPreviewingCut(false);
  }, [audioEngine.duration]);

  const handlePreviewCut = useCallback(async () => {
    const audioEl = audioEngine.audioRef.current;
    if (!audioEl || audioEngine.duration <= 0) return;
    await audioEngine.ensureAudioGraphReady();
    audioEngine.seek(trimRange.start);
    setIsPreviewingCut(true);
    await audioEl.play();
  }, [audioEngine, trimRange.start]);

  const handleStopPreviewCut = useCallback(() => {
    setIsPreviewingCut(false);
    audioEngine.pause();
  }, [audioEngine]);

  const handleOpenExportSettings = useCallback(() => {
    if (isExporting) return;
    audioEngine.pause();
    videoEngine.pause();
    setIsPreviewingCut(false);

    const dur = audioEngine.duration;
    setExportSettings((prev) => ({
      ...prev,
      useTrim: hasCustomTrim ? true : prev.useTrim,
    }));
    setExportProgress({
      ...INITIAL_EXPORT_PROGRESS,
      status: 'configure',
      totalDuration: dur,
    });
    setIsExportModalOpen(true);
  }, [audioEngine, videoEngine, isExporting, hasCustomTrim]);

  const getBackgroundVideoFrame = useCallback(
    (songTime: number, playing: boolean) => {
      if (!hasActiveVideo) return null;
      return videoEngine.syncSequenceToSongTime(songTime, playing, videoLayout, videoTailRepeat);
    },
    [hasActiveVideo, videoEngine.syncSequenceToSongTime, videoLayout, videoTailRepeat],
  );

  const handleStartExport = useCallback(() => {
    const canvas = canvasRef.current;
    const audioEl = audioEngine.audioRef.current;
    if (!canvas || !audioEl) return;

    videoEngine.pause();
    if (exportDownloadUrlRef.current) {
      URL.revokeObjectURL(exportDownloadUrlRef.current);
      exportDownloadUrlRef.current = null;
    }

    const dur = audioEngine.duration;
    const startSec = exportSettings.useTrim ? trimRange.start : 0;
    const endSec = exportSettings.useTrim ? trimRange.end || dur : dur;

    const controller = startVideoExport({
      canvas,
      audioElement: audioEl,
      audioBlob: audioEngine.getAudioBlob(),
      ensureAudioGraphReady: audioEngine.ensureAudioGraphReady,
      aspectRatio: '16:9',
      outputDims,
      quality: FULLSCREEN_OUTPUT.quality,
      fps: FULLSCREEN_OUTPUT.fps,
      compression: FULLSCREEN_OUTPUT.compression,
      trimStart: startSec,
      trimEnd: endSec,
      backgroundImage: backgroundMode === 'image' ? backgroundImage : null,
      videoSources: hasActiveVideo ? videoEngine.sources : [],
      videoClips: hasActiveVideo ? videoClips : [],
      videoStartOffset,
      videoTailRepeat,
      backgroundConfig: { ...backgroundConfig, fit: 'cover' },
      originalCues: originalParsed.cues,
      translationCues: translationParsed.cues,
      originalStyle,
      translationStyle,
      originalDirection,
      translationDirection,
      textOverlays,
      positions,
      audioFileName: audioEngine.audioInfo?.name || 'lyric-video',
      onProgress: (nextProgress) => {
        if (nextProgress.downloadUrl) {
          exportDownloadUrlRef.current = nextProgress.downloadUrl;
        }
        setExportProgress(nextProgress);
      },
    });

    exportControllerRef.current = controller;
  }, [
    audioEngine.audioRef,
    audioEngine.duration,
    audioEngine.ensureAudioGraphReady,
    audioEngine.getAudioBlob,
    audioEngine.audioInfo?.name,
    videoEngine.pause,
    videoEngine.sources,
    videoClips,
    videoStartOffset,
    videoTailRepeat,
    hasActiveVideo,
    backgroundMode,
    aspectRatio,
    outputDims,
    exportSettings,
    trimRange.start,
    trimRange.end,
    backgroundImage,
    backgroundConfig,
    originalParsed.cues,
    translationParsed.cues,
    originalStyle,
    translationStyle,
    originalDirection,
    translationDirection,
    textOverlays,
    positions,
  ]);

  const handleCancelExport = useCallback(() => {
    exportControllerRef.current?.cancel();
    exportControllerRef.current = null;
    setIsExportModalOpen(false);
    setExportProgress(INITIAL_EXPORT_PROGRESS);
  }, []);

  const handleCloseExportModal = useCallback(() => {
    if (isExporting) return;
    setIsExportModalOpen(false);
    setExportProgress(INITIAL_EXPORT_PROGRESS);
  }, [isExporting]);

  const handleReconfigureExport = useCallback(() => {
    if (isExporting) return;
    setExportProgress({
      ...INITIAL_EXPORT_PROGRESS,
      status: 'configure',
      totalDuration: audioEngine.duration,
    });
  }, [audioEngine.duration, isExporting]);

  const hasAudio = Boolean(audioEngine.audioInfo && audioEngine.duration > 0);
  const totalTextCount =
    originalParsed.cues.length + translationParsed.cues.length + textOverlays.length;
  const exportBadgeLabel = `REC • Full HD • ${FULLSCREEN_OUTPUT.fps} FPS`;
  const videoBadgeLabel = hasActiveVideo ? videoCoverage.summaryLabel : null;

  return (
    <div className="flex min-h-screen flex-col bg-[#090a0e] text-zinc-100 lg:h-screen lg:overflow-hidden">
      <audio ref={audioEngine.audioRef} preload="metadata" crossOrigin="anonymous" className="hidden" />
      <video
        ref={videoEngine.primaryVideoRef}
        muted
        playsInline
        preload="auto"
        aria-hidden="true"
        className="pointer-events-none fixed -left-[9999px] top-0 h-0.5 w-0.5 opacity-[0.001]"
      />
      <video
        ref={videoEngine.secondaryVideoRef}
        muted
        playsInline
        preload="auto"
        aria-hidden="true"
        className="pointer-events-none fixed -left-[9999px] top-0 h-0.5 w-0.5 opacity-[0.001]"
      />

      {/* Clean Minimal Single-Row Top Bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-white/[0.07] bg-[#0d0e14]/95 px-3.5 py-2 pt-[max(0.5rem,env(safe-area-inset-top,0px))] backdrop-blur-md lg:static lg:px-5 lg:py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 via-indigo-500 to-amber-400 text-zinc-950 shadow-md shadow-sky-500/20">
            <Clapperboard className="h-4 w-4" />
          </div>
          <div className="min-w-0 leading-tight">
            <h1 className="truncate text-sm font-bold tracking-tight text-white">LyricForge</h1>
          </div>
        </div>

        <div className="hidden items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-xs text-zinc-200 lg:inline-flex">
          <Maximize2 className="h-3.5 w-3.5 text-sky-400" />
          <span className="font-medium">تمام‌صفحه بدون برش</span>
          <span dir="ltr" className="font-latin-mono rounded-md bg-white/[0.07] px-1.5 py-0.5 text-[10px] text-zinc-300">
            {outputDims.width}×{outputDims.height} • MP4
          </span>
        </div>

        <button
          type="button"
          disabled={!hasAudio || isExporting}
          onClick={handleOpenExportSettings}
          className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-bold text-zinc-950 shadow-lg shadow-sky-500/20 transition hover:bg-sky-400 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 sm:px-4 sm:text-sm"
        >
          {isExporting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{exportProgress.percent}%</span>
            </>
          ) : (
            <>
              <Download className="h-4 w-4" />
              <span>خروجی</span>
            </>
          )}
        </button>
      </header>

      {/* Main Studio (Mobile: pinned preview -> timeline -> active panel + bottom nav; Desktop: 2-col) */}
      <main className="flex min-h-0 flex-1 flex-col pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:flex-row lg:overflow-hidden lg:pb-0">
        {/* Right Guided 3-Step Inspector */}
        <aside
          aria-label="تنظیمات استودیو"
          className="order-3 flex w-full shrink-0 flex-col bg-[#111218] lg:order-1 lg:w-[400px] lg:border-l lg:border-white/[0.06] xl:w-[430px]"
        >
          {/* Desktop Tab Switcher (mobile uses the fixed thumb-friendly bottom nav) */}
          <div className="hidden border-b border-white/[0.06] px-4 py-2.5 lg:block">
            <div
              role="tablist"
              aria-label="مراحل کار"
              className="grid grid-cols-3 gap-1 rounded-xl bg-black/35 p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'media'}
                onClick={() => setActiveTab('media')}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                  activeTab === 'media'
                    ? 'bg-white/[0.11] text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5 text-sky-400" />
                <span>رسانه</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'lyrics'}
                onClick={() => setActiveTab('lyrics')}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                  activeTab === 'lyrics'
                    ? 'bg-white/[0.11] text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Languages className="h-3.5 w-3.5 text-amber-400" />
                <span>متن</span>
                {totalTextCount > 0 && (
                  <span className="font-latin-mono rounded-full bg-white/10 px-1.5 text-[10px] text-zinc-300">
                    {totalTextCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'style'}
                onClick={() => setActiveTab('style')}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                  activeTab === 'style'
                    ? 'bg-white/[0.11] text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Palette className="h-3.5 w-3.5 text-indigo-400" />
                <span>فونت</span>
              </button>
            </div>
          </div>

          <div role="tabpanel" className="flex min-h-0 flex-1 flex-col lg:overflow-hidden">
            {activeTab === 'lyrics' ? (
              <SubtitleEditor
                originalRaw={originalRaw}
                translationRaw={translationRaw}
                originalParsed={originalParsed}
                translationParsed={translationParsed}
                originalDirection={originalDirection}
                translationDirection={translationDirection}
                textOverlays={textOverlays}
                selectedOverlayId={selectedOverlayId}
                currentTime={audioEngine.currentTime}
                audioDuration={audioEngine.duration}
                trimRange={trimRange}
                disabled={isExporting}
                onOriginalChange={(raw, hint) => {
                  setOriginalRaw(raw);
                  if (hint !== undefined) setOriginalHint(hint);
                }}
                onTranslationChange={(raw, hint) => {
                  setTranslationRaw(raw);
                  if (hint !== undefined) setTranslationHint(hint);
                }}
                onDirectionChange={(track: TrackKey, dir: TextDirection) => {
                  if (track === 'original') setOriginalDirection(dir);
                  else setTranslationDirection(dir);
                }}
                onAddOverlay={handleAddOverlay}
                onUpdateOverlay={handleUpdateOverlay}
                onUpdateOverlayStyle={handleUpdateOverlayStyle}
                onDuplicateOverlay={handleDuplicateOverlay}
                onDeleteOverlay={handleDeleteOverlay}
                onSelectOverlay={setSelectedOverlayId}
                onSeekToTime={(t) => {
                  setIsPreviewingCut(false);
                  audioEngine.seek(t);
                }}
              />
            ) : (
              <SidebarControls
                section={activeTab}
                backgroundMode={backgroundMode}
                onBackgroundModeChange={handleBackgroundModeChange}
                backgroundInfo={backgroundInfo}
                backgroundPreviewUrl={backgroundPreviewUrl}
                backgroundConfig={backgroundConfig}
                onBackgroundUpload={handleBackgroundUpload}
                onBackgroundRemove={handleBackgroundRemove}
                onBackgroundConfigChange={(patch) =>
                  setBackgroundConfig((prev) => ({ ...prev, ...patch }))
                }
                videoSources={videoEngine.sources}
                videoClips={videoClips}
                videoLayout={videoLayout}
                videoCoverage={videoCoverage}
                selectedClipId={selectedClipId}
                videoStartOffset={videoStartOffset}
                videoTailRepeat={videoTailRepeat}
                videoError={videoEngine.error}
                onAddVideoFile={(file) => void handleAddVideoFile(file)}
                onAppendClipFromSource={handleAppendClipFromSource}
                onRemoveVideoSource={handleRemoveVideoSource}
                onConvertGifToMp4={videoEngine.convertSourceToMp4}
                onUpdateClip={handleUpdateClip}
                onDuplicateClip={handleDuplicateClip}
                onAutoFillVideo={handleAutoFillVideo}
                onVideoStartOffsetChange={setVideoStartOffset}
                onVideoTailRepeatChange={setVideoTailRepeat}
                audioInfo={audioEngine.audioInfo}
                audioDuration={audioEngine.duration}
                currentTime={audioEngine.currentTime}
                trimRange={trimRange}
                isTrimOpen={isTrimOpen}
                onToggleTrimOpen={() => setIsTrimOpen((prev) => !prev)}
                onTrimRangeChange={handleTrimRangeChange}
                onResetTrim={handleResetTrim}
                songTrimStart={trimRange.start}
                onAudioUpload={audioEngine.loadAudioFile}
                onLoadDemoProject={loadDemoProject}
                originalStyle={originalStyle}
                translationStyle={translationStyle}
                textOverlays={textOverlays}
                selectedOverlayId={selectedOverlayId}
                onOriginalStyleChange={(patch) =>
                  setOriginalStyle((prev) => ({ ...prev, ...patch }))
                }
                onTranslationStyleChange={(patch) =>
                  setTranslationStyle((prev) => ({ ...prev, ...patch }))
                }
                onUpdateOverlayStyle={handleUpdateOverlayStyle}
                onResetPositions={handleResetPositions}
                disabled={isExporting}
              />
            )}
          </div>
        </aside>

        {/* Preview Stage (pinned on mobile) & Unified Timeline */}
        <div className="contents lg:order-2 lg:flex lg:min-h-0 lg:min-w-0 lg:flex-1 lg:flex-col">
          <div className="sticky top-[calc(56px+env(safe-area-inset-top,0px))] z-20 order-1 border-b border-white/[0.06] bg-[#090a0e] lg:static lg:flex lg:min-h-0 lg:flex-1 lg:flex-col lg:border-b-0">
            <PreviewCanvas
              canvasRef={canvasRef}
              outputDims={outputDims}
              currentTime={audioEngine.currentTime}
              isPlaying={audioEngine.isPlaying}
              isExporting={isExporting}
              exportBadgeLabel={exportBadgeLabel}
              backgroundImage={backgroundMode === 'image' ? backgroundImage : null}
              getBackgroundVideoFrame={getBackgroundVideoFrame}
              videoFrameRevision={videoEngine.frameRevision}
              videoBadgeLabel={videoBadgeLabel}
              backgroundConfig={backgroundConfig}
              originalCues={originalParsed.cues}
              translationCues={translationParsed.cues}
              originalStyle={originalStyle}
              translationStyle={translationStyle}
              originalDirection={originalDirection}
              translationDirection={translationDirection}
              textOverlays={textOverlays}
              positions={positions}
              onPositionChange={handlePositionChange}
              onSelectOverlay={setSelectedOverlayId}
              onResetPositions={handleResetPositions}
            />
          </div>

          {/* Ultra-Simple Mobile Player Bar (replaces cramped 3-track timeline on phones) */}
          <div className="order-2 border-b border-white/[0.07] bg-[#0c0d13] px-3 py-2 lg:hidden">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={!hasAudio || isExporting}
                onClick={() => {
                  setIsPreviewingCut(false);
                  void audioEngine.togglePlayPause();
                }}
                aria-label={audioEngine.isPlaying ? 'توقف' : 'پخش'}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-zinc-950 shadow active:scale-95 disabled:opacity-40"
              >
                {audioEngine.isPlaying ? (
                  <Pause className="h-4.5 w-4.5 fill-current" />
                ) : (
                  <Play className="ml-0.5 h-4.5 w-4.5 fill-current" />
                )}
              </button>

              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <input
                  type="range"
                  dir="ltr"
                  min={0}
                  max={Math.max(1, audioEngine.duration)}
                  step={0.1}
                  value={Math.min(audioEngine.currentTime, Math.max(1, audioEngine.duration))}
                  disabled={!hasAudio || isExporting}
                  onChange={(e) => {
                    setIsPreviewingCut(false);
                    audioEngine.seek(Number(e.target.value));
                  }}
                  aria-label="جابجایی زمان پخش"
                  className="studio-slider w-full"
                />
                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span dir="ltr" className="font-latin-mono tabular-nums text-zinc-200">
                    {formatTimeDisplay(audioEngine.currentTime)} / {formatTimeDisplay(audioEngine.duration)}
                  </span>
                  {hasAudio && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('media');
                        setIsTrimOpen((p) => !p);
                      }}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                        trimRange.start > 0.05 ||
                        (audioEngine.duration > 0 &&
                          trimRange.end > 0 &&
                          trimRange.end < audioEngine.duration - 0.05)
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <Scissors className="h-3 w-3" />
                      بازه آهنگ
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="order-2 hidden shrink-0 lg:block">
            <TimelinePanel
            isPlaying={audioEngine.isPlaying}
            isPreviewingCut={isPreviewingCut}
            isExporting={isExporting}
            hasAudio={hasAudio}
            currentTime={audioEngine.currentTime}
            duration={audioEngine.duration}
            volume={audioEngine.volume}
            isMuted={audioEngine.isMuted}
            waveformPeaks={audioEngine.waveformPeaks}
            originalCues={originalParsed.cues}
            translationCues={translationParsed.cues}
            textOverlays={textOverlays}
            trimRange={trimRange}
            isTrimOpen={isTrimOpen}
            onToggleTrimOpen={() => setIsTrimOpen((prev) => !prev)}
            onTrimRangeChange={handleTrimRangeChange}
            onResetTrim={handleResetTrim}
            onPreviewCut={() => void handlePreviewCut()}
            onStopPreviewCut={handleStopPreviewCut}
            onTogglePlayPause={() => {
              setIsPreviewingCut(false);
              void audioEngine.togglePlayPause();
            }}
            onSeek={(t) => {
              setIsPreviewingCut(false);
              audioEngine.seek(t);
            }}
            onVolumeChange={audioEngine.setVolume}
            onToggleMute={audioEngine.toggleMute}
            hasVideoClips={backgroundMode === 'video' && videoLayout.items.length > 0}
            videoSources={videoEngine.sources}
            videoLayout={videoLayout}
            videoCoverage={videoCoverage}
            videoStartOffset={videoStartOffset}
            videoTailRepeat={videoTailRepeat}
            selectedClipId={selectedClipId}
            onAddVideoFile={(file) => void handleAddVideoFile(file)}
            onSelectClip={setSelectedClipId}
            onDuplicateClip={handleDuplicateClip}
            onToggleClipReverse={handleToggleClipReverse}
            onSplitClipAtPlayhead={handleSplitClipAtPlayhead}
            onMoveClip={handleMoveClip}
            onReorderClip={handleReorderClip}
            onDeleteClip={handleDeleteClip}
            onTrimClipEdges={handleUpdateClip}
            onVideoStartOffsetChange={setVideoStartOffset}
            onAutoFillVideo={handleAutoFillVideo}
          />
          </div>
        </div>
      </main>

      {/* Fixed Thumb-Friendly Mobile Bottom Navigation Bar */}
      <nav
        aria-label="بخش‌های اصلی"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-white/[0.08] bg-[#0d0e14] px-2 pt-1 pb-[max(0.45rem,env(safe-area-inset-bottom,0px))] lg:hidden"
      >
        <div className="grid grid-cols-3 gap-1" role="tablist" aria-label="تب‌های موبایل">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'media'}
            onClick={() => setActiveTab('media')}
            className={`relative flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-semibold transition ${
              activeTab === 'media'
                ? 'bg-sky-500/12 text-sky-300'
                : 'text-zinc-400 active:bg-white/[0.05]'
            }`}
          >
            {activeTab === 'media' && (
              <span className="absolute inset-x-5 top-0 h-0.5 rounded-full bg-sky-400" />
            )}
            <ImageIcon className="h-5 w-5" />
            <span>رسانه</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'lyrics'}
            onClick={() => setActiveTab('lyrics')}
            className={`relative flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-semibold transition ${
              activeTab === 'lyrics'
                ? 'bg-amber-500/12 text-amber-300'
                : 'text-zinc-400 active:bg-white/[0.05]'
            }`}
          >
            {activeTab === 'lyrics' && (
              <span className="absolute inset-x-5 top-0 h-0.5 rounded-full bg-amber-400" />
            )}
            <div className="relative">
              <Languages className="h-5 w-5" />
              {totalTextCount > 0 && (
                <span className="font-latin-mono absolute -top-1.5 -left-3 rounded-full bg-amber-400 px-1 text-[9px] font-bold text-zinc-950">
                  {totalTextCount}
                </span>
              )}
            </div>
            <span>متن</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'style'}
            onClick={() => setActiveTab('style')}
            className={`relative flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-semibold transition ${
              activeTab === 'style'
                ? 'bg-indigo-500/12 text-indigo-300'
                : 'text-zinc-400 active:bg-white/[0.05]'
            }`}
          >
            {activeTab === 'style' && (
              <span className="absolute inset-x-5 top-0 h-0.5 rounded-full bg-indigo-400" />
            )}
            <Palette className="h-5 w-5" />
            <span>فونت</span>
          </button>
        </div>
      </nav>

      <ExportModal
        isOpen={isExportModalOpen}
        progress={exportProgress}
        outputDims={outputDims}
        motionLevel={getMotionLevel(backgroundConfig, hasActiveVideo)}
        videoSummaryLabel={videoBadgeLabel}
        audioDuration={audioEngine.duration}
        trimRange={trimRange}
        settings={exportSettings}
        onSettingsChange={(patch) => setExportSettings((prev) => ({ ...prev, ...patch }))}
        onTrimRangeChange={handleTrimRangeChange}
        onStartExport={handleStartExport}
        onReconfigure={handleReconfigureExport}
        onCancel={handleCancelExport}
        onClose={handleCloseExportModal}
      />
    </div>
  );
}

export default App;
