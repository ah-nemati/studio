import { useCallback, useEffect, useRef, useState } from 'react';
import type { MediaFileInfo } from '../types/studio';
import { isAllowedAudioFile } from '../utils/mediaFormats';

interface WebAudioNodes {
  context: AudioContext;
  source: MediaElementAudioSourceNode;
  gain: GainNode;
  mediaStreamDestination: MediaStreamAudioDestinationNode;
}

export interface AudioEngine {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  currentTimeRef: React.MutableRefObject<number>;
  audioInfo: MediaFileInfo | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  waveformPeaks: number[];
  loadAudioFile: (file: File) => void;
  loadAudioBlob: (blob: Blob, info: MediaFileInfo, initialSeekTime?: number) => void;
  clearAudio: () => void;
  togglePlayPause: () => Promise<void>;
  pause: () => void;
  seek: (seconds: number) => void;
  setVolume: (value: number) => void;
  toggleMute: () => void;
  getAudioBlob: () => Blob | null;
  ensureAudioGraphReady: () => Promise<{
    mediaStreamDestination: MediaStreamAudioDestinationNode;
  }>;
}

async function computeWaveformPeaks(blob: Blob, barCount = 220): Promise<number[]> {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return [];
    const buf = await blob.arrayBuffer();
    const ctx = new AudioCtx();
    let decoded: AudioBuffer;
    try {
      decoded = await ctx.decodeAudioData(buf.slice(0));
    } finally {
      await ctx.close().catch(() => {});
    }

    const ch0 = decoded.getChannelData(0);
    const ch1 = decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : null;
    const totalSamples = decoded.length;
    if (totalSamples <= 0) return [];

    const samplesPerBar = Math.max(1, Math.floor(totalSamples / barCount));
    const peaks: number[] = new Array(barCount).fill(0);
    let maxPeak = 0.001;

    for (let i = 0; i < barCount; i++) {
      const start = i * samplesPerBar;
      const end = Math.min(totalSamples, start + samplesPerBar);
      // Sample stride keeps decoding instant even for 10-minute lossless WAVs
      const stride = Math.max(1, Math.floor((end - start) / 256));
      let sum = 0;
      let count = 0;
      for (let s = start; s < end; s += stride) {
        const v = ch1 ? (Math.abs(ch0[s]) + Math.abs(ch1[s])) * 0.5 : Math.abs(ch0[s]);
        sum += v;
        count += 1;
      }
      const avg = count > 0 ? sum / count : 0;
      peaks[i] = avg;
      if (avg > maxPeak) maxPeak = avg;
    }

    return peaks.map((p) => Math.max(0.08, Math.min(1, p / maxPeak)));
  } catch {
    return [];
  }
}

