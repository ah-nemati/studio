import { Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import type { SubtitleCue } from '../types/studio';
import { formatTimeDisplay } from '../utils/subtitleParser';

interface TransportBarProps {
  isPlaying: boolean;
  isExporting: boolean;
  hasAudio: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  originalCues: SubtitleCue[];
  translationCues: SubtitleCue[];
  onTogglePlayPause: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
}

export function TransportBar({
  isPlaying,
  isExporting,
  hasAudio,
  currentTime,
  duration,
  volume,
  isMuted,
  originalCues,
  translationCues,
  onTogglePlayPause,
  onSeek,
  onVolumeChange,
  onToggleMute,
}: TransportBarProps) {
  const safeDuration = duration > 0 ? duration : 0;
  const progressPercent = safeDuration > 0 ? Math.min(100, (currentTime / safeDuration) * 100) : 0;

  return (
    <div className="border-t border-white/[0.06] bg-[#0d0e14]/95 px-5 py-3 backdrop-blur-md">
      <div className="mx-auto flex items-center gap-4">
        {/* Clean Play/Pause + Restart */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!hasAudio || isExporting}
            onClick={onTogglePlayPause}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            aria-label={isPlaying ? 'Pause playback' : 'Play audio'}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-zinc-950 shadow-lg shadow-black/40 transition hover:scale-105 hover:bg-sky-400 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isPlaying ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="ml-0.5 h-4 w-4 fill-current" />
            )}
          </button>

          <button
            type="button"
            disabled={!hasAudio || isExporting}
            onClick={() => onSeek(0)}
            title="Restart from 00:00"
            aria-label="Restart from beginning"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/5 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Cue-Mapped Seekable Timeline */}
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className="w-12 shrink-0 text-right font-mono text-xs tabular-nums text-zinc-300">
            {formatTimeDisplay(currentTime)}
          </span>

          <div className="relative flex h-8 flex-1 items-center">
            <div className="pointer-events-none relative h-2 w-full overflow-hidden rounded-full bg-white/10">
              {safeDuration > 0 &&
                originalCues.map((cue) => {
                  const left = Math.max(0, Math.min(100, (cue.startTime / safeDuration) * 100));
                  const width = Math.max(
                    0.4,
                    Math.min(100 - left, ((cue.endTime - cue.startTime) / safeDuration) * 100),
                  );
                  return (
                    <span
                      key={cue.id}
                      className="absolute top-0 h-[50%] bg-sky-400/45"
                      style={{ left: `${left}%`, width: `${width}%` }}
                    />
                  );
                })}

              {safeDuration > 0 &&
                translationCues.map((cue) => {
                  const left = Math.max(0, Math.min(100, (cue.startTime / safeDuration) * 100));
                  const width = Math.max(
                    0.4,
                    Math.min(100 - left, ((cue.endTime - cue.startTime) / safeDuration) * 100),
                  );
                  return (
                    <span
                      key={cue.id}
                      className="absolute bottom-0 h-[50%] bg-amber-400/45"
                      style={{ left: `${left}%`, width: `${width}%` }}
                    />
                  );
                })}

              <div
                className="absolute inset-y-0 left-0 bg-gradient-to-r from-sky-400/80 to-indigo-400/80"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            <div
              className="pointer-events-none absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#0d0e14] bg-white shadow"
              style={{ left: `${progressPercent}%` }}
            />

            <input
              type="range"
              min={0}
              max={safeDuration || 1}
              step={0.01}
              value={Math.min(currentTime, safeDuration || 1)}
              disabled={!hasAudio || isExporting}
              onChange={(e) => onSeek(Number(e.target.value))}
              aria-label="Audio timeline scrubber"
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
            />
          </div>

          <span className="w-12 shrink-0 font-mono text-xs tabular-nums text-zinc-500">
            {formatTimeDisplay(safeDuration)}
          </span>
        </div>

        {/* Minimal Volume Control */}
        <div className="hidden items-center gap-2 sm:flex">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/5 hover:text-zinc-100"
          >
            {isMuted || volume === 0 ? (
              <VolumeX className="h-4 w-4 text-zinc-500" />
            ) : (
              <Volume2 className="h-4 w-4" />
            )}
          </button>

          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={isMuted ? 0 : volume}
            onChange={(e) => onVolumeChange(Number(e.target.value))}
            aria-label="Audio volume"
            className="studio-slider w-16"
          />
        </div>
      </div>
    </div>
  );
}
