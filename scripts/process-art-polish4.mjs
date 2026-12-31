import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const SRC_SHEET =
  'C:/Users/rimta/.gemini/antigravity/brain/e2114a94-3a43-4b95-be10-92d4bab2af56/medieval_lvl2_buildings_fisher_sheet_1798717009890.jpg';
const PUB = path.resolve('public/assets');

function ensureDir(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
}

async function extractTransparentSprite(inputBuf, outPath, maxDim = 512) {
  ensureDir(outPath);
  const { data, info } = await sharp(inputBuf)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const w = info.width;
  const h = info.height;
  const visited = new Uint8Array(w * h);
  const isNearWhite = (idx) => {
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    return r >= 230 && g >= 230 && b >= 230 && maxC - minC <= 26;
  };

  const q = new Int32Array(w * h);
  let head = 0;
  let tail = 0;
  const push = (x, y) => {
    const p = y * w + x;
    if (visited[p] || !isNearWhite(p * 4)) return;
    visited[p] = 1;
    q[tail++] = p;
  };
  for (let x = 0; x < w; x++) {
    push(x, 0);
    push(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    push(0, y);
    push(w - 1, y);
  }
  while (head < tail) {
    const p = q[head++];
    data[p * 4 + 3] = 0;
    const x = p % w;
    const y = (p - x) / w;
    if (x > 0) push(x - 1, y);
    if (x < w - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < h - 1) push(x, y + 1);
  }

  // Enclosed interior pure-white pocket cleaner
  const isPureWhitePocket = (idx) => {
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const a = data[idx + 3];
    return a > 0 && r >= 242 && g >= 242 && b >= 242 && Math.max(r, g, b) - Math.min(r, g, b) <= 16;
  };
  const seen = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (seen[i] || !isPureWhitePocket(i * 4)) continue;
    const comp = [];
    let cHead = 0;
    seen[i] = 1;
    comp.push(i);
    while (cHead < comp.length) {
      const p = comp[cHead++];
      const x = p % w;
      const y = (p - x) / w;
      const nbrs = [
        x > 0 ? p - 1 : -1,
        x < w - 1 ? p + 1 : -1,
        y > 0 ? p - w : -1,
        y < h - 1 ? p + w : -1,
      ];
      for (const n of nbrs) {
        if (n >= 0 && !seen[n] && isPureWhitePocket(n * 4)) {
          seen[n] = 1;
          comp.push(n);
        }
      }
    }
    if (comp.length >= 18) {
      for (const p of comp) data[p * 4 + 3] = 0;
    }
  }

  // 1px border anti-halo
  const alphaCopy = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) alphaCopy[i] = data[i * 4 + 3];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (alphaCopy[p] === 0) continue;
      if (
        alphaCopy[p - 1] === 0 ||
        alphaCopy[p + 1] === 0 ||
        alphaCopy[p - w] === 0 ||
        alphaCopy[p + w] === 0
      ) {
        const idx = p * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        if (r > 205 && g > 205 && b > 205 && Math.max(r, g, b) - Math.min(r, g, b) < 35) {
          data[idx + 3] = 0;
        }
      }
    }
  }

  const trimmed = await sharp(data, { raw: { width: w, height: h, channels: 4 } })
    .trim({ threshold: 10 })
    .resize(maxDim, maxDim, { fit: 'inside', withoutEnlargement: true })
    .png({ compressionLevel: 9 })
    .toBuffer();

  await sharp(trimmed).toFile(outPath);
  console.log('Extracted:', path.relative(PUB, outPath));
}

/**
 * Generates a pixel-identical Summer-base Winter snow-capped overlay!
 * Paints soft crisp snow drifts on upward-facing top edges & cools the lower tones.
 */
