// Headless Chromium verification for HIG audit fixes across three viewports.
import puppeteer from 'puppeteer-core';

const BASE = process.env.FAI_BASE || 'http://127.0.0.1:4173';
const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900, isMobile: false },
  { name: 'mobile-portrait', width: 390, height: 844, isMobile: true },
  { name: 'mobile-landscape', width: 844, height: 390, isMobile: true },
];

const failures = [];
const notes = [];
const ok = (cond, msg) => { if (!cond) failures.push(msg); else notes.push('ok: ' + msg); };

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome-stable',
  headless: 'new',
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
});

async function waitForCards(page) {
  await page.waitForFunction(() => document.querySelectorAll('[data-qv]').length > 0 || document.querySelector('.error-state'), { timeout: 120000 });
}

async function measureControls(page) {
  return page.evaluate(() => {
    const size = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height), tag: el.tagName, id: el.id, text: (el.textContent || '').trim().slice(0, 40) };
    };
    const firstCard = document.querySelector('[data-qv]');
    if (firstCard) firstCard.click();
    const qvOpen = document.getElementById('qv')?.open;
    const out = {
      search: size(document.getElementById('q')),
      select: size(document.getElementById('category')),
      nav: size(document.querySelector('nav a')),
      filtersToggle: size(document.getElementById('filters-toggle')),
      more: size(document.getElementById('more')),
      qvOpen,
      close: size(document.querySelector('#qv .close')),
      copy: size(document.querySelector('[data-copy]')),
      btn: size(document.querySelector('#qv .btn')),
      download: size(document.querySelector('#qv .download-link')),
      titleFocused: document.activeElement?.id === 'qv-title',
      titleClamp: getComputedStyle(document.querySelector('.card h3') || document.body).webkitLineClamp,
      objectFit: getComputedStyle(document.querySelector('.thumb img') || document.body).objectFit,
      bodyOverflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      firstCardY: document.querySelector('[data-qv]')?.getBoundingClientRect().top ?? null,
      filtersHiddenAttr: document.getElementById('filters')?.hidden ?? null,
      filtersDisplay: getComputedStyle(document.getElementById('filters')).display,
      moreFiltersHidden: document.getElementById('filters-more')?.hidden ?? null,
      h1: !!document.querySelector('h1.logo'),
      resultsText: document.getElementById('results-count')?.textContent || '',
      sourceMeta: document.querySelector('.card .meta')?.textContent || '',
    };
    document.getElementById('qv')?.close();
    return out;
  });
}

