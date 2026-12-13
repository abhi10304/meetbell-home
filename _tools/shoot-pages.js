#!/usr/bin/env node
// Full-page screenshots of static pages in real headless Chrome, spoken to
// over the DevTools protocol on --remote-debugging-pipe (Node built-ins only,
// like bin/real-browser-check.js). Each page is shot at each width and each
// colour scheme (emulated prefers-color-scheme, so <picture> sources and
// light-dark() follow it exactly as for a visitor), and its Cumulative Layout
// Shift while loading is measured and returned with the shot.
//
//   node _tools/shoot-pages.js <dir> <page.html,...|all> [--widths 1440,390] [--themes dark] [--pattern {page}-{width}.png] [--serve] [--out <dir>]
// (Copied from RequestFox's bin/shoot-pages.js, same owner.)
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const CHROME =
  process.env.CHROME_PATH ||
  ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => fs.existsSync(p));

// Below 600 px is a phone, from 1024 px a desktop, between them a tablet.
function deviceName(width) {
  if (width < 600) return 'mobile';
  if (width < 1024) return 'tablet';
  return 'desktop';
}

// Every shot to take, with its file name: {page} is the page's name without
// .html ({PAGE} the same in capitals), {device}, {width} and {theme} as said.
function shotPlan({ pages, widths, themes, pattern = '{page}-{device}-{theme}.png' }) {
  const plan = [];
  for (const page of pages) {
    const base = path.basename(page, path.extname(page));
    for (const width of widths) {
      for (const theme of themes) {
        if (theme !== 'light' && theme !== 'dark') throw new Error(`shoot-pages: theme must be light or dark, not "${theme}"`);
        if (!Number.isInteger(width) || width < 280) throw new Error(`shoot-pages: width ${width} is not a page width`);
        const file = pattern
          .replace(/\{page\}/g, base)
          .replace(/\{PAGE\}/g, base.toUpperCase())
          .replace(/\{device\}/g, deviceName(width))
          .replace(/\{width\}/g, String(width))
          .replace(/\{theme\}/g, theme);
        plan.push({ page, width, theme, device: deviceName(width), file });
      }
    }
  }
  const names = plan.map((p) => p.file);
  const twice = names.find((n, i) => names.indexOf(n) !== i);
  if (twice) throw new Error(`shoot-pages: two shots would both be ${twice}; put {page}, {width} or {theme} in the pattern`);
  return plan;
}

