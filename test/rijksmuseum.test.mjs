import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapRijksmuseum, crawlRijksmuseum } from '../src/sources/rijksmuseum.mjs';

const mk = (id, rights = 'https://creativecommons.org/publicdomain/mark/1.0/') => ({
  type: 'HumanMadeObject', id: `https://id.rijksmuseum.nl/${id}`,
  identified_by: [{ type: 'Name', content: 'Een draak', language: [{ id: 'http://vocab.getty.edu/aat/300388256' }] }, { type: 'Name', content: 'A dragon', language: [{ id: 'http://vocab.getty.edu/aat/300388277' }] }, { type: 'Identifier', content: 'SK-1', classified_as: [{ id: 'http://vocab.getty.edu/aat/300312355' }] }],
  produced_by: { type: 'Production', part: [{ carried_out_by: [{ notation: [{ '@language': 'en', '@value': 'Jan Doe' }] }] }] },
  subject_of: [{ digitally_carried_by: [{ access_point: [{ id: 'https://iiif.micr.io/AbC12/full/max/0/default.jpg' }], referred_to_by: [{ content: rights }] }] }, { digitally_carried_by: [{ format: 'text/html', access_point: [{ id: `https://www.rijksmuseum.nl/en/collection/object/${id}` }] }] }],
});

test('mapRijksmuseum maps public domain mark and CC0', () => {
  const a = mapRijksmuseum(mk(1), 'type=painting');
  assert.equal(a.license, 'Public Domain'); assert.equal(a.creator, 'Jan Doe'); assert.equal(a.title, 'A dragon');
  assert.match(a.thumbnail, /iiif\.micr\.io\/AbC12\/full\/!400,400\/0\/default\.jpg$/);
  assert.equal(mapRijksmuseum(mk(2, 'https://creativecommons.org/publicdomain/zero/1.0/')).license, 'CC0');
});
test('mapRijksmuseum rejects unknown rights and bad input', () => {
  assert.equal(mapRijksmuseum(mk(3, 'https://example.com/restricted')), null);
  assert.equal(mapRijksmuseum(null), null);
});
test('crawlRijksmuseum dedupes and respects cap', async () => {
  const get = async u => u.includes('search') ? { orderedItems: [1, 1, 2, 3].map(n => ({ id: `https://id.rijksmuseum.nl/${n}` })) } : mk(u.split('/').pop());
  const out = await crawlRijksmuseum({ get, queries: [['type=a', 10], ['type=b', 10]], log: () => {} });
  assert.deepEqual(out.map(i => i.sourceId), ['1', '2', '3']);
  assert.equal((await crawlRijksmuseum({ get, queries: [['type=a', 10]], cap: 1, log: () => {} })).length, 1);
});
