export const VIDEO_AND_ANIMATED_ACCEPT = [
  'video/*',
  'image/gif',
  'image/webp',
  'image/apng',
  '.mp4',
  '.m4v',
  '.webm',
  '.mov',
  '.mkv',
  '.ogv',
  '.ogg',
  '.avi',
  '.3gp',
  '.3g2',
  '.flv',
  '.ts',
  '.mts',
  '.m2ts',
  '.wmv',
  '.mpeg',
  '.mpg',
  '.gif',
  '.webp',
  '.apng',
].join(',');

export const ALL_MEDIA_ACCEPT = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/apng',
  VIDEO_AND_ANIMATED_ACCEPT,
  '.jpg',
  '.jpeg',
  '.png',
].join(',');

const VIDEO_EXT_REGEX = /\.(mp4|m4v|webm|mov|mkv|ogv|avi|3gp|3g2|flv|ts|mts|m2ts|wmv|mpeg|mpg)$/i;
const ANIMATED_EXT_REGEX = /\.(gif|apng)$/i;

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
  if (file.type.startsWith('video/')) return true;
  return VIDEO_EXT_REGEX.test(file.name);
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
