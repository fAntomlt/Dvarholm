#!/usr/bin/env node
// Zero-token automated standards checker for Dvarholm (replaces repetitive LLM audits).
// Checks: Law 3 (no raw UI emojis, no SaaS 999px pills), valid /assets/ references.

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'src');
const PUBLIC_DIR = path.join(ROOT, 'public');

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;
const SAAS_PILL_RE = /border-radius\s*:\s*(99px|999px|9999px)\b/i;
const ASSET_REF_RE = /['"`](\/assets\/[^'"`\s$]+)['"`]/g;

const issues = [];

function walk(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, exts, out);
    else if (exts.some((e) => entry.name.endsWith(e))) out.push(full);
  }
  return out;
}

// 1. Check TSX components for raw emojis (Law 3)
for (const file of walk(path.join(SRC_DIR, 'components'), ['.tsx'])) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, i) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
    const match = line.match(EMOJI_RE);
    if (match) {
      const rel = path.relative(ROOT, file);
      issues.push(`[Law 3 Emoji] ${rel}:${i + 1} contains raw emoji "${match[0]}"`);
    }
  });
}

// 2. Check CSS for SaaS pills (Law 3)
for (const file of walk(SRC_DIR, ['.css'])) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, i) => {
    if (SAAS_PILL_RE.test(line)) {
      const rel = path.relative(ROOT, file);
      issues.push(`[Law 3 Pill] ${rel}:${i + 1} uses SaaS pill border-radius: ${line.trim()}`);
    }
  });
}

// 3. Check static /assets/... paths resolve to real files in public/
for (const file of walk(SRC_DIR, ['.ts', '.tsx', '.css'])) {
  const text = fs.readFileSync(file, 'utf8');
  let m;
  while ((m = ASSET_REF_RE.exec(text)) !== null) {
    const assetUrl = m[1];
    if (assetUrl.includes('${')) continue; // skip template expressions
    const diskPath = path.join(PUBLIC_DIR, assetUrl.replace(/^\//, ''));
    if (!fs.existsSync(diskPath)) {
      const rel = path.relative(ROOT, file);
      issues.push(`[Missing Asset] ${rel} references "${assetUrl}" which does not exist`);
    }
  }
}

if (issues.length > 0) {
  console.error(`\nStandards check found ${issues.length} issue(s):\n`);
  for (const issue of issues) console.error('  -', issue);
  console.error('');
  process.exit(1);
}

console.log('✓ Dvarholm standards check passed (0 emojis in UI, 0 SaaS pills, all static assets valid).');
