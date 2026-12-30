import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ARTIFACT_DIR =
  'C:/Users/rimta/.gemini/antigravity/brain/e2114a94-3a43-4b95-be10-92d4bab2af56';
const SPRITES_DIR = path.resolve('public/assets/sprites');

function isBorderBg(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return lum >= 224 && max - min <= 28;
}

function isInteriorWhiteHole(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return lum >= 238 && max - min <= 12;
}

async function cleanAndSave(srcPath, outPath, maxDim = 512, featherGroundBase = true) {
  const { data, info } = await sharp(srcPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;
  const buf = Buffer.from(data);
  const visited = new Uint8Array(width * height);
  const isBg = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0, tail = 0;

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

  for (let i = 0; i < width * height; i++) {
    if (!isBg[i]) {
      const o = i * channels;
      if (isInteriorWhiteHole(buf[o], buf[o + 1], buf[o + 2])) isBg[i] = 1;
    }
    if (isBg[i]) buf[i * channels + 3] = 0;
  }

  // Edge decontamination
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
        const [r, g, b] = [buf[o], buf[o + 1], buf[o + 2]];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const chroma = Math.max(r, g, b) - Math.min(r, g, b);
        if (lum > 175 && chroma < 42) {
          const factor = Math.max(0, Math.min(1, (232 - lum) / 58));
          updates.push([o, Math.round(buf[o + 3] * factor), Math.round(r * 0.88), Math.round(g * 0.88), Math.round(b * 0.85)]);
        }
      }
    }
    for (const [o, newA, nr, ng, nb] of updates) {
      buf[o] = nr; buf[o + 1] = ng; buf[o + 2] = nb; buf[o + 3] = newA;
    }
  }

  if (featherGroundBase) {
    const dist = new Uint8Array(width * height).fill(255);
    const dQueue = new Int32Array(width * height);
    let dh = 0, dt = 0;
    for (let i = 0; i < width * height; i++) {
      if (buf[i * channels + 3] < 30) { dist[i] = 0; dQueue[dt++] = i; }
    }
    while (dh < dt) {
      const idx = dQueue[dh++];
      const curD = dist[idx];
      if (curD >= 10) continue;
      const x = idx % width;
      const y = (idx - x) / width;
      for (const n of [x > 0 ? idx - 1 : -1, x < width - 1 ? idx + 1 : -1, y > 0 ? idx - width : -1, y < height - 1 ? idx + width : -1]) {
        if (n >= 0 && dist[n] > curD + 1) { dist[n] = curD + 1; dQueue[dt++] = n; }
      }
    }
    const startY = Math.floor(height * 0.62);
    for (let y = startY; y < height; y++) {
      const vw = (y - startY) / (height - startY);
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        const o = idx * channels;
        const d = dist[idx];
        if (d > 0 && d <= 9 && buf[o + 3] > 0) {
          buf[o + 3] = Math.round(buf[o + 3] * (1 - vw * (1 - d / 10) * 0.82));
        }
      }
    }
  }

  await sharp(buf, { raw: { width, height, channels } })
    .trim({ threshold: 10 })
    .resize({ width: maxDim, height: maxDim, fit: 'inside', withoutEnlargement: true })
    .png({ compressionLevel: 9 })
    .toFile(outPath);
}

// 1. Clean new Level-2+ Royal Foundry & Armory Forge
const forgeLv2Src = path.join(ARTIFACT_DIR, 'royal_foundry_armory_lv2_1798625108963.jpg');
if (fs.existsSync(forgeLv2Src)) {
  await cleanAndSave(forgeLv2Src, path.join(SPRITES_DIR, 'forge_lv2.png'), 540, true);
  console.log('Processed forge_lv2.png');
}

// 2. Synthesize distinct per-crop ripe models (preserving natural wood fence & dark soil!)
async function makeCropVariant(outName, colorShiftFn) {
  const { data, info } = await sharp(path.join(SPRITES_DIR, 'plot_ready.png'))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const buf = Buffer.from(data);
  const { width, height, channels } = info;

  for (let i = 0; i < width * height; i++) {
    const o = i * channels;
    if (buf[o + 3] < 40) continue;
    const [r, g, b] = [buf[o], buf[o + 1], buf[o + 2]];
    // Target golden wheat/crop highlights (bright warm yellow-gold) while leaving brown wood fences & dark soil untouched!
    const isGoldenCrop = r > 155 && g > 115 && b < 135 && r - b > 45;
    if (isGoldenCrop) {
      const [nr, ng, nb] = colorShiftFn(r, g, b);
      buf[o] = Math.max(0, Math.min(255, Math.round(nr)));
      buf[o + 1] = Math.max(0, Math.min(255, Math.round(ng)));
      buf[o + 2] = Math.max(0, Math.min(255, Math.round(nb)));
    }
  }

  await sharp(buf, { raw: { width, height, channels } })
    .png({ compressionLevel: 9 })
    .toFile(path.join(SPRITES_DIR, outName));
  console.log(`Generated ${outName}`);
}

await sharp(path.join(SPRITES_DIR, 'plot_ready.png')).toFile(path.join(SPRITES_DIR, 'plot_ready_wheat.png'));
await makeCropVariant('plot_ready_barley.png', (r, g, b) => [r * 0.96, g * 0.92, b * 0.72]);
await makeCropVariant('plot_ready_radish.png', (r, g, b) => [r * 1.04, g * 0.48, b * 0.56]); // Crimson radishes!
await makeCropVariant('plot_ready_chamomile.png', (r, g, b) => [Math.min(250, r * 1.08), Math.min(248, g * 1.15), Math.min(220, b * 1.75)]); // White-gold blossoms!
await makeCropVariant('plot_ready_saffron.png', (r, g, b) => [r * 0.86, g * 0.46, Math.min(235, b * 2.15 + 65)]); // Royal purple saffron!

// 3. Winter villager cloak variant (deep frost-blue/burgundy winter coat tint on clothing while preserving skin tone!)
for (const vName of ['villager_farmer', 'villager_smith', 'villager_woman']) {
  const { data, info } = await sharp(path.join(SPRITES_DIR, `${vName}.png`))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const buf = Buffer.from(data);
  const { width, height, channels } = info;
  for (let i = 0; i < width * height; i++) {
    const o = i * channels;
    if (buf[o + 3] < 40) continue;
    const [r, g, b] = [buf[o], buf[o + 1], buf[o + 2]];
    // Shift warm summer tunics into deep cozy winter wool (burgundy/slate-navy) while keeping warm face/hands intact
    const isTunic = g > 95 && r > 110 && b < 110 && r - b > 35;
    if (isTunic) {
      buf[o] = Math.round(r * 0.65);
      buf[o + 1] = Math.round(g * 0.52);
      buf[o + 2] = Math.min(220, Math.round(b * 1.35 + 48));
    }
  }
  await sharp(buf, { raw: { width, height, channels } })
    .png({ compressionLevel: 9 })
    .toFile(path.join(SPRITES_DIR, `${vName}_winter.png`));
  console.log(`Generated ${vName}_winter.png`);
}