export function useAudioEngine(): AudioEngine {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const currentTimeRef = useRef(0);
  const lastUiTimeEmitRef = useRef(0);
  const nodesRef = useRef<WebAudioNodes | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const audioBlobRef = useRef<Blob | null>(null);
  const pendingInitialSeekRef = useRef<number | null>(null);
  const waveformRequestIdRef = useRef(0);

  const [audioInfo, setAudioInfo] = useState<MediaFileInfo | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.9);
  const [isMuted, setIsMuted] = useState(false);
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>([]);

  const ensureAudioGraphReady = useCallback(async () => {
    const audioEl = audioRef.current;
    if (!audioEl) {
      throw new Error('پخش‌کننده صوتی آماده نیست.');
    }

    if (!nodesRef.current) {
      audioEl.volume = 1;
      audioEl.muted = false;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const context = new AudioCtx();
      const source = context.createMediaElementSource(audioEl);
      const gain = context.createGain();
      gain.gain.value = isMuted ? 0 : volume;
      const mediaStreamDestination = context.createMediaStreamDestination();

      source.connect(gain);
      gain.connect(context.destination);
      source.connect(mediaStreamDestination);

      nodesRef.current = {
        context,
        source,
        gain,
        mediaStreamDestination,
      };
    }

    if (nodesRef.current.context.state === 'suspended') {
      await nodesRef.current.context.resume();
    }

    return {
      mediaStreamDestination: nodesRef.current.mediaStreamDestination,
    };
  }, [isMuted, volume]);

  useEffect(() => {
    const gain = nodesRef.current?.gain;
    if (gain) {
      gain.gain.value = isMuted ? 0 : volume;
    }
    if (audioRef.current && !nodesRef.current) {
      audioRef.current.volume = isMuted ? 0 : volume;
    }
  }, [volume, isMuted]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleLoadedMetadata = () => {
      const dur = Number.isFinite(audio.duration) ? audio.duration : 0;
      setDuration(dur);

      if (pendingInitialSeekRef.current !== null && dur > 0) {
        const clamped = Math.max(0, Math.min(dur, pendingInitialSeekRef.current));
        audio.currentTime = clamped;
        currentTimeRef.current = clamped;
        setCurrentTime(clamped);
        pendingInitialSeekRef.current = null;
      }
    };

    const handleTimeUpdate = () => {
      currentTimeRef.current = audio.currentTime;
      setCurrentTime(audio.currentTime);
    };
    const handlePlay = () => setIsPlaying(true);
    const handlePause = () => {
      currentTimeRef.current = audio.currentTime;
      setCurrentTime(audio.currentTime);
      setIsPlaying(false);
    };
    const handleEnded = () => {
      setIsPlaying(false);
      if (Number.isFinite(audio.duration)) {
        currentTimeRef.current = audio.duration;
        setCurrentTime(audio.duration);
      }
    };

    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('durationchange', handleLoadedMetadata);
    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('ended', handleEnded);

    return () => {
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('durationchange', handleLoadedMetadata);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('ended', handleEnded);
    };
  }, []);

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;

    // Keep currentTimeRef updated at 60fps with zero React re-renders; throttle UI state to ~10 Hz
    const tick = (nowMs: number) => {
      if (audioRef.current) {
        const t = audioRef.current.currentTime;
        currentTimeRef.current = t;
        if (nowMs - lastUiTimeEmitRef.current >= 100) {
          lastUiTimeEmitRef.current = nowMs;
          setCurrentTime(t);
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      if (nodesRef.current) {
        nodesRef.current.context.close().catch(() => {});
      }
    };
  }, []);

  const loadAudioBlob = useCallback(
    (blob: Blob, info: MediaFileInfo, initialSeekTime = 0) => {
      const audio = audioRef.current;
      if (!audio) return;

      audio.pause();
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }

      const url = URL.createObjectURL(blob);
      objectUrlRef.current = url;
      audioBlobRef.current = blob;
      pendingInitialSeekRef.current = initialSeekTime;

      audio.src = url;
      audio.load();
      setAudioInfo(info);
      setIsPlaying(false);
      currentTimeRef.current = initialSeekTime;
      setCurrentTime(initialSeekTime);

      const reqId = ++waveformRequestIdRef.current;
      setWaveformPeaks([]);
      void computeWaveformPeaks(blob, 220).then((peaks) => {
        if (waveformRequestIdRef.current === reqId) {
          setWaveformPeaks(peaks);
        }
      });
    },
    [],
  );

  const loadAudioFile = useCallback(
    (file: File) => {
      if (!isAllowedAudioFile(file)) return;
      loadAudioBlob(
        file,
        {
          name: file.name,
          size: file.size,
          isDemo: false,
        },
        0,
      );
    },
    [loadAudioBlob],
  );

  const togglePlayPause = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || !audio.src) return;

    if (audio.paused) {
      await ensureAudioGraphReady();
      if (Number.isFinite(audio.duration) && audio.currentTime >= audio.duration - 0.05) {
        audio.currentTime = 0;
        currentTimeRef.current = 0;
        setCurrentTime(0);
      }
      await audio.play();
    } else {
      audio.pause();
    }
  }, [ensureAudioGraphReady]);

  const pause = useCallback(() => {
    audioRef.current?.pause();
  }, []);

  const seek = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const maxDur = Number.isFinite(audio.duration) ? audio.duration : 0;
    const clamped = Math.max(0, maxDur > 0 ? Math.min(maxDur, seconds) : seconds);
    audio.currentTime = clamped;
    currentTimeRef.current = clamped;
    setCurrentTime(clamped);
  }, []);

  const setVolume = useCallback((value: number) => {
    const clamped = Math.max(0, Math.min(1, value));
    setVolumeState(clamped);
    if (clamped > 0) {
      setIsMuted(false);
    }
  }, []);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  const clearAudio = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    audioBlobRef.current = null;
    pendingInitialSeekRef.current = null;
    waveformRequestIdRef.current += 1;
    currentTimeRef.current = 0;
    setAudioInfo(null);
    setDuration(0);
    setCurrentTime(0);
    setIsPlaying(false);
    setWaveformPeaks([]);
  }, []);

  const getAudioBlob = useCallback((): Blob | null => audioBlobRef.current, []);

  return {
    audioRef,
    currentTimeRef,
    audioInfo,
    isPlaying,
    currentTime,
    duration,
    volume,
    isMuted,
    waveformPeaks,
    loadAudioFile,
    loadAudioBlob,
    clearAudio,
    togglePlayPause,
    pause,
    seek,
    setVolume,
    toggleMute,
    getAudioBlob,
    ensureAudioGraphReady,
  };
}
