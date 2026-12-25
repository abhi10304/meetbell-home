#!/usr/bin/env node
// The website's quality gate in real headless Chrome (Node built-ins only):
// serves build/site over local HTTP and measures every page for
//   - page speed: LCP, CLS, blocking time (the INP stand-in for a page with no
//     script), first paint and bytes moved, on desktop and on a throttled
//     phone (Slow 4G, 4x CPU), cold cache;
//   - accessibility (WCAG 2.2 AA): text and control contrast in light and
//     dark, target sizes, one h1 and no skipped heading level, landmarks,
//     accessible names, a keyboard-only Tab walk with a visible, unobscured
//     focus ring, reflow at 320 px (= 400 % zoom), text spacing, reduced motion;
//   - usability: every internal link and #anchor resolves, every page offers
//     a next step.
// Writes a JSON report and prints one line per page; exit 1 when any page
// misses a budget below.
//
//   node _tools/build-site.js && node _tools/site-audit.js [--out report.json] [--pages a.html,b.html] [--runs 3]
// Page speed is the median of --runs runs (3 by default), so a busy PC's slow run does not fail a page.
// (Copied from RequestFox's bin/site-audit.js, same owner. Meetbell's site is dark only, so it is measured in the
// dark colour scheme.)
const fs = require('fs');
const http = require('http');
const zlib = require('zlib');
const path = require('path');
const { launchChrome } = require('./shoot-pages.js');

const ROOT = path.join(__dirname, '..');
const SITE = ROOT;
const INPAGE = fs.readFileSync(path.join(__dirname, 'site-audit-inpage.js'), 'utf8');

// What every page must meet. Core Web Vitals "good" thresholds, and a weight
// budget for a cold load of one page in one colour scheme on a phone.
const BUDGETS = {
  lcpMs: 2500,
  cls: 0.1,
  tbtMs: 200,
  pageKB: 400,
  cssKB: 35,
  stylesheets: 1
};
// The home paints the visitor's own sky after it has loaded (js/live-sky.js), and that moment's pictures come then: a
// night visitor's page weighs more than a golden one (SL-21: 390-398 KB of the 400 at night, 238 at dawn), so a run at
// the wrong hour passed by luck. Its desktop weight and speed are also measured at these moments (?t=, in New Delhi's
// time zone, where the live sky places the visitor), each after that sky's pictures have come.
const MOMENTS = {
  'index.html': [
    { name: 'night', t: '2026-12-07T17:30:00Z' },
    { name: 'day', t: '2026-12-07T07:00:00Z' }
  ]
};
const MOMENT_ZONE = 'Asia/Kolkata';
// Slow 4G as Lighthouse's mobile run uses it: 150 ms round trip, 1.6 Mbit/s down.
const SLOW_4G = { latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 };

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.webm': 'video/webm', '.mp4': 'video/mp4' };

// The file a request path names inside root, or null: no "..", no absolute
// paths, no drive letters, nothing outside the folder.
function safePath(root, urlPath) {
  let p;
  try {
    p = decodeURIComponent(String(urlPath).split(/[?#]/)[0]);
  } catch (e) {
    return null;
  }
  if (p.includes('\0') || /(^|[\\/])\.\.([\\/]|$)/.test(p) || /^[\\/]{2}/.test(p) || /^[a-z]:/i.test(p.replace(/^\/+/, ''))) return null;
  if (p.endsWith('/')) p += 'index.html';
  const full = path.resolve(root, '.' + path.posix.normalize('/' + p.replace(/\\/g, '/')));
  const base = path.resolve(root);
  return full === base || full.startsWith(base + path.sep) ? full : null;
}

// A local static server with the response headers README.md asks the host
// for. `siteUrl` (the configured address) is served as this server's own, so a
// page that names it (the 404 page's <base href>) loads from here.
function startServer(root, { siteUrl = null } = {}) {
  let self = null;
  const body = (file) => {
    const buf = fs.readFileSync(file);
    return siteUrl && file.endsWith('.html') ? buf.toString('utf8').split(siteUrl).join(self) : buf;
  };
  const server = http.createServer((req, res) => {
    const file = safePath(root, req.url);
    const headers = {
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Content-Security-Policy': "frame-ancestors 'none'",
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()'
    };
    if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404, { ...headers, 'Content-Type': TYPES['.html'] });
      res.end(fs.existsSync(path.join(root, '404.html')) ? body(path.join(root, '404.html')) : 'not found');
      return;
    }
    // Text is sent gzipped when the browser asks, as static hosts do; images as they are.
    let data = body(file);
    const gzip = /\.(html|css|txt|xml|js|svg)$/.test(file) && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    if (gzip) data = zlib.gzipSync(data);
    res.writeHead(200, { ...headers, 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', ...(gzip ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' } : {}) });
    res.end(data);
  });
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () => {
      self = `http://127.0.0.1:${server.address().port}/`;
      resolve({ server, port: server.address().port, base: self });
    })
  );
}

