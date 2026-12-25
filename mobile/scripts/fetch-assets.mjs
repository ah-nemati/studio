import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mobileRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(mobileRoot, '..');

const appFontsDir = path.join(mobileRoot, 'assets', 'fonts');
const nativeFontsDir = path.join(
  mobileRoot,
  'modules',
  'lyricforge-exporter',
  'android',
  'src',
  'main',
  'assets',
  'fonts',
);
const assetsDir = path.join(mobileRoot, 'assets');

fs.mkdirSync(appFontsDir, { recursive: true });
fs.mkdirSync(nativeFontsDir, { recursive: true });
fs.mkdirSync(assetsDir, { recursive: true });

// Verified HTTP 200 TTF sources (static preferred for universal Android API 24+ rendering).
const FONTS = [
  // Nastaliq & Persian Calligraphy
  {
    file: 'IranNastaliq.ttf',
    url: 'https://cdn.jsdelivr.net/gh/font-store/font-IranNastaliq@master/WebFonts/IranNastaliq-Web.ttf',
  },
  {
    file: 'Gulzar-Regular.ttf',
    url: 'https://raw.githubusercontent.com/google/fonts/main/ofl/gulzar/Gulzar-Regular.ttf',
  },
  {
    file: 'NotoNastaliqUrdu-VF.ttf',
    url: 'https://raw.githubusercontent.com/google/fonts/main/ofl/notonastaliqurdu/NotoNastaliqUrdu%5Bwght%5D.ttf',
  },
  {
    file: 'ArefRuqaa-Regular.ttf',
    url: 'https://raw.githubusercontent.com/google/fonts/main/ofl/arefruqaa/ArefRuqaa-Regular.ttf',
  },
  {
    file: 'Rakkas-Regular.ttf',
    url: 'https://raw.githubusercontent.com/google/fonts/main/ofl/rakkas/Rakkas-Regular.ttf',
  },
  {
    file: 'Mirza-Regular.ttf',
    url: 'https://raw.githubusercontent.com/google/fonts/main/ofl/mirza/Mirza-Regular.ttf',
  },
  // Persian Modern, Reels & Literary
  {
    file: 'Vazirmatn-Regular.ttf',
    url: 'https://cdn.jsdelivr.net/gh/rastikerdar/vazirmatn@v33.003/fonts/ttf/Vazirmatn-Regular.ttf',
  },
  {
    file: 'Vazirmatn-Bold.ttf',
    url: 'https://cdn.jsdelivr.net/gh/rastikerdar/vazirmatn@v33.003/fonts/ttf/Vazirmatn-Bold.ttf',
  },
  {
    file: 'Sahel-Regular.ttf',
    url: 'https://cdn.jsdelivr.net/gh/rastikerdar/sahel-font@v3.4.0/dist/Sahel.ttf',
  },
  {
    file: 'Sahel-Bold.ttf',
    url: 'https://cdn.jsdelivr.net/gh/rastikerdar/sahel-font@v3.4.0/dist/Sahel-Bold.ttf',
  },
  {
    file: 'Shabnam-Regular.ttf',
    url: 'https://cdn.jsdelivr.net/gh/rastikerdar/shabnam-font@v5.0.1/dist/Shabnam.ttf',
  },
  {
    file: 'Shabnam-Bold.ttf',
    url: 'https://cdn.jsdelivr.net/gh/rastikerdar/shabnam-font@v5.0.1/dist/Shabnam-Bold.ttf',
  },
  {
    file: 'Samim-Regular.ttf',
    url: 'https://cdn.jsdelivr.net/gh/rastikerdar/samim-font@v4.0.5/dist/Samim.ttf',
  },
  {
    file: 'Lalezar-Regular.ttf',
    url: 'https://raw.githubusercontent.com/google/fonts/main/ofl/lalezar/Lalezar-Regular.ttf',
  },
  {
    file: 'Parastoo-VF.ttf',
    url: 'https://raw.githubusercontent.com/google/fonts/main/ofl/parastoo/Parastoo%5Bwght%5D.ttf',
  },
  {
    file: 'Tanha-Regular.ttf',
    url: 'https://cdn.jsdelivr.net/gh/rastikerdar/tanha-font@v0.10/dist/Tanha.ttf',
  },
  {
    file: 'Gandom-Regular.ttf',
    url: 'https://cdn.jsdelivr.net/gh/rastikerdar/gandom-font@v0.7/dist/Gandom.ttf',
  },
  {
    file: 'Katibeh-Regular.ttf',
    url: 'https://raw.githubusercontent.com/google/fonts/main/ofl/katibeh/Katibeh-Regular.ttf',
  },
  {
    file: 'ScheherazadeNew-Regular.ttf',
    url: 'https://raw.githubusercontent.com/google/fonts/main/ofl/scheherazadenew/ScheherazadeNew-Regular.ttf',
  },
  // Latin Instagram Reels Fonts
  {
    file: 'Poppins-Bold.ttf',
    url: 'https://raw.githubusercontent.com/google/fonts/main/ofl/poppins/Poppins-Bold.ttf',
  },
  {
    file: 'BebasNeue-Regular.ttf',
    url: 'https://raw.githubusercontent.com/google/fonts/main/ofl/bebasneue/BebasNeue-Regular.ttf',
  },
  {
    file: 'PlayfairDisplay-VF.ttf',
    url: 'https://raw.githubusercontent.com/google/fonts/main/ofl/playfairdisplay/PlayfairDisplay%5Bwght%5D.ttf',
  },
  {
    file: 'DancingScript-VF.ttf',
    url: 'https://raw.githubusercontent.com/google/fonts/main/ofl/dancingscript/DancingScript%5Bwght%5D.ttf',
  },
  {
    file: 'GreatVibes-Regular.ttf',
    url: 'https://raw.githubusercontent.com/google/fonts/main/ofl/greatvibes/GreatVibes-Regular.ttf',
  },
];

