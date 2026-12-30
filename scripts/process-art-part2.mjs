import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ARTIFACT_DIR =
  'C:/Users/rimta/.gemini/antigravity/brain/e2114a94-3a43-4b95-be10-92d4bab2af56';
const SPRITES_DIR = path.resolve('public/assets/sprites');
const PORTRAITS_DIR = path.resolve('public/assets/portraits');
const ICONS_DIR = path.resolve('public/assets/icons');
const WILDS_DIR = path.resolve('public/assets/wilds');

fs.mkdirSync(SPRITES_DIR, { recursive: true });
fs.mkdirSync(PORTRAITS_DIR, { recursive: true });
fs.mkdirSync(ICONS_DIR, { recursive: true });
fs.mkdirSync(WILDS_DIR, { recursive: true });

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
  const { removeInteriorHoles = true, featherGroundBase = true, size = 512 } = options;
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
    .resize(size, size, { fit: 'inside', withoutEnlargement: false })
    .png({ compressionLevel: 9 });
}

async function main() {
  // 1. Wilds 2x2: Fisher portrait, Hunter portrait, River Pier backdrop, Forest Glade backdrop
  const wildsSrc = path.join(ARTIFACT_DIR, 'dvarholm_wilds_2x2_grid_1798659624060.jpg');
  if (fs.existsSync(wildsSrc)) {
    const meta = await sharp(wildsSrc).metadata();
    const hw = Math.floor(meta.width / 2);
    const hh = Math.floor(meta.height / 2);
    const inset = 6;
    await sharp(wildsSrc)
      .extract({ left: inset, top: inset, width: hw - inset * 2, height: hh - inset * 2 })
      .resize(360, 440, { fit: 'cover', position: 'top' })
      .jpeg({ quality: 88 })
      .toFile(path.join(PORTRAITS_DIR, 'fisher.jpg'));
    await sharp(wildsSrc)
      .extract({ left: hw + inset, top: inset, width: hw - inset * 2, height: hh - inset * 2 })
      .resize(360, 440, { fit: 'cover', position: 'top' })
      .jpeg({ quality: 88 })
      .toFile(path.join(PORTRAITS_DIR, 'hunter.jpg'));
    await sharp(wildsSrc)
      .extract({ left: inset, top: hh + inset, width: hw - inset * 2, height: hh - inset * 2 })
      .resize(640, 320, { fit: 'cover' })
      .jpeg({ quality: 88 })
      .toFile(path.join(WILDS_DIR, 'river_pier.jpg'));
    await sharp(wildsSrc)
      .extract({ left: hw + inset, top: hh + inset, width: hw - inset * 2, height: hh - inset * 2 })
      .resize(640, 320, { fit: 'cover' })
      .jpeg({ quality: 88 })
      .toFile(path.join(WILDS_DIR, 'forest_glade.jpg'));
    console.log('Saved Wilds portraits & backdrops');
  }

  // 2. Vineyard & Winter Buildings 2x2
  const vwSrc = path.join(ARTIFACT_DIR, 'medieval_sprites_2x2_grid_1798659623516.jpg');
  if (fs.existsSync(vwSrc)) {
    const meta = await sharp(vwSrc).metadata();
    const hw = Math.floor(meta.width / 2);
    const hh = Math.floor(meta.height / 2);
    const inset = 4;
    const entries = [
      ['vineyard', inset, inset, true],
      ['cottage_winter', hw + inset, inset, false],
      ['lumber_camp_winter', inset, hh + inset, false],
      ['quarry_winter', hw + inset, hh + inset, false],
    ];
    for (const [name, left, top, removeInterior] of entries) {
      const quad = sharp(vwSrc).extract({ left, top, width: hw - inset * 2, height: hh - inset * 2 });
      const cleaned = await cleanSpriteBuffer(quad, {
        removeInteriorHoles: removeInterior,
        featherGroundBase: true,
      });
      await cleaned.toFile(path.join(SPRITES_DIR, `${name}.png`));
      console.log('Saved sprite:', name);
    }
  }

  // 3. Craft & HUD Icons 3x3
  const iconSrc = path.join(ARTIFACT_DIR, 'medieval_rpg_icons_3x3_1798659635684.jpg');
  if (fs.existsSync(iconSrc)) {
    const meta = await sharp(iconSrc).metadata();
    const cw = Math.floor(meta.width / 3);
    const ch = Math.floor(meta.height / 3);
    const inset = 6;
    const names = [
      'bp_beams',
      'bp_shortsword',
      'bp_axe',
      'bp_shield',
      'bp_plowshare',
      'rec_bread',
      'rec_ale',
      'rec_salve',
      'ui_build',
    ];
    for (let idx = 0; idx < 9; idx++) {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const cell = sharp(iconSrc).extract({
        left: col * cw + inset,
        top: row * ch + inset,
        width: cw - inset * 2,
        height: ch - inset * 2,
      });
      const cleaned = await cleanSpriteBuffer(cell, {
        removeInteriorHoles: true,
        featherGroundBase: false,
        size: 160,
      });
      await cleaned.toFile(path.join(ICONS_DIR, `${names[idx]}.png`));
      console.log('Saved icon:', names[idx]);
    }
  }

  // 4. Villager 4-Frame Walk Cycle (bottom-center aligned for zero jitter!)
  const walkSrc = path.join(ARTIFACT_DIR, 'villager_walk_cycle_1798659633287.jpg');
  if (fs.existsSync(walkSrc)) {
    const meta = await sharp(walkSrc).metadata();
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
      const quad = sharp(walkSrc).extract({ left, top, width: hw - inset * 2, height: hh - inset * 2 });
      const cleaned = await cleanSpriteBuffer(quad, {
        removeInteriorHoles: true,
        featherGroundBase: false,
        size: 140,
      });
      await cleaned.toFile(path.join(SPRITES_DIR, `villager_walk_${i + 1}.png`));
      console.log(`Saved villager_walk_${i + 1}.png`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
