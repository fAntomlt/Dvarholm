import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ARTIFACT_DIR =
  'C:/Users/rimta/.gemini/antigravity/brain/e2114a94-3a43-4b95-be10-92d4bab2af56';
const SPRITES_DIR = path.resolve('public/assets/sprites');
const ICONS_DIR = path.resolve('public/assets/icons');
const MAP_DIR = path.resolve('public/assets/map');

fs.mkdirSync(SPRITES_DIR, { recursive: true });
fs.mkdirSync(ICONS_DIR, { recursive: true });
fs.mkdirSync(MAP_DIR, { recursive: true });

function isBorderBg(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const chroma = max - min;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return lum >= 224 && chroma <= 28;
}

/**
 * Interior enclosed white pockets (between roof rafters, fences, sword racks, scaffolding).
 * Strict low-chroma check preserves warm cream windmill sails & parchment highlights!
 */
function isInteriorWhiteHole(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const chroma = max - min;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return lum >= 238 && chroma <= 12;
}

async function cleanSpriteBuffer(inputSharp, options = {}) {
  const { removeInteriorHoles = true, featherGroundBase = false } = options;

  const { data, info } = await inputSharp
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;
  const buf = Buffer.from(data);
  const visited = new Uint8Array(width * height);
  const isBg = new Uint8Array(width * height);

  // 1. BFS flood-fill from image borders
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;

  const enqueue = (x, y) => {
    const idx = y * width + x;
    if (visited[idx]) return;
    const o = idx * channels;
    if (isBorderBg(buf[o], buf[o + 1], buf[o + 2])) {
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

  // 2. Remove enclosed pure-white background pockets (between rafters, fences, legs, tools)
  if (removeInteriorHoles) {
    for (let i = 0; i < width * height; i++) {
      if (isBg[i]) continue;
      const o = i * channels;
      if (isInteriorWhiteHole(buf[o], buf[o + 1], buf[o + 2])) {
        isBg[i] = 1;
      }
    }
  }

  for (let i = 0; i < width * height; i++) {
    if (isBg[i]) {
      buf[i * channels + 3] = 0;
    }
  }

  // 3. 3-pass anti-alias fringe decontamination around EVERY transparent boundary (outer + interior)
  for (let pass = 0; pass < 3; pass++) {
    const updates = [];
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = y * width + x;
        const o = idx * channels;
        if (buf[o + 3] === 0) continue;

        const touchesBg =
          buf[(idx - 1) * channels + 3] < 90 ||
          buf[(idx + 1) * channels + 3] < 90 ||
          buf[(idx - width) * channels + 3] < 90 ||
          buf[(idx + width) * channels + 3] < 90;

        if (!touchesBg) continue;

        const r = buf[o];
        const g = buf[o + 1];
        const b = buf[o + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const chroma = Math.max(r, g, b) - Math.min(r, g, b);

        if (lum > 175 && chroma < 42) {
          const factor = Math.max(0, Math.min(1, (232 - lum) / 58));
          updates.push([o, Math.round(buf[o + 3] * factor), Math.round(r * 0.88), Math.round(g * 0.88), Math.round(b * 0.85)]);
        }
      }
    }
    for (const [o, newA, nr, ng, nb] of updates) {
      buf[o] = nr;
      buf[o + 1] = ng;
      buf[o + 2] = nb;
      buf[o + 3] = newA;
    }
  }

  // 4. Optional soft ground-skirt feathering on the lower 38% outer edge so buildings & plots melt naturally into the meadow
  if (featherGroundBase) {
    // Organic multi-octave noise alpha dissolution along the outer 38px of the lower ground pad
    // Breaks up the straight geometric diamond cutline so dirt/grass melts naturally into the valley!
    const dist = new Uint8Array(width * height).fill(255);
    const dQueue = new Int32Array(width * height);
    let dh = 0;
    let dt = 0;
    for (let i = 0; i < width * height; i++) {
      if (buf[i * channels + 3] < 30) {
        dist[i] = 0;
        dQueue[dt++] = i;
      }
    }
    while (dh < dt) {
      const idx = dQueue[dh++];
      const curD = dist[idx];
      if (curD >= 42) continue;
      const x = idx % width;
      const y = (idx - x) / width;
      const neighbors = [
        x > 0 ? idx - 1 : -1,
        x < width - 1 ? idx + 1 : -1,
        y > 0 ? idx - width : -1,
        y < height - 1 ? idx + width : -1,
      ];
      for (const n of neighbors) {
        if (n >= 0 && dist[n] > curD + 1) {
          dist[n] = curD + 1;
          dQueue[dt++] = n;
        }
      }
    }

    const hash2 = (x, y) => {
      const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
      return s - Math.floor(s);
    };
    const smoothNoise = (x, y) => {
      const ix = Math.floor(x), iy = Math.floor(y);
      const fx = x - ix, fy = y - iy;
      const ux = fx * fx * (3 - 2 * fx);
      const uy = fy * fy * (3 - 2 * fy);
      const a = hash2(ix, iy);
      const b = hash2(ix + 1, iy);
      const c = hash2(ix, iy + 1);
      const d = hash2(ix + 1, iy + 1);
      return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
    };

    const startY = Math.floor(height * 0.56);
    for (let y = startY; y < height; y++) {
      const verticalWeight = Math.pow((y - startY) / (height - startY), 0.75);
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        const o = idx * channels;
        const d = dist[idx];
        if (d > 0 && d <= 40 && buf[o + 3] > 0) {
          // Organic uneven noise breaks up the straight diamond edge completely
          const n =
            smoothNoise(x * 0.045, y * 0.045) * 0.65 +
            smoothNoise(x * 0.14, y * 0.14) * 0.35;
          const effectiveDist = d - n * 16;
          const edgeFade = Math.max(0, Math.min(1, effectiveDist / 28));
          const blend = 1 - verticalWeight * (1 - edgeFade);
          buf[o + 3] = Math.round(buf[o + 3] * Math.max(0, Math.min(1, blend)));
        }
      }
    }
  }

  return sharp(buf, { raw: { width, height, channels } });
}

