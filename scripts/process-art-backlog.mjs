import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const BRAIN =
  'C:/Users/rimta/.gemini/antigravity/brain/e2114a94-3a43-4b95-be10-92d4bab2af56';
const PUBLIC = 'c:/Users/rimta/Desktop/AI/AgeGame/public/assets';

for (const sub of ['sprites', 'icons', 'forge', 'wilds', 'map']) {
  fs.mkdirSync(path.join(PUBLIC, sub), { recursive: true });
}

/**
 * Flood-fill removes pure/near-white background connected to cell edges,
 * then feathers & despills any 1-2px bright white fringe halo!
 */
async function cleanCellToPng(buf, outPath, maxDim = 320, whiteThresh = 232) {
  const { data, info } = await sharp(buf)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const w = info.width;
  const h = info.height;
  const pixels = new Uint8Array(data);
  const visited = new Uint8Array(w * h);
  const isBg = new Uint8Array(w * h);

  const isNearWhite = (idx) => {
    const r = pixels[idx * 4];
    const g = pixels[idx * 4 + 1];
    const b = pixels[idx * 4 + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    return r >= whiteThresh && g >= whiteThresh && b >= whiteThresh && maxC - minC <= 26;
  };

  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const pushSeed = (x, y) => {
    const idx = y * w + x;
    if (visited[idx]) return;
    if (!isNearWhite(idx)) return;
    visited[idx] = 1;
    isBg[idx] = 1;
    queue[tail++] = idx;
  };

  for (let x = 0; x < w; x++) {
    pushSeed(x, 0);
    pushSeed(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    pushSeed(0, y);
    pushSeed(w - 1, y);
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) pushSeed(x - 1, y);
    if (x + 1 < w) pushSeed(x + 1, y);
    if (y > 0) pushSeed(x, y - 1);
    if (y + 1 < h) pushSeed(x, y + 1);
  }

  // Clear background pixels
  for (let i = 0; i < w * h; i++) {
    if (isBg[i]) {
      pixels[i * 4 + 3] = 0;
    }
  }

  // 2-pass anti-halo edge cleanup (removes bright white fringe pixels touching transparency)
  for (let pass = 0; pass < 2; pass++) {
    const toFade = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const a = pixels[i * 4 + 3];
        if (a === 0) continue;
        const touchesBg =
          pixels[(i - 1) * 4 + 3] === 0 ||
          pixels[(i + 1) * 4 + 3] === 0 ||
          pixels[(i - w) * 4 + 3] === 0 ||
          pixels[(i + w) * 4 + 3] === 0;
        if (!touchesBg) continue;
        const r = pixels[i * 4];
        const g = pixels[i * 4 + 1];
        const b = pixels[i * 4 + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const sat = Math.max(r, g, b) - Math.min(r, g, b);
        if (lum > 205 && sat < 32) {
          toFade.push(i);
        } else if (lum > 175 && sat < 24 && pass === 0) {
          pixels[i * 4 + 3] = Math.round(a * 0.45);
        }
      }
    }
    for (const i of toFade) {
      pixels[i * 4 + 3] = 0;
    }
  }

  // Trim tight bounding box with small transparent padding
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (pixels[(y * w + x) * 4 + 3] > 16) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (minX >= maxX || minY >= maxY) {
    throw new Error(`Empty sprite after background removal for ${outPath}`);
  }
  const pad = 4;
  const cropL = Math.max(0, minX - pad);
  const cropT = Math.max(0, minY - pad);
  const cropW = Math.min(w - cropL, maxX - minX + 1 + pad * 2);
  const cropH = Math.min(h - cropT, maxY - minY + 1 + pad * 2);

  await sharp(pixels, { raw: { width: w, height: h, channels: 4 } })
    .extract({ left: cropL, top: cropT, width: cropW, height: cropH })
    .resize({ width: maxDim, height: maxDim, fit: 'inside', withoutEnlargement: true })
    .png({ compressionLevel: 9 })
    .toFile(outPath);
}

async function sliceGrid(srcFile, rows, cols, outputs, maxDim = 320, whiteThresh = 232) {
  const fullPath = path.join(BRAIN, srcFile);
  const meta = await sharp(fullPath).metadata();
  const cellW = Math.floor(meta.width / cols);
  const cellH = Math.floor(meta.height / rows);

  let k = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const outRel = outputs[k++];
      if (!outRel) continue;
      const cellBuf = await sharp(fullPath)
        .extract({ left: c * cellW, top: r * cellH, width: cellW, height: cellH })
        .toBuffer();
      const outAbs = path.join(PUBLIC, outRel);
      await cleanCellToPng(cellBuf, outAbs, maxDim, whiteThresh);
      console.log('✓', outRel);
    }
  }
}