// Layout shifts not caused by input, summed (the CLS of a page that is only loaded).
// Also the Largest Contentful Paint and the main thread's blocking time
// (each long task's time over 50 ms), for the page-speed audit.
const CLS_OBSERVER = `window.__cls = 0; window.__lcp = 0; window.__tbt = 0; try { new PerformanceObserver(function (l) { l.getEntries().forEach(function (e) { if (!e.hadRecentInput) window.__cls += e.value; }); }).observe({ type: 'layout-shift', buffered: true }); new PerformanceObserver(function (l) { l.getEntries().forEach(function (e) { window.__lcp = e.startTime; }); }).observe({ type: 'largest-contentful-paint', buffered: true }); new PerformanceObserver(function (l) { l.getEntries().forEach(function (e) { window.__tbt += Math.max(0, e.duration - 50); }); }).observe({ type: 'longtask', buffered: true }); } catch (e) {}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fileUrl = (p) => pathToFileURL(path.resolve(p)).href;

// Tiles (CSS px) for a page of `height` at pixel ratio `dsf`, each under
// Chrome's 16384-device-pixel paint limit.
function tilePlan(height, dsf, limit = 16000) {
  const step = Math.floor(limit / dsf);
  const out = [];
  for (let y = 0; y < height; y += step) out.push({ y, h: Math.min(step, height - y) });
  return out;
}

// PNGs of the same width and kind, one under the other.
function stackPngs(buffers) {
  const { decodePng, encodePng } = require('./png-crop.js');
  const imgs = buffers.map(decodePng);
  const { width, colorType, channels } = imgs[0];
  if (imgs.some((i) => i.width !== width || i.colorType !== colorType)) throw new Error('shoot-pages: tiles differ in width or colour type');
  const height = imgs.reduce((n, i) => n + i.height, 0);
  return encodePng({ width, height, colorType, channels, pixels: Buffer.concat(imgs.map((i) => i.pixels)) });
}

// The pictures a visitor sees now have come: every image is complete but a lazy one outside the viewport, which Chrome
// doesn't fetch until it comes near. (Waiting for those too cost 20 s, the whole wait, on every page opened: the home's
// lazy pictures below the fold never complete, so its folder of tests took 20 minutes and looked hung.) A full-page
// shot grows the viewport to the page first, so every picture is in it then and waited for.
const IMAGES_READY = "[...document.images].every((i) => { if (i.complete) return true; if (i.loading !== 'lazy') return false; const r = i.getBoundingClientRect(); return !(r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth); })";

// One headless Chrome for many captures. open() loads a page in a fresh tab
// at a size, a pixel ratio and a colour scheme, and waits for it (and its
// fonts and images) to be ready; capture() takes the picture.
async function launchChrome() {
  if (!CHROME) throw new Error('shoot-pages: Chrome not found; set CHROME_PATH.');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-shoot-pages-'));
  const proc = spawn(CHROME, ['--headless=new', '--remote-debugging-pipe', '--hide-scrollbars', '--allow-file-access-from-files', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  let buf = '';
  let nextId = 1;
  const waiting = new Map();
  proc.stdio[4].on('data', (d) => {
    buf += d.toString();
    let i;
    while ((i = buf.indexOf('\0')) !== -1) {
      const msg = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      if (msg.id && waiting.has(msg.id)) {
        waiting.get(msg.id)(msg);
        waiting.delete(msg.id);
      }
    }
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const t = setTimeout(() => {
        waiting.delete(id);
        reject(new Error(`${method}: no answer in 60 s`));
      }, 60000);
      waiting.set(id, (m) => {
        clearTimeout(t);
        if (m.error) reject(new Error(`${method}: ${JSON.stringify(m.error)}`));
        else resolve(m.result);
      });
      proc.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0');
    });
  const evaluate = async (expression, s) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, s)).result.value;
  const until = async (expression, s, ms = 20000) => {
    for (let waited = 0; waited < ms; waited += 100) {
      if (await evaluate(expression, s)) return true;
      await sleep(100);
    }
    return false;
  };
  async function open(url, { width, height = 900, deviceScaleFactor = 1, mobile = false, theme = 'light', reducedMotion = false, network = null, cpu = 1, timezone = null }) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId: s } = await send('Target.attachToTarget', { targetId, flatten: true });
    await send('Page.enable', {}, s);
    await send('Runtime.enable', {}, s);
    await send('Page.addScriptToEvaluateOnNewDocument', { source: CLS_OBSERVER }, s);
    const metrics = { width, height, deviceScaleFactor, mobile };
    await send('Emulation.setDeviceMetricsOverride', metrics, s);
    // a phone has a touch screen: its pointer is coarse, as the pages' media queries and scripts see it
    if (mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }, s);
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }, { name: 'prefers-reduced-motion', value: reducedMotion ? 'reduce' : 'no-preference' }] }, s);
    if (network) {
      await send('Network.enable', {}, s);
      await send('Network.setCacheDisabled', { cacheDisabled: true }, s);
      await send('Network.emulateNetworkConditions', { offline: false, ...network }, s);
    }
    if (cpu > 1) await send('Emulation.setCPUThrottlingRate', { rate: cpu }, s);
    // (a page that reads the visitor's clock, as the home's live sky does, sees this time zone: the audit's moments)
    if (timezone) await send('Emulation.setTimezoneOverride', { timezoneId: timezone }, s);
    await send('Page.navigate', { url }, s);
    await until("document.readyState === 'complete'", s);
    await evaluate('document.fonts.ready.then(() => true)', s);
    await until(IMAGES_READY, s);
    return {
      session: s,
      send: (method, params) => send(method, params, s),
      evaluate: (expr) => evaluate(expr, s),
      resize: async (h) => {
        await send('Emulation.setDeviceMetricsOverride', { ...metrics, height: h }, s);
        await until(IMAGES_READY, s);
      },
      capture: async (opts = {}) => Buffer.from((await send('Page.captureScreenshot', { format: 'png', ...opts }, s)).data, 'base64'),
      close: () => send('Target.closeTarget', { targetId })
    };
  }
  async function close() {
    const exited = new Promise((r) => (proc.exitCode !== null ? r() : proc.once('exit', r)));
    await Promise.race([send('Browser.close').catch(() => proc.kill()), exited]);
    await exited;
    try {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    } catch (e) {
      console.error(`could not delete ${profile}: ${e.code || e.message}`);
    }
  }
  return { open, close };
}

// `base`: shoot over HTTP from that address instead of from the files.
async function shootPages({ dir, pages, widths = [1440, 390], themes = ['dark'], outDir, pattern, base = null }) {
  const plan = shotPlan({ pages, widths, themes, pattern });
  fs.mkdirSync(outDir, { recursive: true });
  const chrome = await launchChrome();
  const shots = [];
  try {
    for (const shot of plan) {
      const mobile = shot.device === 'mobile';
      const tab = await chrome.open(base ? base + shot.page : fileUrl(path.join(dir, shot.page)), { width: shot.width, height: mobile ? 844 : 900, deviceScaleFactor: mobile ? 2 : 1, mobile, theme: shot.theme });
      await sleep(400);
      const cls = Number(await tab.evaluate('window.__cls || 0'));
      const height = Number(await tab.evaluate('Math.ceil(document.documentElement.scrollHeight)'));
      const dsf = mobile ? 2 : 1;
      const file = path.join(outDir, shot.file);
      await tab.resize(height);
      await sleep(300);
      // Chrome paints at most 16384 device pixels in one go; a taller page is
      // shot in tiles from the same full-height layout and joined.
      const tiles = tilePlan(height, dsf);
      const parts = [];
      for (const t of tiles) parts.push(await tab.capture({ clip: { x: 0, y: t.y, width: shot.width, height: t.h, scale: 1 }, captureBeyondViewport: true }));
      fs.writeFileSync(file, parts.length === 1 ? parts[0] : stackPngs(parts));
      shots.push({ ...shot, file, height, cls });
      await tab.close();
    }
  } finally {
    await chrome.close();
  }
  return shots;
}

module.exports = { shotPlan, deviceName, shootPages, launchChrome, fileUrl, tilePlan, stackPngs, IMAGES_READY };

if (require.main === module) {
  const args = process.argv.slice(2);
  const opt = (name, dflt) => (args.includes(name) ? args[args.indexOf(name) + 1] : dflt);
  const [dir, pageList] = args;
  if (!dir || !pageList) {
    console.error('usage: node _tools/shoot-pages.js <dir> <page.html,...|all> [--widths 1440,390] [--themes dark] [--pattern {page}-{width}.png] [--serve] [--out <dir>]');
    process.exit(2);
  }
  const serve = args.includes('--serve') ? require('./site-audit.js').startServer(path.resolve(dir), { siteUrl: require('./build-site.js').readConfig().siteUrl }) : Promise.resolve(null);
  serve.then((srv) => shootPages({
    base: srv ? srv.base : null,
    dir,
    pages: pageList === 'all' ? fs.readdirSync(dir).filter((f) => f.endsWith('.html')).sort() : pageList.split(','),
    pattern: opt('--pattern', undefined),
    widths: opt('--widths', '1440,390').split(',').map(Number),
    themes: opt('--themes', 'dark').split(','),
    outDir: path.resolve(opt('--out', path.join(dir, 'shots-out')))
  }).finally(() => srv && srv.server.close()))
    .then((shots) => {
      for (const s of shots) console.log(`${s.file}  ${s.width}x${s.height}  CLS ${s.cls.toFixed(3)}`);
    })
    .catch((e) => {
      console.error(e.message);
      process.exit(1);
    });
}
