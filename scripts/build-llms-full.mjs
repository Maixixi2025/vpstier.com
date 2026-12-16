#!/usr/bin/env node
// Post-build: generate dist/llms-full.txt — full page index for AI systems.
//
// Reads dist/sitemap.xml (written by scripts/alias-sitemap.mjs), maps each
// URL to its built HTML file, and emits title + URL + meta description per
// page, grouped by section. Runs as part of `npm run build`, so the file
// auto-updates on every build/deploy. No dependencies.

import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const DIST = new URL('../dist/', import.meta.url).pathname;
const SITE = 'https://vpstier.com';

const SECTIONS = [
  ['core', 'Core'],
  ['blog', 'Blog & Reviews'],
  ['vps', 'VPS Provider Pages'],
  ['compare', 'Comparisons'],
  ['promo-codes', 'Promo Codes & Deals'],
  ['zh', 'Chinese Pages'],
  ['other', 'Other'],
];

function unescapeHtml(s) {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
}

function sectionOf(path) {
  const seg = path.split('/').filter(Boolean)[0];
  if (!seg || ['about', 'privacy', 'vpn', 'sitemap'].includes(seg)) return 'core';
  return SECTIONS.some(([k]) => k === seg) ? seg : 'other';
}

async function main() {
  const xml = await readFile(join(DIST, 'sitemap.xml'), 'utf8');
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  if (urls.length === 0) {
    console.error('[build-llms-full] No URLs in dist/sitemap.xml, skipping');
    process.exit(0);
  }

  const buckets = new Map(SECTIONS.map(([k]) => [k, []]));
  let missing = 0;
  for (const url of urls) {
    const path = url.replace(SITE, '') || '/';
    const file = path === '/' ? join(DIST, 'index.html') : join(DIST, path, 'index.html');
    let title = '';
    let desc = '';
    try {
      const html = await readFile(file, 'utf8');
      title = unescapeHtml((html.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '');
      const meta =
        html.match(/<meta[^>]+name="description"[^>]+content="([^"]*)"/) ||
        html.match(/<meta[^>]+content="([^"]*)"[^>]+name="description"/);
      desc = unescapeHtml((meta || [])[1] || '');
    } catch {
      missing += 1;
    }
    if (!title) {
      const slug = path.split('/').filter(Boolean).pop() || 'home';
      title = slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    }
    buckets.get(sectionOf(path)).push({ title, url, desc });
  }

  const today = new Date().toISOString().slice(0, 10);
  const lines = [
    '# VPSTier — Full Page Index for AI Systems',
    '',
    '> VPSTier (https://vpstier.com) reviews VPS hosting for AI agents and developers: provider reviews, performance benchmarks, price tracking, promo codes and commission transparency for self-hosted LLM, AI agent and Stable Diffusion workloads. This file is the complete index of every published page: title, URL and summary. Full content lives at the linked pages; the short index is https://vpstier.com/llms.txt',
    '',
    `Total pages: ${urls.length} · Last updated: ${today}`,
    '',
  ];
  for (const [key, label] of SECTIONS) {
    const items = buckets.get(key);
    if (!items.length) continue;
    items.sort((a, b) => a.url.localeCompare(b.url));
    lines.push(`## ${label}`, '');
    for (const { title, url, desc } of items) {
      lines.push(desc ? `- [${title}](${url}): ${desc}` : `- [${title}](${url})`);
    }
    lines.push('');
  }

  const out = lines.join('\n');
  await writeFile(join(DIST, 'llms-full.txt'), out, 'utf8');
  console.log(
    `[build-llms-full] Wrote dist/llms-full.txt (${Buffer.byteLength(out)} bytes, ${urls.length} pages, ${missing} without built HTML)`,
  );
}

main().catch((err) => {
  console.error('[build-llms-full] Failed:', err);
  process.exit(1);
});
