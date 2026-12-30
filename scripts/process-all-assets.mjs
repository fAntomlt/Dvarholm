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

function isBgCandidate(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const chroma = max - min;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return lum >= 226 && chroma <= 28;
}

async function removeWhiteBgBuffer(inputSharp) {
  const { data, info } = await inputSharp
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;
  const buf = Buffer.from(data);
  const visited = new Uint8Array(width * height);
  const isBg = new Uint8Array(width * height);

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

  for (let i = 0; i < width * height; i++) {
    if (isBg[i]) {
      buf[i * channels + 3] = 0;
    }
  }

  // 2-pass soft edge decontamination to eliminate white halos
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

        if (lum > 180 && chroma < 42) {
          const factor = Math.max(0, Math.min(1, (236 - lum) / 56));
          toSoften.push([o, Math.round(buf[o + 3] * factor)]);
        }
      }
    }
    for (const [o, newA] of toSoften) {
      buf[o + 3] = newA;
    }
  }

  return sharp(buf, { raw: { width, height, channels } });
}

// 1. Copy & optimize painted valley map
await sharp(path.join(ARTIFACT_DIR, 'medieval_valley_map_1798624000870.jpg'))
  .resize({ width: 2048, withoutEnlargement: true })
  .jpeg({ quality: 92 })
  .toFile(path.join(MAP_DIR, 'valley_map.jpg'));
console.log('Processed valley_map.jpg');

// 2. Process Farm Plots & Villagers
const NEW_SPRITES = [
  { out: 'plot_empty.png', src: 'farm_plot_empty_isometric_1798623999949.jpg', maxDim: 384 },
  { out: 'plot_growing.png', src: 'sprouting_crop_plot_iso_1798624002458.jpg', maxDim: 384 },
  { out: 'plot_ready.png', src: 'medieval_crop_plot_ripe_1798624002763.jpg', maxDim: 384 },
  { out: 'plot_overgrown.png', src: 'overgrown_weedy_medieval_farm_plot_1798624000474.jpg', maxDim: 384 },
  { out: 'villager_farmer.png', src: 'medieval_farmer_sprite_1798624005262.jpg', maxDim: 220 },
  { out: 'villager_smith.png', src: 'medieval_blacksmith_apprentice_sprite_1798624007734.jpg', maxDim: 220 },
  { out: 'villager_woman.png', src: 'medieval_village_woman_sprite_1798624007998.jpg', maxDim: 220 },
];

for (const item of NEW_SPRITES) {
  const cleaned = await removeWhiteBgBuffer(sharp(path.join(ARTIFACT_DIR, item.src)));
  await cleaned
    .trim({ threshold: 12 })
    .resize({ width: item.maxDim, height: item.maxDim, fit: 'inside', withoutEnlargement: true })
    .png({ compressionLevel: 9 })
    .toFile(path.join(SPRITES_DIR, item.out));
  console.log(`Processed ${item.out}`);
}

// 3. Slice 3x3 Resource & UI Icon Sheets into clean 128x128 transparent PNGs
async function sliceIconSheet(srcFile, names) {
  const srcPath = path.join(ARTIFACT_DIR, srcFile);
  const meta = await sharp(srcPath).metadata();
  const cellW = Math.floor(meta.width / 3);
  const cellH = Math.floor(meta.height / 3);

  for (let i = 0; i < names.length; i++) {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const extracted = sharp(srcPath).extract({
      left: col * cellW,
      top: row * cellH,
      width: cellW,
      height: cellH,
    });
    const cleaned = await removeWhiteBgBuffer(extracted);
    const trimmed = await cleaned.trim({ threshold: 12 }).png().toBuffer();

    await sharp(trimmed)
      .resize(112, 112, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .extend({
        top: 8,
        bottom: 8,
        left: 8,
        right: 8,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .png({ compressionLevel: 9 })
      .toFile(path.join(ICONS_DIR, `${names[i]}.png`));
    console.log(`Sliced icon ${names[i]}.png`);
  }
}

await sliceIconSheet('medieval_resource_icons_3x3_1798624005687.jpg', [
  'res_wood',
  'res_stone',
  'res_food',
  'res_gold',
  'res_iron',
  'res_firewood',
  'res_herbs',
  'res_hearth',
  'res_morale',
]);

await sliceIconSheet('medieval_ui_icons_3x3_1798624003718.jpg', [
  'ui_estate',
  'ui_forge',
  'ui_court',
  'ui_wilds',
  'ui_delves',
  'ui_world',
  'ui_codex',
  'ui_truce',
  'ui_war',
]);
