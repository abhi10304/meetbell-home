// Each page's own sharing picture (_tools/make-og.js). What these pin, and why:
// - a shared link shows that page's own headline (its h1) on the site's own art, not one picture for every page
//   whose headline matched none of them;
// - the picture is described in words (og:image:alt) by what it shows, not by repeating the title;
// - every picture is a real 1200 x 630 JPEG, as the og:image:width / height tags say.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const B = require('../build-site.js');
const OG = require('../make-og.js');

const ROOT = B.ROOT;
const CONFIG = B.readConfig();
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const PAGES = fs.readdirSync(ROOT).filter((f) => f.endsWith('.html')).sort();
const html = Object.fromEntries(PAGES.map((p) => [p, read(p)]));
const indexable = PAGES.filter((p) => !/<meta name="robots" content="[^"]*noindex/.test(html[p]));
const meta = (h, prop) => (h.match(new RegExp(`<meta (?:property|name)="${prop.replace(/[.:]/g, '\\$&')}" content="([^"]*)"`)) || [])[1];

test('ogHeadline: the h1 as it reads, without its kicker or its screen-reader-only words', () => {
  assert.equal(OG.ogHeadline('<span class="kicker">Meetbell · reminders</span><span class="sr-only">. </span>Your next meeting arrives by&nbsp;air.'), 'Your next meeting arrives by air.');
  assert.equal(OG.ogHeadline('Questions &amp; <em>answers</em>'), 'Questions & answers');
});

test('ogAlt says what the card shows; ogCardHtml carries the headline safely and only the site\'s own pictures', () => {
  for (const art of Object.keys(OG.ART)) {
    assert.match(OG.ogAlt('Privacy policy', art), /^The Meetbell logo and "Privacy policy" in large white letters, beside a little airliner .+\.$/);
    for (const rel of [OG.ART[art].sky, OG.ART[art].plane]) assert.ok(fs.existsSync(path.join(ROOT, rel)), rel);
  }
  assert.throws(() => OG.ogAlt('x', 'neon'), /no art/);
  const card = OG.ogCardHtml({ headline: 'A <b>&</b> "B"', art: 'dusk', root: ROOT });
  assert.ok(card.includes('A &lt;b&gt;&amp;&lt;/b&gt; &quot;B&quot;'), 'escaped');
  const files = [...card.matchAll(/(?:src="|url\(")file:\/\/\/[^"]*?\/(img\/[^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(files.sort(), ['img/icon-80.webp', OG.ART.dusk.plane, OG.ART.dusk.sky].sort());
  assert.doesNotMatch(card, /https?:\/\//, 'nothing from another site');
});

test('jpegSize reads a JPEG\'s size from its frame header', () => {
  assert.deepEqual(OG.jpegSize(fs.readFileSync(path.join(ROOT, 'img', 'og.jpg'))), { width: 1200, height: 630 });
  assert.throws(() => OG.jpegSize(Buffer.from('not a picture')), /JPEG/);
});

test('every indexable page shares its own picture: its headline, 1200 x 630, described in words', () => {
  const seen = new Map();
  for (const p of indexable) {
    const h = html[p];
    const image = meta(h, 'og:image');
    const rel = image.replace(CONFIG.siteUrl, '');
    assert.equal(rel, `img/og-${path.basename(p, '.html')}.jpg`, `${p}: its own picture`);
    assert.equal(meta(h, 'twitter:image'), image, `${p}: the same picture for X / Twitter`);
    assert.ok(!seen.has(rel), `${p} shares ${rel} with ${seen.get(rel)}`);
    seen.set(rel, p);
    const size = OG.jpegSize(fs.readFileSync(path.join(ROOT, rel)));
    assert.deepEqual(size, { width: Number(meta(h, 'og:image:width')), height: Number(meta(h, 'og:image:height')) }, `${p}: the tags say its real size`);
    assert.deepEqual(size, OG.SIZE);
    const title = B.htmlToText((h.match(/<title>([\s\S]*?)<\/title>/) || [])[1]);
    assert.equal(meta(h, 'og:title').replace(/&amp;/g, '&'), title, `${p}: og:title is the page's title`);
    const alt = meta(h, 'og:image:alt').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    assert.ok(alt.length > 40 && alt !== title, `${p}: the picture described, not the title repeated`);
    const art = (CONFIG.og || {})[p];
    assert.ok(art, `${p}: in site.config.json "og"`);
    if (art in OG.ART) assert.equal(alt, OG.ogAlt(OG.ogHeadline((h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1]), art), `${p}: its headline in the words`);
    else assert.ok(['page', 'own'].includes(art) && /<meta name="og-alt" content="[^"]{40,}"/.test(read(`_src/${p}`)), `${p}: "${art}" with its own og-alt`);
  }
});

test('the home\'s sharing picture is its own first screen, and it says so', () => {
  assert.equal((CONFIG.og || {})['index.html'], 'page');
  const alt = meta(html['index.html'], 'og:image:alt');
  assert.match(alt, /Your next meeting arrives by air/, 'the headline the picture shows');
});
