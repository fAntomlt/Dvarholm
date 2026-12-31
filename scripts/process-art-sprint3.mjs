import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ART_DIR =
  'C:/Users/rimta/.gemini/antigravity/brain/e2114a94-3a43-4b95-be10-92d4bab2af56';
const PUB = path.resolve('public/assets');

function ensureDir(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
}

/** Flood-fills pure white/near-white exterior AND removes enclosed white background pockets! */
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
    return r >= 232 && g >= 232 && b >= 232 && maxC - minC <= 26;
  };

  // 1. Exterior BFS flood-fill from all border pixels
  const q = new Int32Array(w * h);
  let head = 0;
  let tail = 0;
  const push = (x, y) => {
    const p = y * w + x;
    if (visited[p]) return;
    if (!isNearWhite(p * 4)) return;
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

  // 2. Enclosed interior pure-white pocket cleaner (removes trapped white triangles between limbs/tools)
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

  // 3. Soft 1px edge anti-halo feather on border pixels touching transparency
  const alphaCopy = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) alphaCopy[i] = data[i * 4 + 3];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (alphaCopy[p] === 0) continue;
      const touchesZero =
        alphaCopy[p - 1] === 0 ||
        alphaCopy[p + 1] === 0 ||
        alphaCopy[p - w] === 0 ||
        alphaCopy[p + w] === 0;
      if (touchesZero) {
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

  // 4. Trim transparent bounding box and resize cleanly
  const trimmed = await sharp(data, { raw: { width: w, height: h, channels: 4 } })
    .trim({ threshold: 10 })
    .resize(maxDim, maxDim, { fit: 'inside', withoutEnlargement: true })
    .png({ compressionLevel: 9 })
    .toBuffer();

  await sharp(trimmed).toFile(outPath);
  console.log('Saved sprite:', path.relative(PUB, outPath));
}

async function slice2x2Sprites(srcName, outputs, maxDim = 512) {
  const srcPath = path.join(ART_DIR, srcName);
  const meta = await sharp(srcPath).metadata();
  const hw = Math.floor(meta.width / 2);
  const hh = Math.floor(meta.height / 2);
  const boxes = [
    { left: 0, top: 0, width: hw, height: hh },
    { left: hw, top: 0, width: meta.width - hw, height: hh },
    { left: 0, top: hh, width: hw, height: meta.height - hh },
    { left: hw, top: hh, width: meta.width - hw, height: meta.height - hh },
  ];
  for (let i = 0; i < 4; i++) {
    const cellBuf = await sharp(srcPath).extract(boxes[i]).toBuffer();
    await extractTransparentSprite(cellBuf, path.join(PUB, outputs[i]), maxDim);
  }
}

async function slice2x2Backdrops(srcName, outputs) {
  const srcPath = path.join(ART_DIR, srcName);
  const meta = await sharp(srcPath).metadata();
  const hw = Math.floor(meta.width / 2);
  const hh = Math.floor(meta.height / 2);
  // Slight 4px inset trims any seam between quadrants
  const pad = 4;
  const boxes = [
    { left: pad, top: pad, width: hw - pad * 2, height: hh - pad * 2 },
    { left: hw + pad, top: pad, width: meta.width - hw - pad * 2, height: hh - pad * 2 },
    { left: pad, top: hh + pad, width: hw - pad * 2, height: meta.height - hh - pad * 2 },
    { left: hw + pad, top: hh + pad, width: meta.width - hw - pad * 2, height: meta.height - hh - pad * 2 },
  ];
  for (let i = 0; i < 4; i++) {
    const outPath = path.join(PUB, outputs[i]);
    ensureDir(outPath);
    await sharp(srcPath)
      .extract(boxes[i])
      .resize(960, 540, { fit: 'cover' })
      .jpeg({ quality: 88 })
      .toFile(outPath);
    console.log('Saved backdrop:', path.relative(PUB, outPath));
  }
}

async function copyBackdrop(srcName, outRel) {
  const outPath = path.join(PUB, outRel);
  ensureDir(outPath);
  await sharp(path.join(ART_DIR, srcName))
    .resize(1120, 630, { fit: 'cover' })
    .jpeg({ quality: 88 })
    .toFile(outPath);
  console.log('Saved backdrop:', path.relative(PUB, outPath));
}

async function main() {
  // 1. Single Backdrops
  await copyBackdrop('forge_bg_1798715763505.jpg', 'forge/forge_bg.jpg');
  await copyBackdrop('war_battlefield_1798715763921.jpg', 'world/war_battlefield.jpg');
  await copyBackdrop('delve_arena_1798715765430.jpg', 'world/delve_arena.jpg');

  // 2. Expedition & Biome 2x2 Backdrops
  await slice2x2Backdrops('scratch_expedition_2x2_1798715771205.jpg', [
    'world/expedition_march.jpg',
    'world/expedition_return.jpg',
    'world/biome_crags.jpg',
    'world/biome_ruins.jpg',
  ]);

  // 3. Combat Hero & Enemy Sprites
  await slice2x2Sprites(
    'scratch_heroes_combat_2x2_1798715765961.jpg',
    [
      'combat/fighter_vanguard.png',
      'combat/fighter_ranger.png',
      'combat/fighter_berserker.png',
      'combat/fighter_herbalist.png',
    ],
    320,
  );
  await slice2x2Sprites(
    'scratch_enemies_combat_2x2_1798715773158.jpg',
    [
      'combat/enemy_raider.png',
      'combat/boss_pine.png',
      'combat/boss_mine.png',
      'combat/boss_frostfang.png',
    ],
    360,
  );

  // 4. Wilds Actors & Rare Fish
  await slice2x2Sprites(
    'medieval_fisher_hunter_fish_sheet_v2_1798715844645.jpg',
    [
      'wilds/fisher_sprite.png',
      'wilds/hunter_sprite.png',
      'wilds/fish_carp.png',
      'wilds/fish_sturgeon.png',
    ],
    320,
  );

  // 5. NPC Visitors + Royal Pike
  await slice2x2Sprites(
    'medieval_rpg_sprite_sheet_2x2_1798715822270.jpg',
    [
      'sprites/npc_petitioner.png',
      'sprites/npc_settler.png',
      'sprites/npc_bandit.png',
      'wilds/fish_pike.png',
    ],
    300,
  );

  // 6. Last 4 Ripe Crops
  await slice2x2Sprites(
    'medieval_farm_plots_2x2_spritesheet_1798715819052.jpg',
    [
      'sprites/plot_ready_rye.png',
      'sprites/plot_ready_woad.png',
      'sprites/plot_ready_chamomile.png',
      'sprites/plot_ready_sage.png',
    ],
    380,
  );

  // 7. Forge Gear & Callout Pin Icons
  await slice2x2Sprites(
    'medieval_rpg_icons_2x2_sheet_1798715818829.jpg',
    [
      'icons/bp_staff.png',
      'icons/bp_buckler.png',
      'icons/bp_ward.png',
      'icons/bp_warhorn.png',
    ],
    192,
  );
  await slice2x2Sprites(
    'medieval_rpg_icons_2x2_1798715818988.jpg',
    [
      'icons/pin_scroll.png',
      'icons/pin_settler.png',
      'icons/pin_raid.png',
      'icons/bp_warbow.png',
    ],
    192,
  );

  console.log('ALL 35 SPRINT-3 ASSETS PROCESSED CLEANLY!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
