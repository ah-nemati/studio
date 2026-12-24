// Strict explicit format lists (no wildcards like image/*, video/*, audio/*)
// so OS file pickers only expose allowed media types and runtime checks reject anything else.

export const AUDIO_EXTENSIONS = ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'opus', 'flac'] as const;
export const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'] as const;
export const VIDEO_EXTENSIONS = [
  'mp4',
  'm4v',
  'webm',
  'mov',
  'mkv',
  'ogv',
  'avi',
  '3gp',
  '3g2',
  'flv',
  'ts',
  'mts',
  'm2ts',
  'wmv',
  'mpeg',
  'mpg',
] as const;
export const ANIMATED_EXTENSIONS = ['gif', 'apng'] as const;
export const SUBTITLE_EXTENSIONS = ['srt', 'vtt', 'lrc'] as const;

export const AUDIO_ACCEPT = [
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/ogg',
  'audio/opus',
  'audio/flac',
  ...AUDIO_EXTENSIONS.map((e) => `.${e}`),
].join(',');

export const IMAGE_ACCEPT = [
  'image/jpeg',
  'image/png',
  'image/webp',
  ...IMAGE_EXTENSIONS.map((e) => `.${e}`),
].join(',');

export const VIDEO_AND_ANIMATED_ACCEPT = [
  'video/mp4',
  'video/x-m4v',
  'video/webm',
  'video/quicktime',
  'video/x-matroska',
  'video/ogg',
  'video/x-msvideo',
  'video/3gpp',
  'video/3gpp2',
  'video/x-flv',
  'video/mp2t',
  'video/x-ms-wmv',
  'video/mpeg',
  'image/gif',
  'image/apng',
  ...VIDEO_EXTENSIONS.map((e) => `.${e}`),
  ...ANIMATED_EXTENSIONS.map((e) => `.${e}`),
].join(',');

export const SUBTITLE_ACCEPT = [
  'application/x-subrip',
  'text/vtt',
  ...SUBTITLE_EXTENSIONS.map((e) => `.${e}`),
].join(',');

const AUDIO_EXT_REGEX = new RegExp(`\\.(${AUDIO_EXTENSIONS.join('|')})$`, 'i');
const IMAGE_EXT_REGEX = new RegExp(`\\.(${IMAGE_EXTENSIONS.join('|')})$`, 'i');
const VIDEO_EXT_REGEX = new RegExp(`\\.(${VIDEO_EXTENSIONS.join('|')})$`, 'i');
const ANIMATED_EXT_REGEX = new RegExp(`\\.(${ANIMATED_EXTENSIONS.join('|')})$`, 'i');
const SUBTITLE_EXT_REGEX = new RegExp(`\\.(${SUBTITLE_EXTENSIONS.join('|')})$`, 'i');

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/ogg',
  'audio/opus',
  'audio/flac',
]);

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const ALLOWED_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/x-m4v',
  'video/webm',
  'video/quicktime',
  'video/x-matroska',
  'video/ogg',
  'video/x-msvideo',
  'video/3gpp',
  'video/3gpp2',
  'video/x-flv',
  'video/mp2t',
  'video/x-ms-wmv',
  'video/mpeg',
]);

export function isAllowedAudioFile(file: File): boolean {
  if (AUDIO_EXT_REGEX.test(file.name)) return true;
  if (!file.name.includes('.') && ALLOWED_AUDIO_MIMES.has(file.type.toLowerCase())) return true;
  return false;
}

export function isAllowedImageFile(file: File): boolean {
  if (IMAGE_EXT_REGEX.test(file.name)) return true;
  if (!file.name.includes('.') && ALLOWED_IMAGE_MIMES.has(file.type.toLowerCase())) return true;
  return false;
}

export function isAllowedSubtitleFile(file: File): boolean {
  return SUBTITLE_EXT_REGEX.test(file.name);
}

export function isGifFile(file: File): boolean {
  return file.type === 'image/gif' || /\.gif$/i.test(file.name);
}

export function isAnimatedCandidateFile(file: File): boolean {
  return (
    file.type === 'image/gif' ||
    file.type === 'image/apng' ||
    ANIMATED_EXT_REGEX.test(file.name)
  );
}

export function isVideoContainerFile(file: File): boolean {
  if (VIDEO_EXT_REGEX.test(file.name)) return true;
  if (!file.name.includes('.') && ALLOWED_VIDEO_MIMES.has(file.type.toLowerCase())) return true;
  return false;
}

/**
 * Inspects a WebP container header (fast slice) to detect animated VP8X/ANIM chunks.
 */
export async function isAnimatedWebpFile(file: File): Promise<boolean> {
  const isWebp = file.type === 'image/webp' || /\.webp$/i.test(file.name);
  if (!isWebp) return false;
  try {
    const header = new Uint8Array(await file.slice(0, 64).arrayBuffer());
    const text = String.fromCharCode(...header);
    return text.includes('RIFF') && text.includes('WEBP') && text.includes('ANIM');
  } catch {
    return false;
  }
}

export function getAnimatedMimeType(file: File): string {
  if (file.type === 'image/gif' || /\.gif$/i.test(file.name)) return 'image/gif';
  if (file.type === 'image/webp' || /\.webp$/i.test(file.name)) return 'image/webp';
  if (file.type === 'image/apng' || /\.apng$/i.test(file.name)) return 'image/apng';
  return file.type || 'image/gif';
}

export function isVideoOrAnimatedSync(file: File): boolean {
  return isVideoContainerFile(file) || isAnimatedCandidateFile(file);
}
