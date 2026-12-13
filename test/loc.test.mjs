import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapLoc, crawlLoc } from '../src/sources/loc.mjs';

const mk = (id, extra = {}) => ({ url: `http://www.loc.gov/item/${id}/`, title: '[Farm, Vermont]', date: '1940', subject: ['farms'], unrestricted: true,
  image_url: [`https://tile.loc.gov/x/${id}_150px.jpg#h=1&w=1`, `https://tile.loc.gov/x/${id}r.jpg#h=5&w=6`, `https://tile.loc.gov/x/${id}v.jpg#h=8&w=9`], ...extra });
test('mapLoc maps gov public-domain item', () => {
  const a = mapLoc(mk('2017', {}), 'fsa owi');
  assert.equal(a.license, 'Public Domain'); assert.equal(a.title, 'Farm, Vermont');
  assert.equal(a.url, 'https://www.loc.gov/item/2017/'); assert.match(a.thumbnail, /2017r\.jpg$/); assert.match(a.image, /2017v\.jpg$/);
});
test('mapLoc rejects restricted / bad', () => {
  assert.equal(mapLoc(mk('1', { access_restricted: true })), null);
  assert.equal(mapLoc(mk('2', { image_url: [] })), null);
  assert.equal(mapLoc({ url: 'https://example.com/x', title: 't' }), null);
  assert.equal(mapLoc(null), null);
});
test('crawlLoc dedupes and caps', async () => {
  const get = async () => ({ results: [mk('a'), mk('a'), mk('b'), mk('c')], pagination: {} });
  const out = await crawlLoc({ get, queries: [['s', '', 10, 't'], ['s2', '', 10, 't']], log: () => {} });
  assert.deepEqual(out.map(i => i.sourceId), ['a', 'b', 'c']);
  assert.equal((await crawlLoc({ get, queries: [['s', '', 10, 't']], cap: 1, log: () => {} })).length, 1);
});