function isValidFontBuffer(buf) {
  if (!buf || buf.length < 10_000) return false;
  const sig = buf.subarray(0, 4).toString('hex');
  return (
    sig === '00010000' || // TrueType SFNT
    sig === '4f54544f' || // OpenType CFF ('OTTO')
    sig === '74727565'    // Apple TrueType ('true')
  );
}

async function downloadFont(entry) {
  const destApp = path.join(appFontsDir, entry.file);
  const destNative = path.join(nativeFontsDir, entry.file);

  if (fs.existsSync(destApp)) {
    const existing = fs.readFileSync(destApp);
    if (isValidFontBuffer(existing)) {
      fs.copyFileSync(destApp, destNative);
      return { file: entry.file, bytes: existing.length, cached: true };
    }
  }

  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(entry.url, {
        redirect: 'follow',
        headers: { 'User-Agent': 'LyricForge-Build/1.0' },
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const arr = await res.arrayBuffer();
      const buf = Buffer.from(arr);
      if (!isValidFontBuffer(buf)) {
        throw new Error(`Invalid SFNT font header (${buf.subarray(0, 4).toString('hex')}, ${buf.length}B)`);
      }
      fs.writeFileSync(destApp, buf);
      fs.writeFileSync(destNative, buf);
      return { file: entry.file, bytes: buf.length, cached: false };
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 800 * attempt));
    }
  }
  throw new Error(`Failed to fetch ${entry.file} from ${entry.url}: ${lastErr?.message}`);
}

function generateIcons() {
  const iconSvg = path.join(repoRoot, 'public', 'icon.svg');
  const iconPng = path.join(assetsDir, 'icon.png');
  const adaptivePng = path.join(assetsDir, 'adaptive-icon.png');
  const splashPng = path.join(assetsDir, 'splash-icon.png');

  if (!fs.existsSync(iconSvg)) {
    throw new Error(`Missing source icon SVG: ${iconSvg}`);
  }

  // Adaptive foreground SVG with safe padding around the badge
  const adaptiveSvgPath = path.join(assetsDir, '_adaptive-tmp.svg');
  const adaptiveSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#38bdf8" />
      <stop offset="55%" stop-color="#6366f1" />
      <stop offset="100%" stop-color="#fbbf24" />
    </linearGradient>
  </defs>
  <rect x="212" y="212" width="600" height="600" rx="136" fill="url(#g)" />
  <rect x="338" y="371" width="348" height="282" rx="52" fill="#090a0e" />
  <path d="M463 444l132 68-132 68V444z" fill="#f8fafc" />
</svg>`;
  fs.writeFileSync(adaptiveSvgPath, adaptiveSvg);

  try {
    execSync(`rsvg-convert -w 1024 -h 1024 "${iconSvg}" -o "${iconPng}"`, { stdio: 'inherit' });
    execSync(`rsvg-convert -w 1024 -h 1024 "${adaptiveSvgPath}" -o "${adaptivePng}"`, { stdio: 'inherit' });
    execSync(`rsvg-convert -w 512 -h 512 "${adaptiveSvgPath}" -o "${splashPng}"`, { stdio: 'inherit' });
  } finally {
    if (fs.existsSync(adaptiveSvgPath)) fs.unlinkSync(adaptiveSvgPath);
  }
}

async function main() {
  console.log(`Fetching ${FONTS.length} verified TTF fonts...`);
  let totalBytes = 0;
  for (const font of FONTS) {
    const info = await downloadFont(font);
    totalBytes += info.bytes;
    console.log(
      `  ✓ ${info.file} (${(info.bytes / 1024).toFixed(1)} KB)${info.cached ? ' [cached]' : ''}`,
    );
  }
  console.log(`Total bundled font size: ${(totalBytes / (1024 * 1024)).toFixed(2)} MB`);

  if (process.argv.includes('--with-icons')) {
    console.log('Generating PNG icons from public/icon.svg...');
    generateIcons();
    console.log('  ✓ icon.png, adaptive-icon.png, splash-icon.png');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