// Every internal link and anchor in the built site, checked from the files.
function linkCheck(root) {
  const pages = fs.readdirSync(root).filter((f) => f.endsWith('.html'));
  const html = Object.fromEntries(pages.map((p) => [p, fs.readFileSync(path.join(root, p), 'utf8')]));
  const broken = [];
  let checked = 0;
  for (const p of pages) {
    // A srcset is a list: "a.webp 1x, a@2x.webp 2x" checks both files.
    const refs = [...html[p].matchAll(/(href|src|srcset|imagesrcset)="([^"]+)"/g)].flatMap((m) => (/srcset/.test(m[1]) ? m[2].split(',').map((c) => c.trim().split(/\s+/)[0]) : [m[2]]));
    for (const v of refs) {
      if (/^(https?:|mailto:|data:)/.test(v)) continue;
      checked++;
      const [file, anchor] = v.split('#');
      const target = file === '' ? p : file === './' ? 'index.html' : file;
      if (!fs.existsSync(path.join(root, target))) broken.push(`${p} → ${v}`);
      else if (anchor && target.endsWith('.html') && !new RegExp(`id="${anchor}"`).test(html[target] || fs.readFileSync(path.join(root, target), 'utf8'))) broken.push(`${p} → ${v} (no #${anchor})`);
    }
  }
  return { checked, broken };
}

// Which budgets a page misses, in words; [] when it meets all of them.
function judge(page, b = BUDGETS) {
  const out = [];
  // desktop, mobile and the home's moments (desktop@night, desktop@day)
  for (const dev of Object.keys(page.speed || {})) {
    const s = page.speed && page.speed[dev];
    if (!s) continue;
    if (s.lcp > b.lcpMs) out.push(`${dev} LCP ${s.lcp} ms > ${b.lcpMs}`);
    if (s.cls > b.cls) out.push(`${dev} CLS ${s.cls} > ${b.cls}`);
    if (s.tbt > b.tbtMs) out.push(`${dev} blocking ${s.tbt} ms > ${b.tbtMs}`);
    if (s.kb > b.pageKB) out.push(`${dev} weight ${s.kb} KB > ${b.pageKB}`);
    if (s.stylesheets > b.stylesheets) out.push(`${dev} ${s.stylesheets} stylesheets > ${b.stylesheets}`);
  }
  for (const theme of ['dark']) {
    const a = page.a11y && page.a11y[theme];
    if (!a) continue;
    if (a.textFails.length) out.push(`${theme}: ${a.textFails.length} text contrast fail(s), lowest ${a.textFails[0].ratio}:1 "${a.textFails[0].text}"`);
    if (a.uiFails.length) out.push(`${theme}: ${a.uiFails.length} control/icon contrast fail(s)`);
    if (a.targetFails.length) out.push(`${theme}: ${a.targetFails.length} target(s) under 24 px with a neighbour`);
    if (a.focusProblems.length) out.push(`${theme}: ${a.focusProblems.length} focus stop(s) without a visible ring`);
  }
  const s = page.structure;
  if (s) {
    if (s.h1 !== 1) out.push(`${s.h1} h1 elements`);
    if (s.skippedLevels.length) out.push(`heading level skipped: ${s.skippedLevels[0]}`);
    for (const l of ['banner', 'main', 'contentinfo', 'navigation']) if (!s.landmarks.includes(l)) out.push(`no ${l} landmark`);
    if (s.unnamed.length) out.push(`${s.unnamed.length} control(s) without a name`);
    if (s.reflowWide.length || s.docScrollWidth > s.vw) out.push(`scrolls sideways at 320 px (${s.docScrollWidth} > ${s.vw})`);
    if (s.textSpacingCut.length) out.push(`${s.textSpacingCut.length} box(es) cut with text spacing`);
    if (s.animationsWithReducedMotion) out.push(`${s.animationsWithReducedMotion} animation(s) with reduced motion`);
    if (!s.nextStep) out.push('no next step (no primary button or link cards)');
  }
  return out;
}

