import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const PUBLIC = 'c:/Users/rimta/Desktop/AI/AgeGame/public/assets';

// Sprites that legitimately contain bright white subject areas (sheep wool, garlic bulbs, chamomile petals, canvas wagon/windmill sails)
// Use a stricter pure-white threshold for these so we ONLY knock out flat pure-white background pockets!
const STRICT_WHITE_SPRITES = new Set([
  'windmill.png',
  'windmill_lv2.png',
  'pasture.png',
  'caravan_wagon.png',
  'plot_ready_garlic.png',
  'plot_ready_turnip.png',
  'plot_ready_flax.png',
  'berry_bush.png',
  'villager_walk_1.png',
  'villager_walk_2.png',
]);

/**
 * Removes BOTH border-connected near-white pixels AND enclosed interior white background pockets
 * (e.g. sky showing through roof trusses, crop stems, tree branches, fence rails, forge trusses),
 * followed by a crisp edge-halo despill pass!
 */
async function cleanInteriorWhiteSpots(absPath, strictMode = false) {
  const { data, info } = await sharp(absPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const w = info.width;
  const h = info.height;
  const px = new Uint8Array(data);

  const bgThresh = strictMode ? 243 : 226;
  const satMax = strictMode ? 12 : 24;

  const isWhitePocket = (i) => {
    const a = px[i * 4 + 3];
    if (a === 0) return false;
    const r = px[i * 4];
    const g = px[i * 4 + 1];
    const b = px[i * 4 + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    return r >= bgThresh && g >= bgThresh && b >= bgThresh && maxC - minC <= satMax;
  };

  // Connected-component analysis on white pockets:
  // Any white pocket with >= 6 pixels (or touching an already-transparent border) is an enclosed background hole -> clear it!
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let removedPixels = 0;

  for (let start = 0; start < w * h; start++) {
    if (visited[start] || !isWhitePocket(start)) continue;
    let head = 0;
    let tail = 0;
    visited[start] = 1;
    queue[tail++] = start;
    let touchesTransparent = false;

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % w;
      const y = (idx - x) / w;
      const neighbors = [
        x > 0 ? idx - 1 : -1,
        x + 1 < w ? idx + 1 : -1,
        y > 0 ? idx - w : -1,
        y + 1 < h ? idx + w : -1,
      ];
      for (const n of neighbors) {
        if (n < 0) {
          touchesTransparent = true;
          continue;
        }
        if (px[n * 4 + 3] === 0) {
          touchesTransparent = true;
        } else if (!visited[n] && isWhitePocket(n)) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
    }

    // Clear if touching transparent edge OR if it's a sizable flat white pocket
    const minPocketSize = strictMode ? 18 : 6;
    if (touchesTransparent || tail >= minPocketSize) {
      for (let k = 0; k < tail; k++) {
        px[queue[k] * 4 + 3] = 0;
      }
      removedPixels += tail;
    }
  }

  // 2-pass anti-halo edge cleanup on pixels newly touching transparency
  for (let pass = 0; pass < 2; pass++) {
    const toClear = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const a = px[i * 4 + 3];
        if (a === 0) continue;
        const touchesBg =
          px[(i - 1) * 4 + 3] === 0 ||
          px[(i + 1) * 4 + 3] === 0 ||
          px[(i - w) * 4 + 3] === 0 ||
          px[(i + w) * 4 + 3] === 0;
        if (!touchesBg) continue;
        const r = px[i * 4];
        const g = px[i * 4 + 1];
        const b = px[i * 4 + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const sat = Math.max(r, g, b) - Math.min(r, g, b);
        if (lum > (strictMode ? 228 : 204) && sat < (strictMode ? 18 : 30)) {
          toClear.push(i);
        } else if (lum > (strictMode ? 205 : 180) && sat < 24 && pass === 0) {
          px[i * 4 + 3] = Math.round(a * 0.42);
        }
      }
    }
    for (const i of toClear) {
      px[i * 4 + 3] = 0;
      removedPixels++;
    }
  }

  if (removedPixels > 0) {
    const tmpPath = `${absPath}.tmp.png`;
    await sharp(px, { raw: { width: w, height: h, channels: 4 } })
      .png({ compressionLevel: 9 })
      .toFile(tmpPath);
    fs.renameSync(tmpPath, absPath);
  }
  return removedPixels;
}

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

      const isWarmGlow = r > 185 && g > 95 && b < 95 && r - b > 85;
      if (isWarmGlow) {
        out[i * 4] = Math.min(255, Math.round(r * 1.08));
        out[i * 4 + 1] = Math.min(255, Math.round(g * 1.04));
        out[i * 4 + 2] = Math.max(0, Math.round(b * 0.92));
        continue;
      }

      r = Math.round(r * 0.9 + 18);
      g = Math.round(g * 0.94 + 20);
      b = Math.min(255, Math.round(b * 1.06 + 26));

      const sd = skyDist[i];
      const wave = 9 + Math.sin(x * 0.14) * 3.5 + Math.cos(x * 0.06) * 2.5;
      if (relY < 0.68 && sd >= 1 && sd <= wave) {
        const snowAmt = Math.max(0, Math.min(0.92, 1 - (sd / (wave + 2)) * 0.85));
        r = Math.round(r * (1 - snowAmt) + 236 * snowAmt);
        g = Math.round(g * (1 - snowAmt) + 245 * snowAmt);
        b = Math.round(b * (1 - snowAmt) + 254 * snowAmt);
      }

      out[i * 4] = Math.min(255, r);
      out[i * 4 + 1] = Math.min(255, g);
      out[i * 4 + 2] = Math.min(255, b);
    }
  }

  await sharp(out, { raw: { width: w, height: h, channels: 4 } })
    .png({ compressionLevel: 9 })
    .toFile(path.join(PUBLIC, winterRel));
}

async function main() {
  let totalCleaned = 0;
  for (const sub of ['sprites', 'forge', 'wilds', 'icons']) {
    const dir = path.join(PUBLIC, sub);
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith('.png') || file.endsWith('_winter.png')) continue;
      const abs = path.join(dir, file);
      const removed = await cleanInteriorWhiteSpots(abs, STRICT_WHITE_SPRITES.has(file));
      if (removed > 0) {
        console.log(`✓ Cleaned ${sub}/${file} (-${removed} white-spot px)`);
        totalCleaned += removed;
      }
    }
  }

  // Re-composite all 14 Winter building variants from the freshly spotless Summer models!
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
  console.log(`\n🎉 Removed ${totalCleaned.toLocaleString()} enclosed white-spot pixels & refreshed all 14 Winter overlays!`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