const BUILDINGS_AND_PLOTS = [
  { out: 'keep.png', src: 'keep_raw_1798572705608.jpg', maxDim: 512, feather: true },
  { out: 'forge.png', src: 'forge_raw_1798572705255.jpg', maxDim: 512, feather: true },
  { out: 'windmill.png', src: 'windmill_raw_1798572703929.jpg', maxDim: 512, feather: true },
  { out: 'farmhouse.png', src: 'farmhouse_raw_1798572702911.jpg', maxDim: 512, feather: true },
  { out: 'scaffolding.png', src: 'scaffolding_raw_1798572705136.jpg', maxDim: 512, feather: true },
  { out: 'plot_empty.png', src: 'farm_plot_empty_isometric_1798623999949.jpg', maxDim: 384, feather: true },
  { out: 'plot_growing.png', src: 'sprouting_crop_plot_iso_1798624002458.jpg', maxDim: 384, feather: true },
  { out: 'plot_ready.png', src: 'medieval_crop_plot_ripe_1798624002763.jpg', maxDim: 384, feather: true },
  { out: 'plot_overgrown.png', src: 'overgrown_weedy_medieval_farm_plot_1798624000474.jpg', maxDim: 384, feather: true },
  { out: 'villager_farmer.png', src: 'medieval_farmer_sprite_1798624005262.jpg', maxDim: 220, feather: false },
  { out: 'villager_smith.png', src: 'medieval_blacksmith_apprentice_sprite_1798624007734.jpg', maxDim: 220, feather: false },
  { out: 'villager_woman.png', src: 'medieval_village_woman_sprite_1798624007998.jpg', maxDim: 220, feather: false },
];

for (const item of BUILDINGS_AND_PLOTS) {
  const srcPath = path.join(ARTIFACT_DIR, item.src);
  if (!fs.existsSync(srcPath)) continue;
  const cleaned = await cleanSpriteBuffer(sharp(srcPath), {
    removeInteriorHoles: true,
    featherGroundBase: item.feather,
  });
  await cleaned
    .trim({ threshold: 10 })
    .resize({ width: item.maxDim, height: item.maxDim, fit: 'inside', withoutEnlargement: true })
    .png({ compressionLevel: 9 })
    .toFile(path.join(SPRITES_DIR, item.out));
  console.log(`Re-cleaned ${item.out}`);
}
