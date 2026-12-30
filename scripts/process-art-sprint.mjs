import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ARTIFACT_DIR =
  'C:/Users/rimta/.gemini/antigravity/brain/e2114a94-3a43-4b95-be10-92d4bab2af56';
const SPRITES_DIR = path.resolve('public/assets/sprites');
const PORTRAITS_DIR = path.resolve('public/assets/portraits');
const MAP_DIR = path.resolve('public/assets/map');

fs.mkdirSync(SPRITES_DIR, { recursive: true });
fs.mkdirSync(PORTRAITS_DIR, { recursive: true });
fs.mkdirSync(MAP_DIR, { recursive: true });

function isBorderBg(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const chroma = max - min;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return lum >= 224 && chroma <= 28;
}

function isInteriorWhiteHole(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const chroma = max - min;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return lum >= 240 && chroma <= 10;
}

async function cleanSpriteBuffer(inputSharp, options = {}) {
  const { removeInteriorHoles = true, featherGroundBase = true } = options;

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
    if (isBg[i]) buf[i * channels + 3] = 0;
  }

  // 3-pass fringe decontamination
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
        if (lum >= 205 && chroma <= 32) {
          updates.push([o, 0]);
        } else if (lum >= 182 && chroma <= 38) {
          updates.push([o, Math.round(buf[o + 3] * 0.42)]);
        }
      }
    }
    for (const [o, a] of updates) buf[o + 3] = a;
  }

  // Soft organic bottom-skirt ground blend
  if (featherGroundBase) {
    let bottomY = height - 1;
    outer: for (let y = height - 1; y >= 0; y--) {
      for (let x = 0; x < width; x++) {
        if (buf[(y * width + x) * channels + 3] > 20) {
          bottomY = y;
          break outer;
        }
      }
    }
    const featherBand = Math.max(16, Math.round(height * 0.075));
    for (let y = Math.max(0, bottomY - featherBand); y <= bottomY; y++) {
      const distFromBottom = bottomY - y;
      for (let x = 0; x < width; x++) {
        const o = (y * width + x) * channels;
        if (buf[o + 3] === 0) continue;
        const wave = Math.sin(x * 0.11) * 3.5 + Math.cos(x * 0.27) * 2.2;
        const effDist = distFromBottom + wave;
        if (effDist < featherBand) {
          const factor = Math.max(0, Math.min(1, effDist / featherBand));
          buf[o + 3] = Math.round(buf[o + 3] * Math.pow(factor, 0.72));
        }
      }
    }
  }

  return sharp(buf, { raw: { width, height, channels } })
    .trim({ threshold: 8 })
    .resize(512, 512, { fit: 'inside', withoutEnlargement: false })
    .png({ compressionLevel: 9 });
}

async function slice2x2Portraits(srcFile, names) {
  const full = path.join(ARTIFACT_DIR, srcFile);
  if (!fs.existsSync(full)) return;
  const meta = await sharp(full).metadata();
  const hw = Math.floor(meta.width / 2);
  const hh = Math.floor(meta.height / 2);
  const inset = 6; // trim any tiny edge seam
  const coords = [
    [inset, inset],
    [hw + inset, inset],
    [inset, hh + inset],
    [hw + inset, hh + inset],
  ];
  for (let i = 0; i < 4; i++) {
    const [left, top] = coords[i];
    await sharp(full)
      .extract({ left, top, width: hw - inset * 2, height: hh - inset * 2 })
      .resize(360, 440, { fit: 'cover', position: 'top' })
      .jpeg({ quality: 88 })
      .toFile(path.join(PORTRAITS_DIR, `${names[i]}.jpg`));
    console.log('Saved portrait:', names[i]);
  }
}

async function slice2x2Sprites(srcFile, names, opts = {}) {
  const full = path.join(ARTIFACT_DIR, srcFile);
  if (!fs.existsSync(full)) return;
  const meta = await sharp(full).metadata();
  const hw = Math.floor(meta.width / 2);
  const hh = Math.floor(meta.height / 2);
  const inset = 4;
  const coords = [
    [inset, inset],
    [hw + inset, inset],
    [inset, hh + inset],
    [hw + inset, hh + inset],
  ];
  for (let i = 0; i < 4; i++) {
    const [left, top] = coords[i];
    const quad = sharp(full).extract({
      left,
      top,
      width: hw - inset * 2,
      height: hh - inset * 2,
    });
    const cleaned = await cleanSpriteBuffer(quad, opts);
    await cleaned.toFile(path.join(SPRITES_DIR, `${names[i]}.png`));
    console.log('Saved sprite:', names[i]);
  }
}

async function main() {
  // 1. Bespoke Seasonal Maps
  const autumnSrc = path.join(ARTIFACT_DIR, 'golden_autumn_valley_1798658409935.jpg');
  if (fs.existsSync(autumnSrc)) {
    await sharp(autumnSrc).resize(2048, 1152, { fit: 'cover' }).jpeg({ quality: 86 }).toFile(path.join(MAP_DIR, 'valley_autumn.jpg'));
    console.log('Saved map: valley_autumn.jpg');
  }
  const winterSrc = path.join(ARTIFACT_DIR, 'cozy_winter_valley_map_1798658448239.jpg');
  if (fs.existsSync(winterSrc)) {
    await sharp(winterSrc).resize(2048, 1152, { fit: 'cover' }).jpeg({ quality: 86 }).toFile(path.join(MAP_DIR, 'valley_winter.jpg'));
    console.log('Saved map: valley_winter.jpg');
  }

  // 2. 8 Hand-Painted Crusader-Kings NPC Portraits
  await slice2x2Portraits('medieval_portraits_grid_1798658411335.jpg', [
    'blacksmith',
    'croupier',
    'cook',
    'merchant',
  ]);
  await slice2x2Portraits('medieval_portraits_2x2_1798658412879.jpg', [
    'peddler',
    'herbalist',
    'knight',
    'smuggler',
  ]);

  // 3. Sheet C: Missing Buildings
  await slice2x2Sprites('medieval_buildings_grid_1_1798658449776.jpg', [
    'cottage',
    'lumber_camp',
    'quarry',
    'granary',
  ]);

  // 4. Sheet D: Upgraded Tier Buildings
  await slice2x2Sprites('medieval_buildings_tier_grid_1798658450925.jpg', [
    'keep_lv1',
    'keep_lv3',
    'windmill_lv2',
    'farmhouse_lv2',
  ]);

  // 5. Sheet E: Husbandry Pens & Orchards
  await slice2x2Sprites('medieval_farm_husbandry_orchard_2x2_1798658447930.jpg', [
    'coop',
    'apiary',
    'pasture',
    'orchard',
  ]);

  // 6. Sheet F: Natural World Props & Caravan Wagon
  await slice2x2Sprites('medieval_world_props_2x2_grid_1798658447018.jpg', [
    'tree',
    'rock',
    'berry_bush',
    'caravan_wagon',
  ]);

  // 7. Optional Batch 5: Winter Snow-Covered Buildings (if present in artifact dir!)
  const files = fs.readdirSync(ARTIFACT_DIR);
  const winterSheet = files.find((f) => f.includes('winter') && f.includes('building') && f.endsWith('.jpg'));
  if (winterSheet) {
    await slice2x2Sprites(
      winterSheet,
      ['keep_winter', 'forge_winter', 'windmill_winter', 'farmhouse_winter'],
      { removeInteriorHoles: false, featherGroundBase: true }, // Preserve bright white snow roofs!
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
