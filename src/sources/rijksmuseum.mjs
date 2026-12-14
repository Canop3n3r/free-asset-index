// Rijksmuseum (data.rijksmuseum.nl Linked Art search + id.rijksmuseum.nl records; keyless).
// Link-only: items point at the Rijksmuseum object page; previews use the Rijksmuseum IIIF image server (iiif.micr.io).
const SEARCH = 'https://data.rijksmuseum.nl/search/collection';
export const RIJKS_CAP = 4000;
// [search params, per-query cap]; small/specific queries first so they are not starved.
export const RIJKS_QUERIES = [
  ['type=wallpaper', 22], ['type=pattern', 70], ['type=ornament', 111], ['title=ornamentprent', 42], ['type=ornament+print', 9],
  ['title=dragon', 94], ['type=costume', 60], ['type=silver', 45], ['type=sword', 140], ['title=pattern', 141],
  ['type=textile', 150], ['type=jewellery', 150], ['title=ornament', 250], ['type=tile', 250], ['type=furniture', 150], ['type=painting', 500],
  ['type=ceramics', 250], ['type=armour', 150], ['type=helmet', 80], ['type=ship+model', 120], ['type=fan', 80], ['type=vase', 200], ['type=lace', 120], ['type=coin', 200], ['type=medal', 200], ['type=musical+instrument', 150],
];
const PD_ZERO = 'https://creativecommons.org/publicdomain/zero/1.0/';
const PD_MARK = 'https://creativecommons.org/publicdomain/mark/1.0/';
const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
const en = n => { let a = n && n.notation || []; if (!Array.isArray(a)) a = [a]; const f = a.find(x => x && x['@language'] === 'en') || a[0]; return f && typeof f === 'object' ? clean(f['@value']) : f ? clean(f) : ''; };

export function mapRijksmuseum(r, query = '') {
  if (!r || r.type !== 'HumanMadeObject' || !r.id) return null;
  const sid = String(r.id).split('/').pop();
  let img = null, license = null, page = null;
  for (const s of r.subject_of || []) for (const d of s.digitally_carried_by || []) {
    for (const ap of d.access_point || []) {
      const m = /^https:\/\/iiif\.micr\.io\/([A-Za-z0-9_-]+)\//.exec(ap.id || '');
      if (m && !img) {
        const rights = (d.referred_to_by || []).map(x => clean(x.content));
        if (rights.includes(PD_ZERO)) { img = m[1]; license = 'CC0'; }
        else if (rights.includes(PD_MARK)) { img = m[1]; license = 'Public Domain'; }
      }
      if (d.format === 'text/html' && /^https:\/\/www\.rijksmuseum\.nl\/en\//.test(ap.id || '')) page = ap.id;
    }
    for (const ap of d.access_point || []) if (!page && d.format === 'text/html' && /^https:\/\/www\.rijksmuseum\.nl\//.test(ap.id || '')) page = ap.id;
  }
  if (!img || !license) return null;
  let title = '', objNo = '';
  for (const i of r.identified_by || []) {
    const cls = (i.classified_as || []).map(c => c.id);
    if (i.type === 'Name' && !title) {
      const c = clean(i.content); const lang = (i.language || []).map(l => l.id);
      if (c && !lang.includes('http://vocab.getty.edu/aat/300388256')) title = c; else if (c && !title) title = c;
    }
    if (cls.includes('http://vocab.getty.edu/aat/300312355')) objNo = clean(i.content);
  }
  // prefer an English title when present
  const names = (r.identified_by || []).filter(i => i.type === 'Name');
  const enName = names.find(i => (i.language || []).some(l => l.id === 'http://vocab.getty.edu/aat/300388277'));
  if (enName && clean(enName.content)) title = clean(enName.content);
  if (title.length > 140) title = title.slice(0, 137).replace(/\s+\S*$/, '') + '…';
  if (!title) return null;
  const creators = [];
  const pp = r.produced_by || {};
  for (const part of [pp, ...(pp.part || [])]) for (const c of part.carried_out_by || []) { const n = en(c); if (n && !creators.includes(n)) creators.push(n); }
  let creator = creators.join(', ') || 'Unknown';
  if (/^anonymous$/i.test(creator)) creator = 'Anonymous';
  const base = `https://iiif.micr.io/${img}/full`;
  const kinds = (r.classified_as || []).map(en).filter(Boolean).map(s => s.toLowerCase());
  const tags = ['rijksmuseum', 'public domain', query.replace(/^\w+=/, '').replace(/\+/g, ' '), ...kinds, ...title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter(w => w.length > 3)].filter(Boolean);
  return {
    source: 'rijksmuseum',
    sourceId: sid,
    title,
    creator,
    creatorUrl: 'https://www.rijksmuseum.nl/en/rijksstudio',
    license,
    url: page || `https://id.rijksmuseum.nl/${sid}`,
    thumbnail: `${base}/!400,400/0/default.jpg`,
    image: `${base}/!1200,1200/0/default.jpg`,
    kind: '2d',
    style: 'realistic',
    formats: ['JPG'],
    tags: [...new Set(tags)].slice(0, 14),
    downloadUrl: `${base}/!1200,1200/0/default.jpg`,
    ...(objNo ? { description: objNo } : {}),
  };
}

export async function crawlRijksmuseum({ get, sleep = async () => {}, log = console.log, queries = RIJKS_QUERIES, cap = RIJKS_CAP } = {}) {
  const out = []; const seen = new Set();
  for (const [q, per] of queries) {
    let got = 0, url = `${SEARCH}?imageAvailable=true&${q}`;
    while (url && out.length < cap && got < per) {
      let j; try { j = await get(url, true); } catch (e) { log(`search failed: ${e.message}`); break; } await sleep(350);
      const ids = (j.orderedItems || []).map(x => x.id).filter(Boolean);
      for (const id of ids) {
        if (seen.has(id)) continue; seen.add(id);
        let rec; try { rec = await get(id, true); } catch (e) { await sleep(350); continue; }
        await sleep(350);
        const it = mapRijksmuseum(rec, q); if (!it) continue;
        out.push(it); got++;
        if (out.length >= cap || got >= per) break;
      }
      url = ids.length && j.next && j.next.id || null;
    }
    log(`rijksmuseum ${q}: +${got} (total ${out.length})`);
    if (out.length >= cap) break;
  }
  return out;
}
