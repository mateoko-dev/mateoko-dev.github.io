// Takes portfolio screenshots (rerun: edit this file or run the workflow by hand) of public pages and of the Save to Sheet extension.
// Runs in GitHub Actions (see .github/workflows/screenshots.yml). Output: img/*.png
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('img');
const EXT_SRC = path.resolve(process.env.EXT_DIR || 'ext');
fs.mkdirSync(OUT, { recursive: true });
const log = (...a) => console.log('[shots]', ...a);
const results = {};

async function safe(name, fn) {
  try { await fn(); results[name] = 'ok'; log(name, 'ok'); }
  catch (e) { results[name] = 'failed: ' + e.message.split('\n')[0]; log(name, 'FAILED', e.message); }
}

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// ---------- public pages ----------
const browser = await chromium.launch();
const desk = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, userAgent: UA, locale: 'en-US' });

await safe('laserstamp-home', async () => {
  const p = await desk.newPage();
  await p.goto('https://laserstamp.org/en', { waitUntil: 'load', timeout: 60000 });
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `${OUT}/laserstamp-home.png` });
  await p.close();
});

await safe('laserstamp-catalog-size-search', async () => {
  const p = await desk.newPage();
  await p.goto('https://laserstamp.org/en/srs', { waitUntil: 'load', timeout: 60000 });
  await p.waitForTimeout(1500);
  const w = p.locator('input[name="w"]');
  await w.fill('30');
  await p.locator('input[name="h"]').fill('6');
  await p.locator('input[name="h"]').press('Enter');
  await p.waitForTimeout(2000);
  await w.scrollIntoViewIfNeeded();
  await p.evaluate(() => window.scrollBy(0, -140));
  await p.waitForTimeout(800);
  await p.screenshot({ path: `${OUT}/laserstamp-catalog.png` });
  await p.close();
});

await safe('laserstamp-catalog-mobile', async () => {
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: UA });
  const p = await m.newPage();
  await p.goto('https://laserstamp.org/en/srs', { waitUntil: 'load', timeout: 60000 });
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `${OUT}/laserstamp-mobile.png` });
  await m.close();
});

await safe('price-monitor-dashboard', async () => {
  const p = await desk.newPage();
  await p.goto('https://mateoko-dev.github.io/shopify-price-monitor/', { waitUntil: 'networkidle', timeout: 60000 });
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `${OUT}/price-monitor-dashboard.png` });
  await p.screenshot({ path: `${OUT}/price-monitor-dashboard-full.png`, fullPage: true });
  await p.close();
});
await browser.close();

// ---------- Save to Sheet extension on a real product page ----------
// Test copy of the extension with host access, because activeTab is only granted on a real click.
const EXT = path.resolve('.ext-test');
fs.cpSync(EXT_SRC, EXT, { recursive: true });
const mf = JSON.parse(fs.readFileSync(`${EXT}/manifest.json`, 'utf8'));
mf.host_permissions = [...new Set([...(mf.host_permissions || []), '<all_urls>'])];
fs.writeFileSync(`${EXT}/manifest.json`, JSON.stringify(mf, null, 2));

const PRODUCTS = [
  'https://www.specialized.com/us/en/epic-9-comp/p/4274034',
  'https://www.aventon.com/products/level-2-commuter-ebike',
  'https://www.statebicycle.com/products/4130-core-line-matte-black'
];

await safe('save-to-sheet', async () => {
  const ctx = await chromium.launchPersistentContext(path.resolve('.ext-profile'), {
    channel: 'chromium',
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
    userAgent: UA,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`]
  });
  const isExt = (w) => w.url().startsWith('chrome-extension://');
  let sw = ctx.serviceWorkers().find(isExt);
  if (!sw) sw = await ctx.waitForEvent('serviceworker', { predicate: isExt, timeout: 20000 });
  try {
  const extId = sw.url().split('/')[2];
  // chrome.* calls go through an extension page: more reliable than evaluating in the worker
  const ext = await ctx.newPage();
  await ext.goto(`chrome-extension://${extId}/src/options.html`);
  await ext.evaluate(() => chrome.storage.sync.set({
    destination: 'sheets',
    sheetsUrl: 'https://script.google.com/macros/s/AKfycbDEMO/exec',
    sheetsToken: 'demo',
    savedCount: 12
  }));

  // find a product page that loads and has data
  let page, tabId, data;
  for (const url of PRODUCTS) {
    try {
      page = await ctx.newPage();
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForTimeout(4000);
      // dismiss common cookie banners
      // close cookie banners, declining non-essential cookies where the site offers it
      for (const t of ['Reject All Cookies', 'Reject All', 'Reject all', 'Decline', 'Accept All Cookies', 'Accept All', 'Accept all', 'Accept', 'I agree', 'Got it']) {
        const b = page.getByRole('button', { name: t, exact: true });
        if (await b.count()) { await b.first().click().catch(() => {}); await page.waitForTimeout(800); break; }
      }
      await page.waitForTimeout(1000);
      const r = await ext.evaluate(async (u) => {
        const tabs = await chrome.tabs.query({});
        const t = tabs.find((x) => x.url === u) || tabs.filter((x) => x.url && x.url.startsWith('http')).pop();
        const [res] = await chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['src/extractor.js'] });
        return { tabId: t.id, data: res.result };
      }, page.url());
      log('extracted', url, JSON.stringify(r.data));
      if (r.data.name && r.data.price !== '') { tabId = r.tabId; data = r.data; break; }
      await page.close();
    } catch (e) { log('product failed', url, e.message.split('\n')[0]); await page?.close().catch(() => {}); }
  }
  if (!data) throw new Error('no product page worked');
  fs.writeFileSync(`${OUT}/save-to-sheet-extracted.json`, JSON.stringify(data, null, 2));

  // page screenshot (what the user sees behind the popup)
  await page.screenshot({ path: `${OUT}/.product-page.png` });

  // popup rendered for that tab
  const pop = await ctx.newPage();
  await pop.addInitScript((id) => { chrome.tabs.query = async () => [await chrome.tabs.get(id)]; }, tabId);
  await pop.setViewportSize({ width: 360, height: 560 });
  await pop.goto(`chrome-extension://${extId}/src/popup.html`);
  await pop.waitForTimeout(2500);
  const h = await pop.evaluate(() => document.body.scrollHeight);
  await pop.setViewportSize({ width: 360, height: h });
  await pop.screenshot({ path: `${OUT}/save-to-sheet-popup.png` });

  // settings page
  const opt = await ctx.newPage();
  await opt.setViewportSize({ width: 1280, height: 800 });
  await opt.goto(`chrome-extension://${extId}/src/options.html`);
  await opt.waitForTimeout(1200);
  await opt.screenshot({ path: `${OUT}/save-to-sheet-store-3-settings.png` });
  } finally { await ctx.close().catch(() => {}); }
});

