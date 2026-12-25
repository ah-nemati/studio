// Strict explicit format lists — zero wildcards so pickers only expose allowed media types.

export const AUDIO_MIME_TYPES = [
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
];

export const IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export const VIDEO_AND_GIF_MIME_TYPES = [
  'video/mp4',
  'video/x-m4v',
  'video/webm',
  'video/quicktime',
  'video/x-matroska',
  'video/ogg',
  'video/x-msvideo',
  'video/3gpp',
  'video/3gpp2',
  'video/mpeg',
  'image/gif',
];

export const SUBTITLE_MIME_TYPES = [
  'application/x-subrip',
  'text/vtt',
  'text/plain',
];

const AUDIO_EXT_RE = /\.(mp3|wav|m4a|aac|ogg|opus|flac)$/i;
const IMAGE_EXT_RE = /\.(jpg|jpeg|png|webp)$/i;
const VIDEO_EXT_RE = /\.(mp4|m4v|webm|mov|mkv|ogv|avi|3gp|3g2|mpeg|mpg)$/i;
const GIF_EXT_RE = /\.gif$/i;
const SUBTITLE_EXT_RE = /\.(srt|vtt|lrc)$/i;

export function isAllowedAudioName(name: string, mime?: string | null): boolean {
  if (AUDIO_EXT_RE.test(name)) return true;
  if (mime && AUDIO_MIME_TYPES.includes(mime.toLowerCase())) return true;
  return false;
}

export function isAllowedImageName(name: string, mime?: string | null): boolean {
  if (IMAGE_EXT_RE.test(name)) return true;
  if (mime && IMAGE_MIME_TYPES.includes(mime.toLowerCase())) return true;
  return false;
}

export function isGifName(name: string, mime?: string | null): boolean {
  return GIF_EXT_RE.test(name) || (mime?.toLowerCase() === 'image/gif');
}

export function isAllowedVideoOrGifName(name: string, mime?: string | null): boolean {
  if (VIDEO_EXT_RE.test(name) || GIF_EXT_RE.test(name)) return true;
  if (mime && VIDEO_AND_GIF_MIME_TYPES.includes(mime.toLowerCase())) return true;
  return false;
}

export function isAllowedSubtitleName(name: string): boolean {
  return SUBTITLE_EXT_RE.test(name);
}