// The median of several runs, number by number: a busy PC slows one run, not the page. lcpRuns keeps every LCP.
// A focus stop read off screen, or with nothing of it under the pointer, is read again after the next frames: Tab's
// scroll into view (a sticky side card moves with the page) can land a frame after the key on a busy PC, and one run
// called the side card's store button unseen though it is in view (FIX-SITE). A stop still unseen after that is a fault.
async function settledFocus(read, wait, tries = 3) {
  let f = await read();
  for (let i = 0; i < tries && f.el !== 'body' && (f.hits === 0 || !f.inView); i++) {
    await wait();
    f = await read();
  }
  return f;
}

function medianSpeed(runs) {
  const out = {};
  for (const k of Object.keys(runs[0])) {
    const v = runs.map((r) => r[k]).sort((x, y) => x - y);
    out[k] = v[Math.floor((v.length - 1) / 2)];
  }
  out.runs = runs.length;
  out.lcpRuns = runs.map((r) => r.lcp);
  return out;
}

async function auditPage(chrome, base, page, { runs = 1 } = {}) {
  const url = base + page;
  const result = { page, speed: {}, a11y: {}, structure: null };
  for (const [dev, opts] of [
    ['desktop', { width: 1440, height: 900 }],
    ['mobile', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, network: SLOW_4G, cpu: 4 }]
  ]) {
    const each = [];
    for (let i = 0; i < runs; i++) {
    const tab = await chrome.open(url, { ...opts, theme: 'dark' });
    await new Promise((r) => setTimeout(r, 1200));
    each.push(await tab.evaluate(`(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const res = performance.getEntriesByType('resource');
      const bytes = (nav ? nav.transferSize : 0) + res.reduce((n, r) => n + (r.transferSize || 0), 0);
      const fcp = (performance.getEntriesByName('first-contentful-paint')[0] || {}).startTime || 0;
      const css = res.filter((r) => r.initiatorType === 'link' && /\\.css$/.test(r.name)).reduce((n, r) => n + (r.transferSize || 0), 0);
      return { lcp: Math.round(window.__lcp), fcp: Math.round(fcp), cls: Math.round(window.__cls * 1000) / 1000, tbt: Math.round(window.__tbt), kb: Math.round(bytes / 102.4) / 10, cssKB: Math.round(css / 102.4) / 10, requests: res.length + 1, stylesheets: document.querySelectorAll('link[rel=stylesheet]').length };
    })()`));
    await tab.close();
    }
    result.speed[dev] = medianSpeed(each);
  }
  for (const m of MOMENTS[page] || []) {
    const each = [];
    for (let i = 0; i < runs; i++) {
      const tab = await chrome.open(`${url}?t=${m.t}`, { width: 1440, height: 900, theme: 'dark', timezone: MOMENT_ZONE });
      // the moment's sky is painted in idle time after load, then its pictures come: wait for the phase, then for the
      // pictures (no new request for 800 ms, 8 s at most)
      each.push(await tab.evaluate(`new Promise((done) => {
        const t0 = performance.now();
        let n = -1, still = 0;
        const look = () => {
          const k = performance.getEntriesByType('resource').length;
          still = k === n && document.documentElement.dataset.phase ? still + 100 : 0;
          n = k;
          if (still >= 800 || performance.now() - t0 > 8000) {
            const nav = performance.getEntriesByType('navigation')[0];
            const res = performance.getEntriesByType('resource');
            const bytes = (nav ? nav.transferSize : 0) + res.reduce((x, r) => x + (r.transferSize || 0), 0);
            done({ phase: document.documentElement.dataset.phase || null, lcp: Math.round(window.__lcp), cls: Math.round(window.__cls * 1000) / 1000, tbt: Math.round(window.__tbt), kb: Math.round(bytes / 102.4) / 10, requests: res.length + 1, stylesheets: document.querySelectorAll('link[rel=stylesheet]').length });
          } else setTimeout(look, 100);
        };
        look();
      })`));
      await tab.close();
    }
    const phases = [...new Set(each.map((e) => e.phase))];
    result.speed[`desktop@${m.name}`] = { ...medianSpeed(each.map(({ phase: _p, ...e }) => e)), phase: phases.join(',') };
  }
  for (const theme of ['dark']) {
    const tab = await chrome.open(url, { width: 1280, height: 900, theme });
    // (once js/home.js has laid out the signs: until then a sign off the screen stands as a 320 px stand-in, and a link in
    // one was measured on top of the next one's question, S2)
    await tab.evaluate("new Promise((r) => { const t = Date.now(); (function w() { !document.querySelector('.stage:not(.land) .sign:not(.laid), .foot .sign:not(.laid)') || Date.now() - t > 8000 ? r(true) : setTimeout(w, 100); })(); })");
    await tab.evaluate(INPAGE + ';true');
    const r = await tab.evaluate('({ text: __a11y.textScan(), ui: __a11y.uiScan(), targets: __a11y.targetScan() })');
    const a = {
      textChecked: r.text.length,
      textFails: r.text.filter((x) => x.ratio < x.need && !x.disabled).sort((x, y) => x.ratio - y.ratio),
      minTextRatio: r.text.length ? Math.min(...r.text.map((x) => x.ratio)) : null,
      uiFails: r.ui.filter((x) => x.ratio < x.need && !x.disabled),
      targetFails: r.targets.filter((x) => x.clash),
      focusProblems: [],
      tabStops: 0
    };
    // Keyboard only: Tab from the top until focus comes back round.
    await tab.evaluate('document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0); true');
    const seq = [];
    for (let i = 0; i < 200; i++) {
      const key = { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 };
      await tab.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...key });
      await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
      const f = await settledFocus(() => tab.evaluate('__a11y.focusInfo()'), () => tab.evaluate('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => r(true), 50))))'));
      if (f.el === 'body' || (seq.length && f.el === seq[0].el && f.rect.join() === seq[0].rect.join())) break;
      seq.push(f);
    }
    a.tabStops = seq.length;
    a.focusProblems = seq.filter((f) => (!f.outline && !f.shadow) || (f.outlineRatio != null && f.outlineRatio < 3) || f.hits === 0 || !f.inView);
    result.a11y[theme] = a;
    if (theme === 'dark') {
      await tab.send('Accessibility.enable', {});
      const { nodes } = await tab.send('Accessibility.getFullAXTree', {});
      const INTER = new Set(['button', 'link', 'textbox', 'combobox', 'checkbox', 'tab', 'menuitem', 'DisclosureTriangle']);
      const s = await tab.evaluate(`(() => {
        const hs = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter((h) => __a11y.visible(h) || h.closest('details'));
        const skipped = [];
        let prev = 0;
        for (const h of hs) { const l = Number(h.tagName[1]); if (prev && l > prev + 1) skipped.push(h.tagName + ' after H' + prev + ': ' + h.textContent.trim().slice(0, 40)); prev = l; }
        const main = document.querySelector('main');
        return { h1: document.querySelectorAll('h1').length, skippedLevels: skipped, nextStep: !!(main && main.querySelector('a.pill, a.btn, .cta a, .card a, .steps a')) };
      })()`);
      s.landmarks = [...new Set(nodes.filter((n) => !n.ignored && n.role && ['banner', 'main', 'navigation', 'contentinfo'].includes(n.role.value)).map((n) => n.role.value))];
      s.unnamed = nodes.filter((n) => !n.ignored && n.role && INTER.has(n.role.value) && !((n.name && n.name.value) || '').trim()).map((n) => n.role.value);
      await tab.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 800, deviceScaleFactor: 1, mobile: false });
      await new Promise((r) => setTimeout(r, 250));
      const of = await tab.evaluate('__a11y.overflowScan()');
      s.docScrollWidth = of.docScrollWidth;
      s.vw = of.vw;
      s.reflowWide = of.wide;
      await tab.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
      await new Promise((r) => setTimeout(r, 150));
      const before = new Set((await tab.evaluate('__a11y.clipScan()')).map((x) => x.el));
      await tab.evaluate('__a11y.addTextSpacing(); true');
      await new Promise((r) => setTimeout(r, 150));
      s.textSpacingCut = (await tab.evaluate('__a11y.clipScan()')).filter((x) => !before.has(x.el));
      result.structure = s;
    }
    await tab.close();
  }
  const rm = await chrome.open(url, { width: 1280, height: 900, reducedMotion: true });
  result.structure.animationsWithReducedMotion = await rm.evaluate('document.getAnimations().length');
  await rm.close();
  result.misses = judge(result);
  return result;
}

