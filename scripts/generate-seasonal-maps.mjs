import path from 'node:path';
import sharp from 'sharp';

const MAP_DIR = path.resolve('public/assets/map');
const SPRING_PATH = path.join(MAP_DIR, 'valley_map.jpg');

function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h *= 60;
  }
  return [h, s, l];
}

function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r1 = 0, g1 = 0, b1 = 0;
  if (h < 60) [r1, g1, b1] = [c, x, 0];
  else if (h < 120) [r1, g1, b1] = [x, c, 0];
  else if (h < 180) [r1, g1, b1] = [0, c, x];
  else if (h < 240) [r1, g1, b1] = [0, x, c];
  else if (h < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  return [
    Math.round((r1 + m) * 255),
    Math.round((g1 + m) * 255),
    Math.round((b1 + m) * 255),
  ];
}

async function createSeasonMap(seasonName, transformFn) {
  const { data, info } = await sharp(SPRING_PATH)
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;
  const out = Buffer.from(data);

  for (let i = 0; i < width * height; i++) {
    const o = i * channels;
    const [r, g, b] = [out[o], out[o + 1], out[o + 2]];
    const [h, s, l] = rgbToHsl(r, g, b);
    const [nh, ns, nl] = transformFn(h, s, l, r, g, b);
    const [nr, ng, nb] = hslToRgb(nh, Math.max(0, Math.min(1, ns)), Math.max(0, Math.min(1, nl)));
    out[o] = nr;
    out[o + 1] = ng;
    out[o + 2] = nb;
  }

  await sharp(out, { raw: { width, height, channels } })
    .jpeg({ quality: 92 })
    .toFile(path.join(MAP_DIR, `valley_${seasonName}.jpg`));
  console.log(`Generated valley_${seasonName}.jpg`);
}

// Spring copy (vibrant fresh emerald)
await sharp(SPRING_PATH)
  .jpeg({ quality: 92 })
  .toFile(path.join(MAP_DIR, 'valley_spring.jpg'));
console.log('Generated valley_spring.jpg');

// Summer: Sun-drenched lush golden-green meadow, deeper warm sunlit contrast
await createSeasonMap('summer', (h, s, l) => {
  if (h >= 55 && h <= 150) {
    // Lush warm sun-ripened meadow & deep emerald summer trees
    return [h - 8, s * 1.12, Math.min(0.95, l * 1.04)];
  }
  return [h, s * 1.05, l * 1.02];
});

// Autumn: Turn foliage & grass into rich amber, russet, crimson, and golden ochre while keeping water blue!
await createSeasonMap('autumn', (h, s, l) => {
  if (h >= 175 && h <= 245) {
    // Keep the river cool crisp autumn blue
    return [h + 4, s * 0.9, l * 0.95];
  }
  if (h >= 50 && h <= 155 && s > 0.14) {
    // Darker pine/oak canopy shifts into burnt orange/crimson/gold; bright meadow into golden harvest olive
    if (l < 0.36) {
      return [24 + (h - 50) * 0.18, Math.min(0.75, s * 1.32), l * 1.05];
    }
    return [38 + (h - 50) * 0.14, Math.min(0.68, s * 1.12), l * 0.98];
  }
  return [h - 4, s * 1.05, l * 0.96];
});

// Winter: Snow-blanketed meadow & frosted snow-dusted pines, icy pale-blue frozen brook, cool crisp light!
await createSeasonMap('winter', (h, s, l) => {
  if (h >= 175 && h <= 245) {
    // Frozen icy brook
    return [205, s * 0.55, Math.min(0.88, l * 1.25 + 0.15)];
  }
  if (h >= 48 && h <= 160 && s > 0.12) {
    if (l > 0.40) {
      // Sunlit open meadow -> crisp sunlit snow blanket!
      return [210, 0.12, Math.min(0.93, 0.68 + (l - 0.4) * 0.55)];
    }
    // Deep pine canopy -> dark frosted evergreen dusted with snow
    return [195, s * 0.32, l * 1.08 + 0.08];
  }
  // Dirt paths & boulders -> cool wintry muted earth/frost
  return [205, s * 0.25, Math.min(0.86, l * 1.12 + 0.06)];
});
