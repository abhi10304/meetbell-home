#!/usr/bin/env node
// Each page's own sharing picture (Open Graph / Twitter, 1200 x 630 JPEG), made from the site's own art, so a shared
// link shows that page's own headline instead of one picture for every page:
//   - a page listed in site.config.json "og" with a sky ("golden", "dusk", "night") gets a card: the Meetbell logo,
//     the page's h1 in large white letters, and the little airliner in that sky (img/sky, img/world);
//   - "page" means the page's own first screen at 1200 x 630 (the home: the plane, its card and the headline);
//   - "own" keeps the picture a page has (a scene from the app), described by the page's <meta name="og-alt">.
// The build then links img/og-<page>.jpg and describes it (ogAlt) for screen readers and link previews.
//   node _tools/make-og.js [page.html ...]     (default: every page in config "og"; run node _tools/build-site.js first)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const ART = {
  golden: { sky: 'img/sky/golden-d.webp', plane: 'img/sky/plane-golden-1360.webp', alt: 'flying through a golden-hour sky' },
  dusk: { sky: 'img/world/sky-dusk.webp', plane: 'img/sky/plane-dusk-gearup-1360.webp', alt: 'climbing through a dusk sky' },
  night: { sky: 'img/world/sky-night.webp', plane: 'img/sky/plane-night-1360.webp', alt: 'with its lights on in a night sky' }
};
const SIZE = { width: 1200, height: 630 };

const decodeEntities = (s) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// The headline a picture carries: the page's h1 as it reads, without a kicker or text only for screen readers.
function ogHeadline(h1Html) {
  return decodeEntities(
    String(h1Html)
      .replace(/<span class="(?:kicker|sr-only)">[\s\S]*?<\/span>/g, '')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

// What the card shows, in words (og:image:alt).
function ogAlt(headline, art) {
  if (!ART[art]) throw new Error(`make-og: no art "${art}"`);
  return `The Meetbell logo and "${headline}" in large white letters, beside a little airliner ${ART[art].alt}.`;
}

// The card as a page of its own (rendered at 1200 x 630). `root` is the site's folder, for its pictures.
function ogCardHtml({ headline, art, root }) {
  const a = ART[art];
  if (!a) throw new Error(`make-og: no art "${art}"`);
  const url = (rel) => pathToFileURL(path.join(root, rel)).href;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><title>og</title><style>
html, body { margin: 0; width: ${SIZE.width}px; height: ${SIZE.height}px; overflow: hidden; background: #0b1030; }
.card { position: relative; width: 100%; height: 100%; color: #fff; font-family: 'Segoe UI Variable Display', 'Segoe UI', system-ui, sans-serif; }
.sky { position: absolute; inset: 0; background: #0b1030 url("${url(a.sky)}") 70% 50% / cover no-repeat; }
.shade { position: absolute; inset: 0; background: linear-gradient(90deg, #0b1030 0, #0b1030 30%, rgba(11, 16, 48, 0.82) 46%, rgba(11, 16, 48, 0) 66%); }
.plane { position: absolute; right: 4px; top: 136px; width: 620px; height: auto; }
.brand { position: absolute; left: 60px; top: 48px; display: flex; align-items: center; gap: 16px; font-size: 34px; font-weight: 800; letter-spacing: -0.02em; }
.brand img { width: 56px; height: 56px; border-radius: 14px; }
h1 { position: absolute; left: 60px; top: 150px; width: 540px; height: 330px; margin: 0; display: flex; align-items: center; font-size: 66px; line-height: 1.04; font-weight: 800; letter-spacing: -0.03em; overflow-wrap: break-word; }
.foot { position: absolute; left: 60px; bottom: 50px; font-size: 24px; font-weight: 600; color: rgba(244, 245, 255, 0.86); }
</style></head><body><div class="card">
<div class="sky"></div><div class="shade"></div>
<img class="plane" src="${url(a.plane)}" alt="" />
<div class="brand"><img src="${url('img/icon-80.webp')}" alt="" />Meetbell</div>
<h1><span>${escapeHtml(headline)}</span></h1>
<p class="foot">Free meeting reminders for Windows and Mac</p>
</div></body></html>
`;
}

// A JPEG's size, from its frame header.
function jpegSize(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error('not a JPEG');
  for (let i = 2; i < buf.length - 9; ) {
    if (buf[i] !== 0xff) throw new Error('bad JPEG marker');
    const marker = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  throw new Error('no JPEG frame header');
}

module.exports = { ART, SIZE, ogHeadline, ogAlt, ogCardHtml, jpegSize };

if (require.main === module) {
  (async () => {
    const B = require('./build-site.js');
    const { launchChrome } = require('./shoot-pages.js');
    const { startServer } = require('./site-audit.js');
    const config = B.readConfig();
    const og = config.og || {};
    // ("own": a page that keeps the picture it has, described by its og-alt)
    const pages = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(og).filter((p) => og[p] !== 'own');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'meetbell-og-'));
    const chrome = await launchChrome();
    const { server, base } = await startServer(B.ROOT);
    try {
      for (const page of pages) {
        const art = og[page];
        if (!art) throw new Error(`make-og: ${page} is not in site.config.json "og"`);
        const html = fs.readFileSync(path.join(B.ROOT, page), 'utf8');
        let url;
        if (art === 'page') url = `${base}${page}?at=golden`;
        else {
          const card = path.join(tmp, page);
          fs.writeFileSync(card, ogCardHtml({ headline: ogHeadline((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || ''), art, root: B.ROOT }));
          url = pathToFileURL(card).href;
        }
        const tab = await chrome.open(url, { ...SIZE, theme: 'dark' });
        if (art !== 'page') await tab.evaluate(`(() => { const h = document.querySelector('h1'), s = h.firstElementChild; let f = 66; while (f > 40 && s.offsetHeight > h.clientHeight) h.style.fontSize = (f -= 2) + 'px'; return f; })()`);
        // (the page wears Christmas by the date: a share picture is kept all year, so without it)
        else await tab.evaluate("document.documentElement.classList.remove('xmas'), new Promise((r) => setTimeout(r, 2500, true))");
        const jpg = await tab.capture({ format: 'jpeg', quality: 86 });
        await tab.close();
        const out = path.join(B.ROOT, 'img', `og-${path.basename(page, '.html')}.jpg`);
        fs.writeFileSync(out, jpg);
        console.log(`${path.relative(B.ROOT, out)}  ${Math.round(jpg.length / 1024)} KB`);
      }
    } finally {
      await chrome.close();
      server.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  })().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