module.exports = { BUDGETS, MOMENTS, MOMENT_ZONE, safePath, judge, linkCheck, startServer, medianSpeed, settledFocus };

if (require.main === module) {
  const args = process.argv.slice(2);
  const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
  const out = path.resolve(opt('--out') || path.join(require('os').tmpdir(), 'meetbell-site-audit.json'));
  const pages = opt('--pages') ? opt('--pages').split(',') : fs.readdirSync(SITE).filter((f) => f.endsWith('.html') && f !== 'approved.html').sort().concat(['approved.html']);
  (async () => {
    const links = linkCheck(SITE);
    const { server, port } = await startServer(SITE, { siteUrl: require('./build-site.js').readConfig().siteUrl });
    const chrome = await launchChrome();
    const report = { date: new Date().toISOString(), budgets: BUDGETS, links, pages: [] };
    try {
      for (const p of pages) {
        const r = await auditPage(chrome, `http://127.0.0.1:${port}/`, p, { runs: Number(opt('--runs') || 3) });
        report.pages.push(r);
        const d = r.speed.desktop;
        const m = r.speed.mobile;
        const moments = Object.entries(r.speed).filter(([k]) => k.includes('@')).map(([k, v]) => `${k.split('@')[1]} (${v.phase}) ${v.kb} KB`).join(', ');
        console.log(`${p.padEnd(44)} LCP ${d.lcp}/${m.lcp} ms  CLS ${d.cls}/${m.cls}  TBT ${d.tbt}/${m.tbt}  ${d.kb}/${m.kb} KB${moments ? '  desktop at ' + moments : ''}  tab ${r.a11y.dark.tabStops}  min contrast ${r.a11y.dark.minTextRatio}  phone LCP runs ${m.lcpRuns.join('/')}  ${r.misses.length ? 'MISS: ' + r.misses.join('; ') : 'ok'}`);
        fs.writeFileSync(out, JSON.stringify(report, null, 1));
      }
    } finally {
      await chrome.close();
      server.close();
    }
    fs.writeFileSync(out, JSON.stringify(report, null, 1));
    const misses = report.pages.reduce((n, p) => n + p.misses.length, 0) + links.broken.length;
    console.log(`links: ${links.checked} checked, ${links.broken.length} broken${links.broken.length ? ': ' + links.broken.join(', ') : ''}`);
    console.log(`${report.pages.length} pages, ${misses} miss(es). Report: ${out}`);
    process.exitCode = misses ? 1 : 0;
  })().catch((e) => {
    console.error(e.stack || e.message);
    process.exit(1);
  });
}