for (const vp of VIEWPORTS) {
  const page = await browser.newPage();
  await page.setViewport({ width: vp.width, height: vp.height, isMobile: vp.isMobile, hasTouch: vp.isMobile });
  await page.goto(BASE + '/', { waitUntil: 'networkidle0', timeout: 120000 });
  await waitForCards(page);
  const m = await measureControls(page);
  notes.push(`\n=== ${vp.name} ${vp.width}x${vp.height} ===`);
  notes.push(JSON.stringify(m, null, 2));

  ok(m.h1, `${vp.name}: has h1`);
  ok(!m.bodyOverflowX, `${vp.name}: no horizontal overflow on home`);
  ok(m.moreFiltersHidden === true, `${vp.name}: secondary filters collapsed by default`);
  ok(m.titleClamp === '2', `${vp.name}: 2-line title clamp`);
  ok(m.objectFit === 'contain', `${vp.name}: thumb object-fit contain`);
  ok(/Sketchfab|Poly Haven|Cleveland|Kenney|ambientCG|NASA|Met /.test(m.sourceMeta) || !/sketchfab|polyhaven/.test(m.sourceMeta), `${vp.name}: humanized source names when present (${m.sourceMeta})`);

  if (vp.isMobile) {
    for (const key of ['search', 'select', 'nav', 'filtersToggle']) {
      const s = m[key];
      ok(s && s.h >= 44 && s.w >= 44, `${vp.name}: ${key} >=44px (got ${s?.w}x${s?.h})`);
    }
    if (m.close) ok(m.close.h >= 44 && m.close.w >= 44, `${vp.name}: close >=44 (got ${m.close.w}x${m.close.h})`);
    if (m.copy) ok(m.copy.h >= 44 && m.copy.w >= 44, `${vp.name}: copy >=44 (got ${m.copy.w}x${m.copy.h})`);
    if (m.btn) ok(m.btn.h >= 44, `${vp.name}: primary btn >=44h (got ${m.btn.h})`);
    if (m.download) ok(m.download.h >= 44, `${vp.name}: download >=44h (got ${m.download.h})`);
    const cardBudget = vp.height <= 500 ? 0.72 : 0.55;
    ok(m.firstCardY != null && m.firstCardY < vp.height * cardBudget, `${vp.name}: first card within ~${Math.round(cardBudget * 100)}% viewport (y=${m.firstCardY})`);
  }

  // Keyboard: Enter opens dialog and focuses title (not immediate close)
  await page.focus('[data-qv]');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.getElementById('qv')?.open, { timeout: 5000 });
  const afterEnter = await page.evaluate(() => ({
    open: document.getElementById('qv')?.open,
    active: document.activeElement?.id,
    stillOpenAfter100: null,
  }));
  await new Promise(r => setTimeout(r, 150));
  afterEnter.stillOpen = await page.evaluate(() => document.getElementById('qv')?.open);
  ok(afterEnter.open && afterEnter.stillOpen, `${vp.name}: Enter opens dialog and stays open`);
  ok(afterEnter.active === 'qv-title', `${vp.name}: focus on qv-title (got ${afterEnter.active})`);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('qv')?.open, { timeout: 5000 });

  // Space opens
  await page.focus('[data-qv]');
  await page.keyboard.press('Space');
  await page.waitForFunction(() => document.getElementById('qv')?.open, { timeout: 5000 });
  ok(await page.evaluate(() => document.getElementById('qv')?.open), `${vp.name}: Space opens dialog`);
  // Creator link closes dialog via hashchange
  await page.click('#qv a[href^="#/creator/"]');
  await page.waitForFunction(() => !document.getElementById('qv')?.open, { timeout: 10000 });
  ok(true, `${vp.name}: creator link closed dialog`);
  // filters hidden on creator page
  const creatorFilters = await page.evaluate(() => {
    const f = document.getElementById('filters');
    return { hidden: f.hidden, display: getComputedStyle(f).display };
  });
  ok(creatorFilters.hidden === true && creatorFilters.display === 'none', `${vp.name}: filters hidden on creator page (hidden=${creatorFilters.hidden}, display=${creatorFilters.display})`);

  // Empty state
  await page.goto(BASE + '/?q=zzzzzzznomatch999', { waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForFunction(() => document.getElementById('clear-filters') || document.querySelector('.error-state'), { timeout: 120000 });
  ok(await page.$('#clear-filters'), `${vp.name}: empty state clear button`);

  // API overflow
  await page.goto(BASE + '/api.html', { waitUntil: 'networkidle0' });
  const apiOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  ok(!apiOverflow, `${vp.name}: api.html no horizontal overflow`);
  const codeWrap = await page.evaluate(() => getComputedStyle(document.querySelector('code')).overflowWrap);
  ok(codeWrap === 'anywhere' || codeWrap === 'break-word', `${vp.name}: code overflow-wrap (${codeWrap})`);

  await page.close();
}

// Load failure UI
{
  const page = await browser.newPage();
  await page.setRequestInterception(true);
  page.on('request', req => {
    if (req.url().includes('search-index.json')) req.respond({ status: 404, contentType: 'application/json', body: '{"error":true}' });
    else req.continue();
  });
  await page.goto(BASE + '/', { waitUntil: 'networkidle0', timeout: 60000 });
  await page.waitForSelector('.error-state #retry', { timeout: 15000 });
  const alert = await page.$eval('.error-state', el => el.getAttribute('role'));
  ok(alert === 'alert', 'load failure role=alert with retry');
  await page.close();
}

await browser.close();
console.log(notes.join('\n'));
if (failures.length) {
  console.error('\nFAILURES:\n' + failures.map(f => '- ' + f).join('\n'));
  process.exit(1);
}
console.log('\nAll viewport checks passed.');
