import { requireNativeModule } from 'expo-modules-core';

export interface MediaProbeResult {
  width: number;
  height: number;
  durationMs: number;
  mimeType: string;
  isAnimatedGif: boolean;
  hasAudio?: boolean;
}

export interface ExportTextStylePayload {
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  textColor: string;
  textShadow: boolean;
  boxColor: string;
  boxOpacity: number;
  paddingX: number;
  paddingY: number;
  borderRadius: number;
}

export interface ExportCuePayload {
  id: string;
  text: string;
  startMs: number;
  endMs: number;
  track: 'original' | 'translation';
  posX: number;
  posY: number;
  direction: 'auto' | 'rtl' | 'ltr';
  style: ExportTextStylePayload;
}

export interface ExportOverlayPayload {
  id: string;
  text: string;
  alwaysVisible: boolean;
  startMs: number;
  endMs: number;
  posX: number;
  posY: number;
  direction: 'auto' | 'rtl' | 'ltr';
  style: ExportTextStylePayload;
}

export interface ExportLogoRegionPayload {
  x: number;
  y: number;
  width: number;
  height: number;
  mode: 'delogo' | 'blur';
  strength: number;
}

export interface ExportRequestPayload {
  audioUri?: string;
  audioStartMs: number;
  audioEndMs: number;
  mediaType: 'image' | 'video' | 'gif';
  mediaUri: string;
  outputWidth: number;
  outputHeight: number;
  fps: number;
  videoStartMs: number;
  videoEndMs: number;
  tailRepeat: 'loop' | 'hold';
  fileName: string;
  cues: ExportCuePayload[];
  overlays: ExportOverlayPayload[];
  logoRegions?: ExportLogoRegionPayload[];
}

export interface ExportResultPayload {
  localPath: string;
  localUri: string;
  galleryUri: string | null;
  sizeBytes: number;
  durationMs: number;
  width: number;
  height: number;
}

export interface ExportProgressEvent {
  percent: number;
  stage: 'preparing' | 'rendering' | 'saving';
}

interface NativeLyricForgeExporter {
  probeMedia(uri: string, kind: 'audio' | 'image' | 'video'): Promise<MediaProbeResult>;
  exportVideo(configJson: string): Promise<ExportResultPayload>;
  cancelExport(): void;
  addListener(
    eventName: 'onExportProgress',
    listener: (event: ExportProgressEvent) => void,
  ): { remove(): void };
}

const NativeExporter = requireNativeModule<NativeLyricForgeExporter>('LyricForgeExporter');

export function probeMedia(
  uri: string,
  kind: 'audio' | 'image' | 'video',
): Promise<MediaProbeResult> {
  return NativeExporter.probeMedia(uri, kind);
}

export function exportVideo(config: ExportRequestPayload): Promise<ExportResultPayload> {
  return NativeExporter.exportVideo(JSON.stringify(config));
}

export function cancelExport(): void {
  NativeExporter.cancelExport();
}

export function subscribeExportProgress(
  listener: (event: ExportProgressEvent) => void,
): { remove(): void } {
  return NativeExporter.addListener('onExportProgress', listener);
}
