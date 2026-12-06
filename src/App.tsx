import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clapperboard, Download, Loader2 } from 'lucide-react';
import { ExportModal } from './components/ExportModal';
import { PreviewCanvas } from './components/PreviewCanvas';
import { SidebarControls } from './components/SidebarControls';
import { SubtitleEditor } from './components/SubtitleEditor';
import { TransportBar } from './components/TransportBar';
import { useAudioEngine } from './hooks/useAudioEngine';
import type {
  AspectRatioKey,
  BackgroundConfig,
  BoxPosition,
  ExportProgress,
  MediaFileInfo,
  TrackKey,
  TrackPositions,
  TrackStyle,
} from './types/studio';
import {
  DEFAULT_BACKGROUND_CONFIG,
  DEFAULT_ORIGINAL_STYLE,
  DEFAULT_POSITIONS,
  DEFAULT_TRANSLATION_STYLE,
} from './types/studio';
import {
  createDemoAudioBlob,
  createDemoBackgroundDataUrl,
  DEMO_ORIGINAL_SRT,
  DEMO_TRANSLATION_SRT,
} from './utils/demoAssets';
import { parseSubtitles } from './utils/subtitleParser';
import { startVideoExport, type VideoExportController } from './utils/videoExporter';

const INITIAL_EXPORT_PROGRESS: ExportProgress = {
  status: 'idle',
  percent: 0,
  currentTime: 0,
  totalDuration: 0,
  elapsedMs: 0,
  remainingMs: null,
  mimeType: 'video/mp4',
  fileExtension: 'mp4',
  downloadUrl: null,
  fileName: 'lyric-video.mp4',
  fileSizeBytes: null,
  errorMessage: null,
};

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgObjectUrlRef = useRef<string | null>(null);
  const exportControllerRef = useRef<VideoExportController | null>(null);
  const exportDownloadUrlRef = useRef<string | null>(null);

  const audioEngine = useAudioEngine();

  const [aspectRatio, setAspectRatio] = useState<AspectRatioKey>('16:9');
  const [backgroundConfig, setBackgroundConfig] = useState<BackgroundConfig>(
    DEFAULT_BACKGROUND_CONFIG,
  );
  const [backgroundImage, setBackgroundImage] = useState<HTMLImageElement | null>(null);
  const [backgroundPreviewUrl, setBackgroundPreviewUrl] = useState<string | null>(null);
  const [backgroundInfo, setBackgroundInfo] = useState<MediaFileInfo | null>(null);

  const [originalRaw, setOriginalRaw] = useState<string>(DEMO_ORIGINAL_SRT);
  const [originalHint, setOriginalHint] = useState<string | undefined>('demo-original.srt');
  const [translationRaw, setTranslationRaw] = useState<string>(DEMO_TRANSLATION_SRT);
  const [translationHint, setTranslationHint] = useState<string | undefined>('demo-persian.srt');

  const [originalStyle, setOriginalStyle] = useState<TrackStyle>(DEFAULT_ORIGINAL_STYLE);
  const [translationStyle, setTranslationStyle] = useState<TrackStyle>(DEFAULT_TRANSLATION_STYLE);
  const [positions, setPositions] = useState<TrackPositions>(DEFAULT_POSITIONS);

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

  const loadImageFromSrc = useCallback(
    (src: string, info: MediaFileInfo, isObjectUrl: boolean) => {
      if (bgObjectUrlRef.current) {
        URL.revokeObjectURL(bgObjectUrlRef.current);
        bgObjectUrlRef.current = null;
      }
      if (isObjectUrl) {
        bgObjectUrlRef.current = src;
      }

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
    setPositions(DEFAULT_POSITIONS);
  }, [audioEngine.loadAudioBlob, loadImageFromSrc]);

  // Initialize built-in demo on mount so the studio is immediately playable & interactive
  useEffect(() => {
    loadDemoProject();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Revoke object URLs on unmount
  useEffect(() => {
    return () => {
      if (bgObjectUrlRef.current) {
        URL.revokeObjectURL(bgObjectUrlRef.current);
      }
      if (exportDownloadUrlRef.current) {
        URL.revokeObjectURL(exportDownloadUrlRef.current);
      }
    };
  }, []);

  // Spacebar shortcut for Play/Pause outside form controls
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || isExporting || isExportModalOpen) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'TEXTAREA' ||
          target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'BUTTON' ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      void audioEngine.togglePlayPause();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [audioEngine.togglePlayPause, isExporting, isExportModalOpen]);

  const handleBackgroundUpload = useCallback(
    (file: File) => {
      const url = URL.createObjectURL(file);
      loadImageFromSrc(
        url,
        {
          name: file.name,
          size: file.size,
          isDemo: false,
        },
        true,
      );
    },
    [loadImageFromSrc],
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

  const handlePositionChange = useCallback((track: TrackKey, pos: BoxPosition) => {
    setPositions((prev) => ({
      ...prev,
      [track]: pos,
    }));
  }, []);

  const handleResetPositions = useCallback(() => {
    setPositions(DEFAULT_POSITIONS);
  }, []);

  const handleStartExport = useCallback(() => {
    const canvas = canvasRef.current;
    const audioEl = audioEngine.audioRef.current;
    if (!canvas || !audioEl) return;

    if (exportDownloadUrlRef.current) {
      URL.revokeObjectURL(exportDownloadUrlRef.current);
      exportDownloadUrlRef.current = null;
    }

    setIsExportModalOpen(true);

    const controller = startVideoExport({
      canvas,
      audioElement: audioEl,
      ensureAudioGraphReady: audioEngine.ensureAudioGraphReady,
      aspectRatio,
      backgroundImage,
      backgroundConfig,
      originalCues: originalParsed.cues,
      translationCues: translationParsed.cues,
      originalStyle,
      translationStyle,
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
    audioEngine.ensureAudioGraphReady,
    audioEngine.audioInfo?.name,
    aspectRatio,
    backgroundImage,
    backgroundConfig,
    originalParsed.cues,
    translationParsed.cues,
    originalStyle,
    translationStyle,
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

  const hasAudio = Boolean(audioEngine.audioInfo && audioEngine.duration > 0);

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100 lg:h-screen lg:overflow-hidden">
      {/* Hidden persistent audio element connected to Web Audio API */}
      <audio ref={audioEngine.audioRef} preload="metadata" crossOrigin="anonymous" className="hidden" />

      {/* Top Studio Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/90 bg-zinc-950/95 px-4 py-2.5 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 via-indigo-500 to-amber-400 text-zinc-950 shadow-lg shadow-sky-500/20">
            <Clapperboard className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold tracking-tight text-zinc-100 sm:text-base">
                LyricForge Studio
              </h1>
              <span className="hidden rounded-full border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-400 sm:inline-block">
                Dual-Language EN / FA
              </span>
            </div>
            <p className="text-[11px] text-zinc-500">
              Interactive HTML5 Canvas &amp; Synced Web Audio Lyric Video Generator
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="hidden items-center gap-2 rounded-xl border border-zinc-800/80 bg-zinc-900/70 px-3 py-1.5 text-xs text-zinc-400 md:flex">
            <span className="h-2 w-2 rounded-full bg-sky-400" />
            <span>{originalParsed.cues.length} EN</span>
            <span className="text-zinc-700">•</span>
            <span className="h-2 w-2 rounded-full bg-amber-400" />
            <span>{translationParsed.cues.length} FA</span>
          </div>

          <button
            type="button"
            disabled={!hasAudio || isExporting}
            onClick={handleStartExport}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 via-indigo-500 to-sky-500 bg-[length:200%_100%] px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-sky-500/20 transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm"
          >
            {isExporting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Rendering {exportProgress.percent}%
              </>
            ) : (
              <>
                <Download className="h-4 w-4" />
                Render &amp; Download Video
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main 3-Pane Studio Workspace */}
      <main className="flex min-h-0 flex-1 flex-col lg:flex-row lg:overflow-hidden">
        <SidebarControls
          aspectRatio={aspectRatio}
          onAspectRatioChange={setAspectRatio}
          backgroundInfo={backgroundInfo}
          backgroundPreviewUrl={backgroundPreviewUrl}
          backgroundConfig={backgroundConfig}
          onBackgroundUpload={handleBackgroundUpload}
          onBackgroundRemove={handleBackgroundRemove}
          onBackgroundConfigChange={(patch) =>
            setBackgroundConfig((prev) => ({ ...prev, ...patch }))
          }
          audioInfo={audioEngine.audioInfo}
          audioDuration={audioEngine.duration}
          onAudioUpload={audioEngine.loadAudioFile}
          onLoadDemoProject={loadDemoProject}
          originalStyle={originalStyle}
          translationStyle={translationStyle}
          onOriginalStyleChange={(patch) => setOriginalStyle((prev) => ({ ...prev, ...patch }))}
          onTranslationStyleChange={(patch) =>
            setTranslationStyle((prev) => ({ ...prev, ...patch }))
          }
          onResetPositions={handleResetPositions}
          disabled={isExporting}
        />

        <PreviewCanvas
          canvasRef={canvasRef}
          aspectRatio={aspectRatio}
          currentTime={audioEngine.currentTime}
          isPlaying={audioEngine.isPlaying}
          isExporting={isExporting}
          backgroundImage={backgroundImage}
          backgroundConfig={backgroundConfig}
          originalCues={originalParsed.cues}
          translationCues={translationParsed.cues}
          originalStyle={originalStyle}
          translationStyle={translationStyle}
          positions={positions}
          getFrequencyData={audioEngine.getFrequencyData}
          onPositionChange={handlePositionChange}
          onResetPositions={handleResetPositions}
          onToggleVisualizer={() =>
            setBackgroundConfig((prev) => ({ ...prev, showVisualizer: !prev.showVisualizer }))
          }
        />

        <SubtitleEditor
          originalRaw={originalRaw}
          translationRaw={translationRaw}
          originalParsed={originalParsed}
          translationParsed={translationParsed}
          currentTime={audioEngine.currentTime}
          disabled={isExporting}
          onOriginalChange={(raw, hint) => {
            setOriginalRaw(raw);
            if (hint !== undefined) setOriginalHint(hint);
          }}
          onTranslationChange={(raw, hint) => {
            setTranslationRaw(raw);
            if (hint !== undefined) setTranslationHint(hint);
          }}
          onSeekToTime={audioEngine.seek}
        />
      </main>

      {/* Bottom Audio Transport Bar */}
      <TransportBar
        isPlaying={audioEngine.isPlaying}
        isExporting={isExporting}
        hasAudio={hasAudio}
        currentTime={audioEngine.currentTime}
        duration={audioEngine.duration}
        volume={audioEngine.volume}
        isMuted={audioEngine.isMuted}
        originalCues={originalParsed.cues}
        translationCues={translationParsed.cues}
        onTogglePlayPause={() => void audioEngine.togglePlayPause()}
        onSeek={audioEngine.seek}
        onVolumeChange={audioEngine.setVolume}
        onToggleMute={audioEngine.toggleMute}
      />

      {/* Native Modal Video Export Dialog */}
      <ExportModal
        isOpen={isExportModalOpen}
        progress={exportProgress}
        aspectRatio={aspectRatio}
        onCancel={handleCancelExport}
        onClose={handleCloseExportModal}
      />
    </div>
  );
}

export default App;
