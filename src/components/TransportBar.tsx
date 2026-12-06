import {
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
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
    <footer className="border-t border-zinc-800/90 bg-zinc-950/95 px-4 py-2.5 backdrop-blur-md">
      <div className="mx-auto flex flex-wrap items-center gap-3 md:flex-nowrap md:gap-4">
        {/* Playback Controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!hasAudio || isExporting}
            onClick={() => onSeek(0)}
            title="Restart (00:00)"
            aria-label="Restart audio from beginning"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            disabled={!hasAudio || isExporting}
            onClick={() => onSeek(Math.max(0, currentTime - 5))}
            title="Back 5 seconds"
            aria-label="Seek backward 5 seconds"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <SkipBack className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            disabled={!hasAudio || isExporting}
            onClick={onTogglePlayPause}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            aria-label={isPlaying ? 'Pause playback' : 'Play audio'}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-sky-500 text-zinc-950 shadow-lg shadow-sky-500/20 transition hover:bg-sky-400 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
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
            onClick={() => onSeek(Math.min(safeDuration, currentTime + 5))}
            title="Forward 5 seconds"
            aria-label="Seek forward 5 seconds"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <SkipForward className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Time & Interactive Cue-Mapped Timeline Scrubber */}
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className="w-14 shrink-0 text-right font-mono text-xs font-medium tabular-nums text-zinc-200">
            {formatTimeDisplay(currentTime, true)}
          </span>

          <div className="relative flex h-8 flex-1 items-center">
            {/* Background track */}
            <div className="pointer-events-none relative h-2.5 w-full overflow-hidden rounded-full bg-zinc-800/90">
              {/* Track 1 Cue Markers (top half, sky) */}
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

              {/* Track 2 Cue Markers (bottom half, amber) */}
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

              {/* Played fill overlay */}
              <div
                className="absolute inset-y-0 left-0 bg-gradient-to-r from-sky-500/75 to-indigo-400/75"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            {/* Playhead visual indicator */}
            <div
              className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-zinc-950 bg-white shadow-md shadow-sky-500/40"
              style={{ left: `${progressPercent}%` }}
            />

            {/* Accessible interactive range overlay */}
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

          <span className="w-12 shrink-0 font-mono text-xs tabular-nums text-zinc-400">
            {formatTimeDisplay(safeDuration)}
          </span>
        </div>

        {/* Volume Controls */}
        <div className="hidden items-center gap-2 sm:flex">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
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
            className="studio-slider w-20"
          />
        </div>
      </div>
    </footer>
  );
}
