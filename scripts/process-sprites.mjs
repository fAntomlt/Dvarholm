import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ARTIFACT_DIR =
  'C:/Users/rimta/.gemini/antigravity/brain/e2114a94-3a43-4b95-be10-92d4bab2af56';
const OUT_DIR = path.resolve('public/assets/sprites');

const SPRITE_MAP = [
  { out: 'keep.png', src: 'keep_raw_1798572705608.jpg' },
  { out: 'forge.png', src: 'forge_raw_1798572705255.jpg' },
  { out: 'windmill.png', src: 'windmill_raw_1798572703929.jpg' },
  { out: 'farmhouse.png', src: 'farmhouse_raw_1798572702911.jpg' },
  { out: 'scaffolding.png', src: 'scaffolding_raw_1798572705136.jpg' },
];

function isBgCandidate(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const chroma = max - min;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return lum >= 228 && chroma <= 26;
}

async function processSprite(srcPath, outPath) {
  const { data, info } = await sharp(srcPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;
  const buf = Buffer.from(data);
  const visited = new Uint8Array(width * height);
  const isBg = new Uint8Array(width * height);

  // BFS flood-fill from image border pixels only so interior highlights (e.g. linen sails) stay intact
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;

  const enqueue = (x, y) => {
    const idx = y * width + x;
    if (visited[idx]) return;
    const o = idx * channels;
    if (isBgCandidate(buf[o], buf[o + 1], buf[o + 2])) {
      visited[idx] = 1;
      isBg[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < width; x++) {
    enqueue(x, 0);
    enqueue(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    enqueue(0, y);
    enqueue(width - 1, y);
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % width;
    const y = (idx - x) / width;

    if (x > 0) enqueue(x - 1, y);
    if (x < width - 1) enqueue(x + 1, y);
    if (y > 0) enqueue(x, y - 1);
    if (y < height - 1) enqueue(x, y + 1);
  }

  // Apply transparency to background pixels
  for (let i = 0; i < width * height; i++) {
    if (isBg[i]) {
      buf[i * channels + 3] = 0;
    }
  }

  // Edge decontamination & 2px soft alpha feathering to eliminate white fringes
  for (let pass = 0; pass < 2; pass++) {
    const toSoften = [];
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = y * width + x;
        const o = idx * channels;
        if (buf[o + 3] === 0) continue;

        const touchesBg =
          buf[(idx - 1) * channels + 3] < 80 ||
          buf[(idx + 1) * channels + 3] < 80 ||
          buf[(idx - width) * channels + 3] < 80 ||
          buf[(idx + width) * channels + 3] < 80;

        if (!touchesBg) continue;

        const r = buf[o];
        const g = buf[o + 1];
        const b = buf[o + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const chroma = Math.max(r, g, b) - Math.min(r, g, b);

        if (lum > 185 && chroma < 38) {
          const factor = Math.max(0, Math.min(1, (238 - lum) / 55));
          toSoften.push([o, Math.round(buf[o + 3] * factor)]);
        }
      }
    }
    for (const [o, newA] of toSoften) {
      buf[o + 3] = newA;
    }
  }

  await sharp(buf, { raw: { width, height, channels } })
    .trim({ threshold: 10 })
    .resize({ width: 512, height: 512, fit: 'inside', withoutEnlargement: true })
    .png({ compressionLevel: 9 })
    .toFile(outPath);

  console.log(`Processed ${path.basename(outPath)}`);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const item of SPRITE_MAP) {
  await processSprite(path.join(ARTIFACT_DIR, item.src), path.join(OUT_DIR, item.out));
}