/**
 * Law 15 ("SUVIENODINK VISKA"):
 * Generates a pixel-identical Winter snow-overlay variant directly from the canonical Summer building PNG!
 * Adds organic snowdrifts on upward-facing roof edges + crisp winter blue ambient grade while keeping warm glowing windows!
 */
async function buildWinterOverlayFromSummer(summerRel, winterRel) {
  const srcAbs = path.join(PUBLIC, summerRel);
  if (!fs.existsSync(srcAbs)) return;
  const { data, info } = await sharp(srcAbs)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const w = info.width;
  const h = info.height;
  const out = new Uint8Array(data);

  // Measure distance below sky (transparent pixel above) for each opaque pixel
  const skyDist = new Int16Array(w * h).fill(999);
  for (let x = 0; x < w; x++) {
    let dist = 999;
    for (let y = 0; y < h; y++) {
      const i = y * w + x;
      const a = data[i * 4 + 3];
      if (a < 28) {
        dist = 0;
      } else {
        dist = Math.min(999, dist + 1);
        skyDist[i] = dist;
      }
    }
  }

  for (let y = 0; y < h; y++) {
    const relY = y / Math.max(1, h);
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const a = data[i * 4 + 3];
      if (a < 20) continue;

      let r = data[i * 4];
      let g = data[i * 4 + 1];
      let b = data[i * 4 + 2];

      // Preserve warm lit windows / furnace glow in winter!
      const isWarmGlow = r > 185 && g > 95 && b < 95 && r - b > 85;
      if (isWarmGlow) {
        out[i * 4] = Math.min(255, Math.round(r * 1.08));
        out[i * 4 + 1] = Math.min(255, Math.round(g * 1.04));
        out[i * 4 + 2] = Math.max(0, Math.round(b * 0.92));
        continue;
      }

      // Cool crisp winter ambient tint
      r = Math.round(r * 0.90 + 18);
      g = Math.round(g * 0.94 + 20);
      b = Math.min(255, Math.round(b * 1.06 + 26));

      // Organic snowdrift cap along upper roof surfaces (upper 68% of building height)
      const sd = skyDist[i];
      const wave = 9 + Math.sin(x * 0.14) * 3.5 + Math.cos(x * 0.06) * 2.5;
      if (relY < 0.68 && sd >= 1 && sd <= wave) {
        const snowAmt = Math.max(0, Math.min(0.92, 1 - (sd / (wave + 2)) * 0.85));
        const sr = 236;
        const sg = 245;
        const sb = 254;
        r = Math.round(r * (1 - snowAmt) + sr * snowAmt);
        g = Math.round(g * (1 - snowAmt) + sg * snowAmt);
        b = Math.round(b * (1 - snowAmt) + sb * snowAmt);
      }

      out[i * 4] = Math.min(255, r);
      out[i * 4 + 1] = Math.min(255, g);
      out[i * 4 + 2] = Math.min(255, b);
    }
  }

  await sharp(out, { raw: { width: w, height: h, channels: 4 } })
    .png({ compressionLevel: 9 })
    .toFile(path.join(PUBLIC, winterRel));
  console.log('❄', winterRel, '(unified from', summerRel + ')');
}