async function createWinterSnowOverlay(srcRel, outRel, snowDepth = 16, maxSnowYRatio = 0.68) {
  const srcPath = path.join(PUB, srcRel);
  const outPath = path.join(PUB, outRel);
  const { data, info } = await sharp(srcPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const w = info.width;
  const h = info.height;
  const out = Buffer.from(data);

  // Measure vertical distance from top transparent boundary per column
  for (let x = 0; x < w; x++) {
    let depth = 999;
    for (let y = 0; y < h; y++) {
      const idx = (y * w + x) * 4;
      const a = data[idx + 3];
      if (a < 40) {
        depth = 0;
        continue;
      }
      depth++;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      // Subtle cool winter desaturation/chill across the entire sprite
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      let nr = r * 0.78 + lum * 0.16 + 10;
      let ng = g * 0.82 + lum * 0.14 + 14;
      let nb = b * 0.86 + lum * 0.12 + 24;

      // Snow accumulation on upward-facing surfaces (upper portion of sprite, wavy natural drift edge)
      const wave = Math.sin(x * 0.11) * 3.5 + Math.cos(x * 0.27) * 2.0;
      const effDepth = snowDepth + wave;
      if (y < h * maxSnowYRatio && depth <= effDepth && lum > 36) {
        const snowStrength = Math.max(0, Math.min(1, 1 - (depth - 2) / Math.max(4, effDepth)));
        const blend = 0.35 + snowStrength * 0.58;
        nr = nr * (1 - blend) + 236 * blend;
        ng = ng * (1 - blend) + 244 * blend;
        nb = nb * (1 - blend) + 252 * blend;
      }

      out[idx] = Math.max(0, Math.min(255, Math.round(nr)));
      out[idx + 1] = Math.max(0, Math.min(255, Math.round(ng)));
      out[idx + 2] = Math.max(0, Math.min(255, Math.round(nb)));
    }
  }

  await sharp(out, { raw: { width: w, height: h, channels: 4 } })
    .png({ compressionLevel: 9 })
    .toFile(outPath);
  console.log('Winter overlay:', outRel);
}

/** Shifts green foliage pixels cleanly into fiery Autumn amber-gold OR fresh Spring blossom! */
async function createFoliageSeasonVariant(srcRel, outRel, mode) {
  const srcPath = path.join(PUB, srcRel);
  const outPath = path.join(PUB, outRel);
  const { data, info } = await sharp(srcPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const w = info.width;
  const h = info.height;
  const out = Buffer.from(data);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const a = data[idx + 3];
      if (a < 20) continue;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      // Detect foliage green pixels cleanly (leaves trunk/wood/berries untouched!)
      const isFoliage = g > r * 1.04 && g > b * 1.12 && g > 42;
      if (!isFoliage) continue;

      if (mode === 'autumn') {
        // Transform lush greens into rich medieval autumn amber, burnt orange, and gold!
        const shade = (g - b) / 255;
        const warmth = Math.sin(x * 0.08 + y * 0.06) * 18;
        out[idx] = Math.min(255, Math.round(g * 1.24 + 28 + warmth));
        out[idx + 1] = Math.min(255, Math.round(g * 0.72 + r * 0.24));
        out[idx + 2] = Math.max(12, Math.round(b * 0.62 - shade * 15));
      } else if (mode === 'spring') {
        // Brighter fresh spring emerald with scattered soft pink blossom highlights on sunlit crown!
        const blossom =
          y < h * 0.68 &&
          g > 115 &&
          Math.sin(x * 0.29) * Math.cos(y * 0.31) > 0.68;
        if (blossom) {
          out[idx] = Math.min(255, Math.round(r * 0.35 + 245 * 0.65));
          out[idx + 1] = Math.min(255, Math.round(g * 0.35 + 194 * 0.65));
          out[idx + 2] = Math.min(255, Math.round(b * 0.35 + 214 * 0.65));
        } else {
          out[idx] = Math.min(255, Math.round(r * 0.96 + 6));
          out[idx + 1] = Math.min(255, Math.round(g * 1.12 + 8));
          out[idx + 2] = Math.min(255, Math.round(b * 0.98 + 4));
        }
      }
    }
  }

  await sharp(out, { raw: { width: w, height: h, channels: 4 } })
    .png({ compressionLevel: 9 })
    .toFile(outPath);
  console.log(`${mode} foliage:`, outRel);
}

async function main() {
  const meta = await sharp(SRC_SHEET).metadata();
  const hw = Math.floor(meta.width / 2);
  const hh = Math.floor(meta.height / 2);
  const cells = [
    { box: { left: 0, top: 0, width: hw, height: hh }, out: 'sprites/farmhouse_lv2.png', dim: 512 },
    { box: { left: hw, top: 0, width: meta.width - hw, height: hh }, out: 'sprites/windmill_lv2.png', dim: 512 },
    { box: { left: 0, top: hh, width: hw, height: meta.height - hh }, out: 'wilds/fisher_sprite.png', dim: 320 },
    { box: { left: hw, top: hh, width: meta.width - hw, height: meta.height - hh }, out: 'sprites/forge_lv2.png', dim: 512 },
  ];
  for (const c of cells) {
    const buf = await sharp(SRC_SHEET).extract(c.box).toBuffer();
    await extractTransparentSprite(buf, path.join(PUB, c.out), c.dim);
  }

  // Summer-base Winter snow overlays for new Lv.2 buildings
  await createWinterSnowOverlay('sprites/farmhouse_lv2.png', 'sprites/farmhouse_lv2_winter.png', 18, 0.65);
  await createWinterSnowOverlay('sprites/windmill_lv2.png', 'sprites/windmill_lv2_winter.png', 16, 0.55);
  await createWinterSnowOverlay('sprites/forge_lv2.png', 'sprites/forge_lv2_winter.png', 16, 0.6);

  // Summer-base Winter snow overlays for all 5 Husbandry Pens/Orchards
  for (const key of ['coop', 'apiary', 'pasture', 'orchard', 'vineyard']) {
    await createWinterSnowOverlay(`sprites/${key}.png`, `sprites/${key}_winter.png`, 14, 0.62);
  }

  // Seasonal Natural Nodes (Trees, Rocks, Berry Bushes!)
  await createWinterSnowOverlay('sprites/tree.png', 'sprites/tree_winter.png', 20, 0.72);
  await createWinterSnowOverlay('sprites/rock.png', 'sprites/rock_winter.png', 16, 0.58);
  await createWinterSnowOverlay('sprites/berry_bush.png', 'sprites/berry_bush_winter.png', 14, 0.65);
  await createFoliageSeasonVariant('sprites/tree.png', 'sprites/tree_autumn.png', 'autumn');
  await createFoliageSeasonVariant('sprites/tree.png', 'sprites/tree_spring.png', 'spring');
  await createFoliageSeasonVariant('sprites/berry_bush.png', 'sprites/berry_bush_autumn.png', 'autumn');
  await createFoliageSeasonVariant('sprites/berry_bush.png', 'sprites/berry_bush_spring.png', 'spring');

  console.log('ALL POLISH-4 ASSETS GENERATED CLEANLY!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
