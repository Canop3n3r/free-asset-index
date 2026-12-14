// Library of Congress (loc.gov JSON API, keyless). Only collections that are US-government-created works
// (FSA/OWI photographs, HABS/HAER/HALS documentation), license 'Public Domain'. Link-only: items point at loc.gov;
// previews are tile.loc.gov derivatives. robots.txt: /collections/ is allowed; Crawl-Delay 5 is honoured.
const BASE = 'https://www.loc.gov/collections';
export const LOC_CAP = 8000;
export const LOC_DELAY_MS = 5200;
// [collection slug, extra query ('' for none), per-query cap, display tag]
export const LOC_QUERIES = [
  ['fsa-owi-color-photographs', '', 1400, 'fsa owi color'],
  ['historic-american-buildings-landscapes-and-engineering-records', '', 1000, 'habs haer architecture'],
  ['fsa-owi-black-and-white-negatives', 'portrait', 300, 'fsa owi'],
  ['fsa-owi-black-and-white-negatives', 'farm', 300, 'fsa owi'],
  ['fsa-owi-black-and-white-negatives', 'street', 300, 'fsa owi'],
  ['fsa-owi-black-and-white-negatives', 'factory', 300, 'fsa owi'],
  ['fsa-owi-black-and-white-negatives', 'children', 300, 'fsa owi'],
  ['fsa-owi-black-and-white-negatives', 'house', 300, 'fsa owi'],
  ['fsa-owi-black-and-white-negatives', 'train', 300, 'fsa owi'],
  ['fsa-owi-black-and-white-negatives', 'church', 300, 'fsa owi'],
  ['fsa-owi-black-and-white-negatives', 'school', 300, 'fsa owi'],
  ['fsa-owi-black-and-white-negatives', 'worker', 300, 'fsa owi'],
  ['fsa-owi-black-and-white-negatives', 'truck', 300, 'fsa owi'],
  ['fsa-owi-black-and-white-negatives', 'landscape', 300, 'fsa owi'],
  ['fsa-owi-black-and-white-negatives', 'market', 300, 'fsa owi'],
  ['fsa-owi-black-and-white-negatives', 'town', 300, 'fsa owi'],
  ['fsa-owi-black-and-white-negatives', 'woman', 300, 'fsa owi'],
  ['fsa-owi-black-and-white-negatives', 'man', 300, 'fsa owi'],
  ['fsa-owi-black-and-white-negatives', 'horse', 300, 'fsa owi'],
  ['fsa-owi-black-and-white-negatives', 'automobile', 300, 'fsa owi'],];
const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
const strip = u => String(u || '').replace(/#.*$/, '').replace(/^http:\/\//, 'https://');
const GOV = 'U.S. Federal Government photographers (Library of Congress)';

export function mapLoc(r, tag = '') {
  if (!r || r.access_restricted || r.unrestricted === false) return null;
  const url = strip(r.url || r.id).replace(/\/$/, '/');
  const m = /^https:\/\/www\.loc\.gov\/item\/([A-Za-z0-9_.-]+)\/?$/.exec(url);
  if (!m) return null;
  const imgs = (r.image_url || []).map(strip).filter(u => /^https:\/\/tile\.loc\.gov\/.+\.jpg$/.test(u));
  const mid = imgs.find(u => /r\.jpg$/.test(u)) || imgs.find(u => !/_150px\.jpg$/.test(u));
  const big = imgs.find(u => /v\.jpg$/.test(u)) || mid;
  if (!mid) return null;
  const title = clean(Array.isArray(r.title) ? r.title[0] : r.title).replace(/^\[|\]$/g, '').slice(0, 160);
  if (!title) return null;
  const subj = (r.subject || []).map(s => clean(s).toLowerCase()).filter(s => s && s.length < 40);
  const words = title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter(w => w.length > 3);
  return {
    source: 'loc', sourceId: m[1], title, creator: GOV, creatorUrl: 'https://www.loc.gov/pictures/',
    license: 'Public Domain', url: `https://www.loc.gov/item/${m[1]}/`,
    thumbnail: mid, image: big, kind: '2d', style: 'realistic', formats: ['JPG'],
    tags: [...new Set(['library of congress', 'public domain', ...tag.split(' '), ...subj, ...words])].slice(0, 14),
    downloadUrl: big,
    ...(r.date ? { description: clean(Array.isArray(r.date) ? r.date[0] : r.date) } : {}),
  };
}

export async function crawlLoc({ get, sleep = async () => {}, log = console.log, queries = LOC_QUERIES, cap = LOC_CAP } = {}) {
  const out = []; const seen = new Set();
  for (const [slug, q, per, tag] of queries) {
    let got = 0, page = 1, fails = 0;
    while (out.length < cap && got < per && fails < 3) {
      const url = `${BASE}/${slug}/?fo=json&c=100&sp=${page}&fa=online-format:image${q ? `&q=${encodeURIComponent(q)}` : ''}`;
      let j; try { j = await get(url, true); } catch (e) { fails++; log(`loc fetch failed: ${e.message}`); await sleep(LOC_DELAY_MS * 2); continue; }
      await sleep(LOC_DELAY_MS);
      const rs = j.results || []; if (!rs.length) break;
      for (const r of rs) {
        const it = mapLoc(r, tag); if (!it || seen.has(it.sourceId)) continue;
        seen.add(it.sourceId); out.push(it); got++;
        if (got >= per || out.length >= cap) break;
      }
      page++; if (!(j.pagination && j.pagination.next)) break;
    }
    log(`loc ${slug} ${q}: +${got} (total ${out.length})`);
  }
  return out;
}
