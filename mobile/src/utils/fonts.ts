import type { FontFamilyOption, FontWeightOption } from '../types/studio';

export const BUNDLED_FONT_ASSETS: Record<string, number> = {
  IranNastaliq: require('../../assets/fonts/IranNastaliq.ttf'),
  Gulzar: require('../../assets/fonts/Gulzar-Regular.ttf'),
  'Noto Nastaliq Urdu': require('../../assets/fonts/NotoNastaliqUrdu-VF.ttf'),
  'Aref Ruqaa': require('../../assets/fonts/ArefRuqaa-Regular.ttf'),
  Rakkas: require('../../assets/fonts/Rakkas-Regular.ttf'),
  Mirza: require('../../assets/fonts/Mirza-Regular.ttf'),
  Vazirmatn: require('../../assets/fonts/Vazirmatn-Regular.ttf'),
  'Vazirmatn-Bold': require('../../assets/fonts/Vazirmatn-Bold.ttf'),
  Sahel: require('../../assets/fonts/Sahel-Regular.ttf'),
  'Sahel-Bold': require('../../assets/fonts/Sahel-Bold.ttf'),
  Shabnam: require('../../assets/fonts/Shabnam-Regular.ttf'),
  'Shabnam-Bold': require('../../assets/fonts/Shabnam-Bold.ttf'),
  Samim: require('../../assets/fonts/Samim-Regular.ttf'),
  Lalezar: require('../../assets/fonts/Lalezar-Regular.ttf'),
  Parastoo: require('../../assets/fonts/Parastoo-VF.ttf'),
  Tanha: require('../../assets/fonts/Tanha-Regular.ttf'),
  Gandom: require('../../assets/fonts/Gandom-Regular.ttf'),
  Katibeh: require('../../assets/fonts/Katibeh-Regular.ttf'),
  'Scheherazade New': require('../../assets/fonts/ScheherazadeNew-Regular.ttf'),
  Poppins: require('../../assets/fonts/Poppins-Bold.ttf'),
  'Bebas Neue': require('../../assets/fonts/BebasNeue-Regular.ttf'),
  'Playfair Display': require('../../assets/fonts/PlayfairDisplay-VF.ttf'),
  'Dancing Script': require('../../assets/fonts/DancingScript-VF.ttf'),
  'Great Vibes': require('../../assets/fonts/GreatVibes-Regular.ttf'),
};

export function resolvePreviewFontName(
  family: FontFamilyOption,
  weight: FontWeightOption = 400,
): string {
  const isBold = weight >= 600;
  if (family === 'Vazirmatn' && isBold) return 'Vazirmatn-Bold';
  if (family === 'Sahel' && isBold) return 'Sahel-Bold';
  if (family === 'Shabnam' && isBold) return 'Shabnam-Bold';
  return family;
}
