import { search, creatorStats, attribution } from './lib.mjs';
import { loadNeededItems } from './load-search-index.mjs';
import { track, localStats, globalStats } from './track.js';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FIELDS = ['q', 'category', 'kind', 'style', 'format', 'license', 'source', 'maxTriangles', 'maxFileSize', 'maxTextureRes', 'sort'];
const MORE_FILTERS = ['style', 'format', 'source', 'maxTriangles', 'maxFileSize', 'maxTextureRes'];
const mb = b => (b == null ? '' : b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`);
const PAGE = 60;
const CREATORS_PAGE = 40;
const PLACEHOLDER = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#0c0e11"/><path d="M2 7l2-3 2 2 1-1 1 2z" fill="#334"/></svg>');
const SOURCE_NAMES = {
  polyhaven: 'Poly Haven', ambientcg: 'ambientCG', smithsonian: 'Smithsonian', 'smithsonian-images': 'Smithsonian Images',
  freesound: 'Freesound', sketchfab: 'Sketchfab', quaternius: 'Quaternius', kenney: 'Kenney', opengameart: 'OpenGameArt',
  wikimedia: 'Wikimedia Commons', nasa: 'NASA', 'cleveland-museum': 'Cleveland Museum', 'met-museum': 'Met Museum',
  nga: 'National Gallery of Art', wellcome: 'Wellcome Collection', rijksmuseum: 'Rijksmuseum', loc: 'Library of Congress',
  cgbookcase: 'CG Bookcase', sharetextures: 'ShareTextures', artic: 'Art Institute of Chicago', 'game-icons': 'Game Icons',
};
const sourceName = id => SOURCE_NAMES[id] || id;
const plural = (n, one, many = `${one}s`) => `${Number(n).toLocaleString()} ${Number(n) === 1 ? one : many}`;
let items = [], byId = new Map(), shown = PAGE, lastResults = [], creatorsShown = CREATORS_PAGE, creatorsQuery = '', lastFocusedCard = null;

const img = (i, big) => {
  const chain = [big ? i.image : i.thumbnail || i.image, big ? i.thumbnail : i.image].filter(Boolean);
  return `<img loading="lazy" decoding="async" referrerpolicy="no-referrer" alt="${esc(i.title)} preview" src="${esc(chain[0] || PLACEHOLDER)}" data-fb="${esc(chain.slice(1).join('|'))}">`;
};
document.addEventListener('error', e => {
  const t = e.target; if (t.tagName !== 'IMG') return;
  const rest = (t.dataset.fb || '').split('|').filter(Boolean);
  if (!rest.length && t.src === PLACEHOLDER) return;
  t.dataset.fb = rest.slice(1).join('|'); t.src = rest[0] || PLACEHOLDER;
}, true);

const card = i => `<button type="button" class="card" data-qv="${esc(i.id)}" aria-label="Open ${esc(i.title)}, ${esc(i.license)}, by ${esc(i.creator)} on ${esc(sourceName(i.source))}">
  <div class="thumb">${img(i, false)}<span class="lic-badge ${i.license === 'CC0' ? 'cc0' : 'ccby'}">${esc(i.license)}</span></div>
  <div class="card-body"><h3 title="${esc(i.title)}">${esc(i.title)}</h3><p class="meta">${esc(i.creator)} · ${esc(sourceName(i.source))}</p></div></button>`;

const skeleton = (n = 8) => `<div class="skeleton-grid" aria-hidden="true">${Array.from({ length: n }, () => `<div class="skeleton-card"><div class="skeleton-thumb"></div><div class="skeleton-line"></div><div class="skeleton-line short"></div></div>`).join('')}</div>`;

function syncNav() {
  const h = location.hash;
  const page = h === '#/creators' || h.startsWith('#/creator/') ? 'creators' : 'search';
  for (const a of document.querySelectorAll('nav [data-nav]')) {
    if (a.dataset.nav === page) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}

function updateFiltersBadge() {
  const n = MORE_FILTERS.filter(f => $('#' + f)?.value).length;
  const badge = $('#filters-badge');
  if (!badge) return;
  badge.hidden = n === 0;
  badge.textContent = String(n);
}

function setFiltersOpen(open) {
  const more = $('#filters-more');
  const toggle = $('#filters-toggle');
  if (!more || !toggle) return;
  more.hidden = !open;
  more.dataset.collapsed = open ? 'false' : 'true';
  toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
}

async function copyText(ta, btn) {
  const text = ta?.value ?? '';
  ta?.focus();
  ta?.select?.();
  try {
    if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
    await navigator.clipboard.writeText(text);
    btn.textContent = 'Copied';
  } catch {
    try { ta?.select?.(); } catch { /* ignore */ }
    btn.textContent = 'Copy failed — select and copy manually';
  }
}

function closeQuickView() {
  const d = $('#qv');
  if (d?.open) d.close();
}

function quickView(i) {
  if (!i) return;
  const d = $('#qv');
  const creditId = 'qv-credit';
  d.setAttribute('aria-labelledby', 'qv-title');
  d.innerHTML = `<div class="qv-header"><button type="button" class="close" aria-label="Close">×</button></div><div class="qv">
  <div class="qv-img">${img(i, true)}</div><div class="qv-info"><h2 id="qv-title" tabindex="-1">${esc(i.title)}</h2>
  <p>by <a href="#/creator/${esc(i.creatorSlug)}">${esc(i.creator)}</a> on ${esc(sourceName(i.source))}</p>
  <p><a class="lic" href="${esc(i.licenseUrl)}" target="_blank" rel="noopener">${esc(i.license)}</a> · ${esc(i.kind || '')} ${(i.formats || []).map(f => `<span class="fmt">${esc(f)}</span>`).join('')}</p>
  <p class="meta">${esc([...(i.categories || []), ...(i.styles || []), i.audio].filter(Boolean).join(' · '))}</p>
  <p class="meta">${[i.triangles != null && `${i.triangles.toLocaleString()} tris`, i.textureRes && `${i.textureRes >= 1024 ? i.textureRes / 1024 + 'K' : i.textureRes + 'px'} textures`, i.fileSize != null && `download ${mb(i.fileSize)}`, i.duration && `${i.duration.toFixed(1)} s`, i.maps?.length && `maps: ${i.maps.join(', ')}`].filter(Boolean).map(esc).join(' · ')}</p>
  <div class="qv-actions">
  ${i.embedUrl ? `<button type="button" data-embed="${esc(i.embedUrl)}">View in 3D (Sketchfab player)</button>` : ''}
  ${i.downloadUrl ? `<a class="download-link" href="${esc(i.downloadUrl)}" data-out="${esc(i.creatorSlug)}" data-id="${esc(i.id)}" rel="noopener">Direct download${i.fileSize ? ` (${mb(i.fileSize)})` : ''} ↓</a>` : ''}
  <a class="btn" href="${esc(i.url)}" target="_blank" rel="noopener" data-out="${esc(i.creatorSlug)}" data-id="${esc(i.id)}">Get it on ${esc(sourceName(i.source))} ↗</a>
  </div>
  ${i.preview ? `<audio controls preload="none" src="${esc(i.preview)}"></audio>` : ''}
  ${i.downloadUrl ? `<p class="meta">Download served by ${esc(sourceName(i.source))}</p>` : ''}
  ${(i.alsoAt || []).map(u => `<p class="meta">Also at <a href="${esc(u)}" target="_blank" rel="noopener">${esc(new URL(u).hostname)}</a></p>`).join('')}
  <div class="credit-block"><label for="${creditId}">Credit line</label><textarea id="${creditId}" readonly rows="4">${esc(attribution(i))}</textarea><button type="button" data-copy>Copy credit</button></div></div></div>`;
  d.showModal();
  const title = $('#qv-title');
  title?.focus();
}

function readFilters() { return Object.fromEntries(FIELDS.map(f => [f, $('#' + f).value])); }
function writeUrl(p) {
  const qs = new URLSearchParams(Object.entries(p).filter(([k, v]) => v && !(k === 'sort' && v === 'quality')));
  history.replaceState(null, '', (qs.toString() ? '?' + qs : location.pathname) + location.hash);
}

function clearFilters() {
  for (const f of FIELDS) {
    const el = $('#' + f);
    if (!el) continue;
    el.value = f === 'sort' ? 'quality' : '';
  }
  updateFiltersBadge();
  shown = PAGE;
  writeUrl(readFilters());
  rerender();
}

function showLoadError(err) {
  const msg = esc(err?.message || 'Could not load the asset index.');
  $('#main').innerHTML = `<div class="error-state" role="alert"><p>${msg}</p><button type="button" id="retry">Retry</button></div>`;
}

function announceResults(message) { $('#results-status').textContent = message; }

function creatorsListHtml(list, st) {
  const page = list.slice(0, creatorsShown);
  const rows = page.map(c => `<tr><td><a href="#/creator/${esc(c.slug)}">${esc(c.name)}</a></td><td>${c.count}</td><td>${esc(c.sources.map(sourceName).join(', '))}</td><td>${st[c.slug]?.views || 0}</td><td>${st[c.slug]?.clicks || 0}</td></tr>`).join('');
  const cards = page.map(c => `<li><a href="#/creator/${esc(c.slug)}">${esc(c.name)}</a><p class="meta">${plural(c.count, 'asset')} · ${esc(c.sources.map(sourceName).join(', '))}</p><p class="meta">${st[c.slug]?.views || 0} views · ${st[c.slug]?.clicks || 0} clicks</p></li>`).join('');
  const more = list.length > creatorsShown ? `<div class="creators-pager"><button type="button" id="creators-more">Load more creators</button><span class="note">Showing ${page.length.toLocaleString()} of ${list.length.toLocaleString()}</span></div>` : `<p class="note">${plural(list.length, 'creator')}</p>`;
  return `<div class="table-wrap"><table><thead><tr><th>Creator</th><th>Assets</th><th>Sources</th><th>Views</th><th>Clicks</th></tr></thead><tbody>${rows}</tbody></table></div>
  <ul class="creators-list">${cards}</ul>${more}`;
}

function renderCreators(g) {
  const all = creatorStats(items);
  const st = g || localStats();
  $('#main').innerHTML = `<h2>Creators</h2><p class="note">${g ? 'Views/clicks across all visitors (anonymous, no personal data).' : 'Global stats unavailable; showing counts from this browser only.'}</p>
  <div class="creators-toolbar"><div class="filter-field filter-field-search"><label for="creators-q">Find a creator</label><input id="creators-q" type="search" value="${esc(creatorsQuery)}" placeholder="Search creators…"></div></div>
  <div id="creators-results"></div>`;
  const results = $('#creators-results');
  const update = () => {
    if (!results.isConnected || location.hash !== '#/creators') return;
    const q = creatorsQuery.trim().toLowerCase();
    const list = q ? all.filter(c => c.name.toLowerCase().includes(q) || c.slug.includes(q) || c.sources.some(s => sourceName(s).toLowerCase().includes(q) || s.includes(q))) : all;
    results.innerHTML = creatorsListHtml(list, st);
    const count = plural(list.length, 'creator');
    announceResults(list.length > creatorsShown ? `Showing ${creatorsShown.toLocaleString()} of ${count}` : count);
  };
  let timer;
  $('#creators-q').addEventListener('input', e => {
    creatorsQuery = e.target.value;
    creatorsShown = CREATORS_PAGE;
    clearTimeout(timer);
    timer = setTimeout(update, 120);
  });
  results.addEventListener('click', e => {
    if (!e.target.closest('#creators-more')) return;
    creatorsShown += CREATORS_PAGE;
    clearTimeout(timer);
    update();
  });
  update();
}

async function render(isCurrent) {
  syncNav();
  updateFiltersBadge();
  const h = location.hash;
  if (h === '#/creators') {
    $('#filters').hidden = true;
    const g = await globalStats();
    if (isCurrent()) renderCreators(g);
    return;
  }
  const m = h.match(/^#\/creator\/(.+)$/);
  $('#filters').hidden = !!m;
  let p = readFilters(), head = '';
  if (m) {
    p = { creator: decodeURIComponent(m[1]), sort: 'quality' };
    const c = creatorStats(items.filter(i => i.creatorSlug === p.creator))[0];
    if (c) { head = `<p><a href="./">← Search</a></p><h2>${esc(c.name)}</h2><p>${plural(c.count, 'asset')} on ${esc(c.sources.map(sourceName).join(', '))}${c.url ? ` · <a href="${esc(c.url)}" target="_blank" rel="noopener">Creator's page ↗</a>` : ''}</p>`; track('view', c.slug); }
  } else writeUrl(p);
  const r = search(items, { ...p, limit: 200, offset: 0 });
  lastResults = fullResults(p);
  const countLabel = plural(r.total, 'result');
  announceResults(countLabel);
  if (!r.total) {
    $('#main').innerHTML = head + `<p class="note" id="results-count">${countLabel}</p><div class="empty-state"><p>No assets match these filters.</p><button type="button" id="clear-filters">Clear search and filters</button></div>`;
    return;
  }
  $('#main').innerHTML = head + `<p class="note" id="results-count">${countLabel}</p><div class="grid" id="grid">${lastResults.slice(0, shown).map(card).join('')}</div>${lastResults.length > shown ? '<button type="button" id="more" class="more">Load more</button>' : ''}`;
}
function fullResults(p) { const out = []; let off = 0, r; do { r = search(items, { ...p, limit: 200, offset: off }); out.push(...r.results); off += 200; } while (off < r.total); return out; }

const loadedShards = new Map();
const index = {};
let t, loadVersion = 0;
async function loadAndRender(version, loading) {
  const h = location.hash;
  const isCurrent = () => version === loadVersion && h === location.hash;
  const needAll = h === '#/creators' || h.startsWith('#/creator/');
  const source = needAll ? '' : ($('#source')?.value || '');
  announceResults('');
  $('#main').innerHTML = loading;
  try {
    const nextItems = await loadNeededItems(fetch, { manifestUrl: 'api/search-index.json', source, loaded: loadedShards, index });
    if (!isCurrent()) return;
    items = nextItems;
    byId = new Map(items.map(i => [i.id, i]));
    const total = index.manifest?.total ?? items.length;
    $('#count').textContent = `${plural(total, 'asset')} indexed.`;
    await render(isCurrent);
  } catch (err) {
    if (!isCurrent()) return;
    items = [];
    byId = new Map();
    showLoadError(err);
  }
}

function bootLoad() {
  clearTimeout(t);
  return loadAndRender(++loadVersion, `<p class="note">Loading index…</p>${skeleton()}`);
}

function rerender() {
  clearTimeout(t);
  const version = ++loadVersion;
  t = setTimeout(() => {
    shown = PAGE;
    loadAndRender(version, `<p class="note">Loading…</p>${skeleton(4)}`);
  }, 120);
}

document.addEventListener('click', e => {
  const out = e.target.closest('a[data-out]'); if (out) track('click', out.dataset.out, out.dataset.id);
  const copyBtn = e.target.closest('[data-copy]');
  if (copyBtn) {
    const ta = copyBtn.closest('.credit-block')?.querySelector('textarea') || copyBtn.previousElementSibling;
    copyText(ta, copyBtn);
    return;
  }
  if (e.target.closest('#retry')) { bootLoad(); return; }
  if (e.target.closest('#clear-filters')) { clearFilters(); return; }
  if (e.target.closest('#filters-toggle')) { setFiltersOpen($('#filters-more')?.hidden); return; }
  if (e.target.closest('#more')) {
    shown += PAGE;
    $('#grid').insertAdjacentHTML('beforeend', lastResults.slice(shown - PAGE, shown).map(card).join(''));
    if (shown >= lastResults.length) e.target.closest('#more').remove();
    announceResults(`Showing ${Math.min(shown, lastResults.length).toLocaleString()} of ${plural(lastResults.length, 'result')}`);
    return;
  }
  if (e.target.closest('[data-embed]')) {
    const btn = e.target.closest('[data-embed]');
    const u = btn.dataset.embed;
    if (/^https:\/\/sketchfab\.com\/models\/[0-9a-f]+\/embed$/.test(u)) {
      $('#qv .qv-img').innerHTML = `<iframe title="Sketchfab 3D viewer" src="${u}?autostart=1&ui_infos=0" allow="autoplay; fullscreen; xr-spatial-tracking" allowfullscreen></iframe>`;
    }
    return;
  }
  if (e.target.closest('#qv .close') || e.target.id === 'qv') { closeQuickView(); return; }
  const c = e.target.closest('[data-qv]');
  if (c) {
    lastFocusedCard = c;
    e.preventDefault();
    quickView(byId.get(c.dataset.qv));
  }
});

document.addEventListener('keydown', e => {
  const c = e.target.closest?.('[data-qv]');
  if (!c || !c.dataset.qv) return;
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    lastFocusedCard = c;
    quickView(byId.get(c.dataset.qv));
  }
});

$('#qv')?.addEventListener('close', () => {
  lastFocusedCard?.focus?.();
  lastFocusedCard = null;
});

for (const f of FIELDS) $('#' + f)?.addEventListener('input', () => { updateFiltersBadge(); rerender(); });

addEventListener('hashchange', () => {
  closeQuickView();
  shown = PAGE;
  bootLoad();
});

const qs = new URLSearchParams(location.search); for (const f of FIELDS) if (qs.has(f) && $('#' + f)) $('#' + f).value = qs.get(f);
updateFiltersBadge();
setFiltersOpen(false);
await bootLoad();
