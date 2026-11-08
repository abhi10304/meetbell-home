#!/usr/bin/env node
// Screenshots of the home page's sky hero at each width and each kind of sky, served locally as the audit serves
// the site: the painted golden-hour picture the page starts with (?at=golden, as with script off), and the live sky
// at noon, at golden hour and at night (?t=, in Asia/Kolkata), each the first screen; plus the whole page at each
// width with the live sky of that moment. It also reports the hero's ink and scrim, and any sideways scroll.
//   node _tools/shoot-hero.js --out <dir> [--widths 320,390,1440]
const fs = require('fs');
const path = require('path');
const { launchChrome, tilePlan, stackPngs } = require('./shoot-pages.js');
const { startServer } = require('./site-audit.js');
const { readConfig, ROOT } = require('./build-site.js');

async function waitFor(tab, expr, ms) {
  for (let t = 0; t < ms; t += 200) {
    if (await tab.evaluate(`!!(${expr})`)) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
}

const MOMENTS = { static: '?at=golden', day: '?t=2026-11-08T06:30:00Z', golden: '?t=2026-11-08T11:50:00Z', night: '?t=2026-11-08T16:30:00Z' };

(async () => {
  const args = process.argv.slice(2);
  const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
  const out = path.resolve(opt('--out', 'hero-shots'));
  const widths = opt('--widths', '320,390,1440').split(',').map(Number);
  fs.mkdirSync(out, { recursive: true });
  const { server, base } = await startServer(ROOT, { siteUrl: readConfig().siteUrl });
  const chrome = await launchChrome();
  const report = [];
  try {
    for (const width of widths) {
      const mobile = width < 600;
      const size = { width, height: width === 320 ? 640 : mobile ? 844 : 900, deviceScaleFactor: mobile ? 2 : 1, mobile, theme: 'dark' };
      for (const [name, query] of Object.entries(MOMENTS)) {
        const tab = await chrome.open(base + 'index.html' + query, size);
        await tab.send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Kolkata' });
        // reload in the time zone set above; the old document is marked so the wait never reads it
        await tab.evaluate('window.__old = true; location.reload(), true');
        await waitFor(tab, "!window.__old && document.readyState === 'complete'", 15000);
        // wait for what this moment should show: the hero ready, and on a wide screen the live sky painted
        const live = name !== 'static' && !mobile;
        await waitFor(tab, live ? "document.querySelector('.sky-hero.ready canvas.live-sky') && document.querySelector('.sky-hero').dataset.ink" : "document.querySelector('.sky-hero.ready')", 15000);
        await new Promise((r) => setTimeout(r, 400));
        const info = await tab.evaluate(`(() => { const h = document.querySelector('[data-live-sky]'); return { ink: h.dataset.ink || 'static', phase: h.dataset.phase || 'static', scrim: getComputedStyle(h).getPropertyValue('--scrim') || '0', painted: !!h.querySelector('canvas.live-sky'), scrollWidth: document.documentElement.scrollWidth, cls: window.__cls }; })()`);
        fs.writeFileSync(path.join(out, `hero-${name}-${width}.png`), await tab.capture());
        report.push({ width, name, ...info });
        await tab.close();
      }
      const tab = await chrome.open(base + 'index.html', size);
      await waitFor(tab, "document.querySelector('.sky-hero.ready')", 15000);
      await new Promise((r) => setTimeout(r, 1500));
      const height = Number(await tab.evaluate('Math.ceil(document.documentElement.scrollHeight)'));
      // captured beyond the viewport without resizing it, so the hero keeps its first-screen height (svh)
      const parts = [];
      for (const t of tilePlan(height, size.deviceScaleFactor)) parts.push(await tab.capture({ clip: { x: 0, y: t.y, width, height: t.h, scale: 1 }, captureBeyondViewport: true }));
      fs.writeFileSync(path.join(out, `home-full-${width}.png`), parts.length === 1 ? parts[0] : stackPngs(parts));
      await tab.close();
    }
  } finally {
    await chrome.close();
    server.close();
  }
  for (const r of report) console.log(`${String(r.width).padEnd(5)} ${r.name.padEnd(7)} phase ${r.phase.padEnd(9)} ink ${r.ink.padEnd(6)} scrim ${String(r.scrim).trim().padEnd(5)} painted ${r.painted}  scrollWidth ${r.scrollWidth}  CLS ${Number(r.cls || 0).toFixed(3)}`);
  fs.writeFileSync(path.join(out, 'hero-report.json'), JSON.stringify(report, null, 1));
})().catch((e) => {
  console.error(e.stack || e.message);
  process.exit(1);
});
