import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { search } from '../src/lib.mjs';
import { slimItem } from '../src/slim.mjs';
const it = (id, quality, title = 'x') => ({ id, title, creator: 'c', creatorSlug: 'c', license: 'CC0', formats: [], tags: [], quality });
test('search sort=quality orders best first; default keeps index order', () => {
  const items = [it('a', 10), it('b', 90), it('c', 50)];
  assert.deepEqual(search(items, { sort: 'quality' }).results.map(i => i.id), ['b', 'c', 'a']);
  assert.deepEqual(search(items, {}).results.map(i => i.id), ['a', 'b', 'c']);
  assert.deepEqual(search(items, { sort: 'title' }).results.length, 3);
});
test('slimItem keeps fields cards and credits need, drops nothing license-related', () => {
  const s = slimItem({ id: 'a', title: 'T', creator: 'C', creatorSlug: 'c', creatorUrl: null, license: 'CC0', licenseUrl: 'L', url: 'U', thumbnail: 't', image: 'i', kind: '3d', style: null, styles: ['realistic'], categories: ['props'], formats: ['GLB'], tags: Array(20).fill('x'), attribution: 'A', source: 's', quality: 50, alsoAt: ['z'] });
  for (const k of ['id', 'title', 'creator', 'license', 'licenseUrl', 'url', 'thumbnail', 'image', 'formats', 'quality']) assert.ok(k in s, k);
  assert.ok(s.tags.length <= 8);
});
test('Source dropdown includes every index source and Wellcome Collection after NGA', () => {
  const html = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  const select = html.match(/<select id="source"[^>]*>([\s\S]*?)<\/select>/)[1];
  const options = [...select.matchAll(/<option value="([^"]*)">/g)].map(m => m[1]).filter(Boolean);
  const sources = new Set(JSON.parse(readFileSync(new URL('../data/items.json', import.meta.url))).map(i => i.source));
  for (const f of readdirSync(new URL('../data/sources/', import.meta.url)).filter(f => f.endsWith('.json'))) {
    sources.add(f.slice(0, -5));
  }
  for (const s of sources) assert.ok(options.includes(s), `missing Source option for ${s}`);
  assert.match(select, /<option value="nga">National Gallery of Art<\/option><option value="wellcome">Wellcome Collection<\/option>/);
});

test('HIG audit contracts: headings, nav, filters, dialog, CSS affordances', () => {
  const index = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  const bundles = readFileSync(new URL('../web/bundles.html', import.meta.url), 'utf8');
  const api = readFileSync(new URL('../web/api.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../web/style.css', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');

  assert.match(index, /<h1 class="logo">/);
  assert.match(bundles, /<h1 class="logo">/);
  assert.match(api, /<h1 class="logo">/);
  assert.match(index, /aria-current="page"/);
  assert.match(bundles, /aria-current="page"/);
  assert.match(api, /aria-current="page"/);
  assert.match(api, /<nav aria-label="Site">/);
  assert.match(index, /id="filters-more"/);
  assert.match(index, /id="filters-toggle"/);
  assert.match(index, /aria-live="polite"/);
  assert.match(index, /aria-labelledby="qv-title"/);
  assert.match(index, /<label for="q">Search<\/label>/);

  assert.match(css, /\[hidden\]\s*\{\s*display:\s*none\s*!important/);
  assert.match(css, /min-height:\s*44px/);
  assert.match(css, /#2563b8/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /safe-area-inset/);
  assert.match(css, /overflow-wrap:\s*anywhere/);
  assert.match(css, /-webkit-line-clamp:\s*2/);
  assert.match(css, /object-fit:\s*contain/);

  assert.match(app, /type="button" class="card"/);
  assert.match(app, /await navigator\.clipboard\.writeText/);
  assert.match(app, /Clear search and filters/);
  assert.match(app, /role="alert"/);
  assert.match(app, /SOURCE_NAMES/);
  assert.match(app, /plural\(/);
  assert.match(app, /closeQuickView/);
  assert.match(app, /creators-q/);

  assert.match(bundles, /await navigator\.clipboard\.writeText/);
  assert.match(bundles, /role="alert"/);
  assert.match(api, /class="pre-wrap"/);
});