// ---------- Chrome Web Store images, 1280x800 ----------
await safe('store-composites', async () => {
  if (!fs.existsSync(`${OUT}/.product-page.png`)) throw new Error('no product screenshot');
  const b64 = (f) => 'data:image/png;base64,' + fs.readFileSync(f).toString('base64');
  const bg = b64(`${OUT}/.product-page.png`);
  const popup = b64(`${OUT}/save-to-sheet-popup.png`);
  const d = JSON.parse(fs.readFileSync(`${OUT}/save-to-sheet-extracted.json`, 'utf8'));
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const br = await chromium.launch();
  const p = await br.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });

  // 1: popup over the real product page
  await p.setContent(`<html><body style="margin:0;width:1280px;height:800px;position:relative;overflow:hidden;background:#fff">
    <img src="${bg}" style="width:1280px;height:800px;object-fit:cover;filter:brightness(.82)">
    <img src="${popup}" style="position:absolute;top:24px;right:32px;width:360px;border-radius:14px;box-shadow:0 18px 48px rgba(0,0,0,.45)">
  </body></html>`);
  await p.screenshot({ path: `${OUT}/save-to-sheet-store-1-popup.png` });

  // 2: the row it produces (a sheet-like table built from the real extracted data)
  const cols = ['name', 'price', 'currency', 'sku', 'url', 'saved_at'];
  await p.setContent(`<html><body style="margin:0;width:1280px;height:800px;background:#1A1C1E;font:15px -apple-system,Segoe UI,Roboto,sans-serif;color:#F5F4F0;display:flex;flex-direction:column;justify-content:center;padding:0 72px;box-sizing:border-box">
    <div style="font-size:13px;letter-spacing:.22em;text-transform:uppercase;color:#A1A5AA;margin-bottom:14px">What lands in your sheet</div>
    <div style="font-size:34px;font-weight:600;margin-bottom:28px">One click. One row. Every field.</div>
    <table style="border-collapse:collapse;background:#fff;color:#1f1f1f;border-radius:10px;overflow:hidden;width:100%;font-size:14px">
      <tr style="background:#e8eaed;font-weight:600">${['', ...cols].map((c) => `<td style="padding:10px 12px;border:1px solid #d0d3d6">${c}</td>`).join('')}</tr>
      <tr>${['2', ...cols.map((c) => esc(d[c]))].map((v, i) => `<td style="padding:10px 12px;border:1px solid #d0d3d6;${i === 0 ? 'background:#e8eaed;color:#666' : ''};max-width:260px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${v}</td>`).join('')}</tr>
      ${[3, 4, 5].map((n) => `<tr>${[n, '', '', '', '', '', ''].map((v, i) => `<td style="padding:10px 12px;border:1px solid #d0d3d6;height:20px;${i === 0 ? 'background:#e8eaed;color:#666' : ''}">${v}</td>`).join('')}</tr>`).join('')}
    </table>
    <div style="margin-top:22px;color:#A1A5AA;font-size:14px">Data read from ${esc(d.domain)} by the extension (source: ${esc(d.source)}).</div>
  </body></html>`);
  await p.screenshot({ path: `${OUT}/save-to-sheet-store-2-row.png` });
  await br.close();
});

fs.rmSync(`${OUT}/.product-page.png`, { force: true });
fs.writeFileSync(`${OUT}/shots-report.json`, JSON.stringify({ at: new Date().toISOString(), results }, null, 2));
log('done', results);
process.exit(0);
