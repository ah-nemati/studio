import { getFontMeta, getSafeFontWeight, type TrackStyle } from '../types/studio';

/**
 * Explicitly triggers loading of every Google Font face (family + weight + style)
 * currently used by subtitle tracks and text overlays so HTML5 Canvas preview and
 * offline WebCodecs MP4 export never accidentally draw with a fallback system font.
 */
export async function ensureFontsLoadedForStyles(styles: TrackStyle[]): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;

  const uniqueSpecs = new Set<string>();
  for (const style of styles) {
    const meta = getFontMeta(style.fontFamily);
    const weight = getSafeFontWeight(style.fontFamily, style.fontWeight);
    const italicPrefix = style.italic && meta.supportsItalic ? 'italic ' : '';
    const sample = meta.category === 'persian' ? 'ابپتثجچحخگژیک' : 'AaBbMm';
    uniqueSpecs.add(`${italicPrefix}${weight} 40px "${style.fontFamily}"|||${sample}`);
  }

  const tasks: Promise<unknown>[] = [];
  for (const entry of uniqueSpecs) {
    const [fontSpec, sample] = entry.split('|||');
    tasks.push(
      document.fonts.load(fontSpec, sample).catch(() => {
        // Ignore individual network/font errors so rendering never blocks
      }),
    );
  }

  await Promise.allSettled(tasks);
  try {
    await document.fonts.ready;
  } catch {
    // Ignore
  }
}