async function main() {
  // 1. Wave 1: World Mats & Border Watchtower
  await sliceGrid(
    'medieval_props_spritesheet_2x2_1798697100333.jpg',
    2,
    2,
    [
      'sprites/tree.png',
      'sprites/rock.png',
      'sprites/berry_bush.png',
      'sprites/watchtower.png',
    ],
    340,
    230,
  );

  // 2. Wave 1: 3x3 Villager Tools & Wilds Icons
  await sliceGrid(
    'medieval_rpg_tools_icon_sheet_3x3_1798697095483.jpg',
    3,
    3,
    [
      'icons/tool_axe.png',
      'icons/tool_pickaxe.png',
      'icons/tool_hoe.png',
      'icons/tool_hammer.png',
      'icons/icon_worm.png',
      'icons/icon_lure.png',
      'icons/icon_arrow.png',
      'icons/icon_rod.png',
      'icons/icon_bow.png',
    ],
    128,
    232,
  );

  // 3. Wave 1: Forge Workshop Props
  await sliceGrid(
    'blacksmith_props_sheet_v3_1798697137790.jpg',
    2,
    2,
    [
      'forge/anvil.png',
      'forge/hammer.png',
      'forge/bellows.png',
      'forge/quench_barrel.png',
    ],
    320,
    232,
  );

  // 4. Wave 1: Wilds Wildlife Sprites
  await sliceGrid(
    'medieval_wildlife_sprites_1798697091451.jpg',
    2,
    2,
    [
      'wilds/fish_trout.png',
      'wilds/animal_stag.png',
      'wilds/animal_boar.png',
      'wilds/animal_fox.png',
    ],
    260,
    232,
  );

  // 5. Wave 1: Illustrated Frontier World Map
  await sharp(path.join(BRAIN, 'frontier_world_map_1798697101056.jpg'))
    .resize({ width: 1280, height: 720, fit: 'cover' })
    .jpeg({ quality: 88 })
    .toFile(path.join(PUBLIC, 'map/frontier_world.jpg'));
  console.log('✓ map/frontier_world.jpg');

  // 6. Wave 2: Ground-Free Core Buildings A
  await sliceGrid(
    'medieval_buildings_grid_1798697176269.jpg',
    2,
    2,
    [
      'sprites/keep.png',
      'sprites/forge.png',
      'sprites/windmill.png',
      'sprites/farmhouse.png',
    ],
    380,
    230,
  );

  // 7. Wave 2: Ground-Free Core Buildings B
  await sliceGrid(
    'medieval_buildings_sheet_1_1798697180159.jpg',
    2,
    2,
    [
      'sprites/cottage.png',
      'sprites/lumber_camp.png',
      'sprites/quarry.png',
      'sprites/granary.png',
    ],
    360,
    230,
  );

  // 8. Wave 2: Ground-Free Husbandry & Caravan Wagon
  await sliceGrid(
    'medieval_farm_trade_sprites_2x2_v2_1798697191817.jpg',
    2,
    2,
    [
      'sprites/coop.png',
      'sprites/apiary.png',
      'sprites/pasture.png',
      'sprites/caravan_wagon.png',
    ],
    340,
    230,
  );

  // 9. Wave 2: 9 Distinct Ripe Crops
  await sliceGrid(
    'medieval_farm_crops_sheet_1798697177204.jpg',
    3,
    3,
    [
      'sprites/plot_ready_turnip.png',
      'sprites/plot_ready_carrot.png',
      'sprites/plot_ready_barley.png',
      'sprites/plot_ready_garlic.png',
      'sprites/plot_ready_pumpkin.png',
      'sprites/plot_ready_flax.png',
      'sprites/plot_ready_hops.png',
      'sprites/plot_ready_lavender.png',
      'sprites/plot_ready_saffron.png',
    ],
    260,
    230,
  );

  // 10. Law 15 "SUVIENODINK VISKA": Generate pixel-identical Winter snow-cap overlays from EVERY Summer building!
  const winterPairs = [
    ['sprites/keep.png', 'sprites/keep_winter.png'],
    ['sprites/keep_lv1.png', 'sprites/keep_lv1_winter.png'],
    ['sprites/keep_lv3.png', 'sprites/keep_lv3_winter.png'],
    ['sprites/forge.png', 'sprites/forge_winter.png'],
    ['sprites/forge_lv2.png', 'sprites/forge_lv2_winter.png'],
    ['sprites/windmill.png', 'sprites/windmill_winter.png'],
    ['sprites/windmill_lv2.png', 'sprites/windmill_lv2_winter.png'],
    ['sprites/farmhouse.png', 'sprites/farmhouse_winter.png'],
    ['sprites/farmhouse_lv2.png', 'sprites/farmhouse_lv2_winter.png'],
    ['sprites/cottage.png', 'sprites/cottage_winter.png'],
    ['sprites/lumber_camp.png', 'sprites/lumber_camp_winter.png'],
    ['sprites/quarry.png', 'sprites/quarry_winter.png'],
    ['sprites/granary.png', 'sprites/granary_winter.png'],
    ['sprites/watchtower.png', 'sprites/watchtower_winter.png'],
  ];
  for (const [sum, win] of winterPairs) {
    await buildWinterOverlayFromSummer(sum, win);
  }

  console.log('\n🎉 All Art Backlog Sprint 2 assets processed cleanly!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
