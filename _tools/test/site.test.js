// The published site at the repository root, checked from its files. What these pin, and why:
// - every page tells search engines one address (its canonical on the home domain), one title under 60 characters,
//   one description under 155, one h1, and structured data that parses;
// - sitemap.xml lists exactly the indexable pages; robots.txt allows everything and names the sitemap;
// - every internal link and #anchor resolves, every picture has its size and a text alternative, and nothing loads
//   from another site (the pages' own Content-Security-Policy);
// - what the site says about other products is dated and sourced from their own pages;
// - the root is exactly what a fresh build of _src writes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const B = require('../build-site.js');

const ROOT = B.ROOT;
const CONFIG = B.readConfig();
const MS_LINK = B.msStoreLink(CONFIG);
// A Windows checkout may have CRLF line endings (core.autocrlf); the files are compared as LF.
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const PAGES = fs.readdirSync(ROOT).filter((f) => f.endsWith('.html')).sort();
const html = Object.fromEntries(PAGES.map((p) => [p, read(p)]));
const indexable = PAGES.filter((p) => !/<meta name="robots" content="[^"]*noindex/.test(html[p]));
const pick = (h, re) => (h.match(re) || [])[1];

test('the published files are exactly a fresh build of _src', () => {
  assert.deepEqual(B.checkBuilt(), []);
});

test('every page: one canonical on the home domain (its own address), a short title and description, one h1', () => {
  for (const p of indexable) {
    const canon = [...html[p].matchAll(/<link rel="canonical" href="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(canon.length, 1, `${p}: one canonical`);
    assert.equal(canon[0], p === 'index.html' ? CONFIG.siteUrl : CONFIG.siteUrl + p, `${p}: canonical is its own address`);
    const title = B.htmlToText(pick(html[p], /<title>([\s\S]*?)<\/title>/) || '');
    assert.ok(title.length > 10 && title.length < 60, `${p}: title "${title}" is ${title.length} characters`);
    const desc = pick(html[p], /<meta name="description" content="([^"]*)"/) || '';
    assert.ok(desc.length > 50 && desc.length < 155, `${p}: description is ${desc.length} characters`);
    assert.equal((html[p].match(/<h1[\s>]/g) || []).length, 1, `${p}: one h1`);
  }
  const titles = indexable.map((p) => pick(html[p], /<title>([\s\S]*?)<\/title>/));
  assert.equal(new Set(titles).size, titles.length, 'no two pages share a title');
});

test('every page has the shared head: its own security policy, the social card, the skip link and one main', () => {
  for (const p of PAGES) {
    assert.match(html[p], /<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src [^;]+; style-src 'self';/, `${p}: CSP`);
    assert.match(html[p], /<meta property="og:image" content="https:\/\/meetbell\.accessisight\.com\/img\/og[\w-]*\.jpg" \/>/, `${p}: og:image on the home domain`);
    assert.match(html[p], /<meta name="twitter:card" content="summary_large_image" \/>/, `${p}: twitter card`);
    assert.match(html[p], /<a class="skip" href="(https:\/\/meetbell\.accessisight\.com\/)?#main">/, `${p}: skip link`);
    assert.equal((html[p].match(/<main id="main"/g) || []).length, 1, `${p}: one main#main`);
    assert.doesNotMatch(html[p], /\sstyle="/, `${p}: no inline style (the CSP allows none)`);
    const og = pick(html[p], /<meta property="og:url" content="([^"]+)"/);
    if (indexable.includes(p)) assert.equal(og, pick(html[p], /<link rel="canonical" href="([^"]+)"/), `${p}: og:url is the canonical`);
  }
});

test('the social pictures named are real 1200 x 630 JPEGs', () => {
  const used = new Set(PAGES.map((p) => pick(html[p], /<meta property="og:image" content="https:\/\/meetbell\.accessisight\.com\/([^"]+)"/)));
  for (const f of used) {
    const buf = fs.readFileSync(path.join(ROOT, f));
    assert.equal(buf.readUInt16BE(0), 0xffd8, `${f} is a JPEG`);
    let i = 2;
    let size = null;
    while (i < buf.length) {
      const marker = buf.readUInt16BE(i);
      const len = buf.readUInt16BE(i + 2);
      if (marker >= 0xffc0 && marker <= 0xffc2) {
        size = [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
        break;
      }
      i += 2 + len;
    }
    assert.deepEqual(size, [1200, 630], `${f} is 1200 x 630`);
  }
});

test('JSON-LD parses on every page; the home names the app, its publisher (Meetbell, an organization), its maker and the site, and claims no rating', () => {
  for (const p of PAGES) {
    for (const m of html[p].matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      assert.doesNotThrow(() => JSON.parse(m[1]), `${p}: JSON-LD parses`);
    }
  }
  const blocks = [...html['index.html'].matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  const app = blocks.find((b) => b['@type'] === 'SoftwareApplication');
  const maker = `${CONFIG.siteUrl}about.html#abhishek`;
  assert.ok(app && blocks.some((b) => b['@type'] === 'Person' && b['@id'] === maker) && blocks.some((b) => b['@type'] === 'WebSite'), 'the app, its maker (a person, as both stores name him) and the site');
  const org = blocks.find((b) => b['@type'] === 'Organization');
  assert.ok(org, 'an Organization block');
  assert.equal(org['@id'], `${CONFIG.siteUrl}#org`);
  assert.equal(org.name, 'Meetbell');
  assert.equal(org.description, CONFIG.sentence, 'the one canonical sentence');
  assert.deepEqual(org.sameAs, [...Object.values(CONFIG.profiles), CONFIG.msStoreUrl, CONFIG.macStoreUrl], "the brand's own profiles and both stores");
  assert.ok(org.sameAs.every((u) => !/alternativeto|saashub|producthunt/i.test(u)), 'no directory listing');
  assert.equal(org.founder['@id'], maker);
  assert.ok(fs.existsSync(path.join(ROOT, org.logo.url.replace(CONFIG.siteUrl, ''))), 'the logo is a file of the site');
  assert.equal(app.publisher['@id'], org['@id'], 'the app is published by Meetbell, the organization');
  assert.equal(app.author['@id'], maker, 'and made by a person');
  assert.equal(blocks.find((b) => b['@type'] === 'WebSite').publisher['@id'], org['@id']);
  assert.equal(app.alternateName, 'Meetbell: Meeting Reminders', "the stores' own name, not a third one");
  assert.equal(app.description, CONFIG.sentence);
  for (const p of indexable) {
    for (const m of html[p].matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      const b = JSON.parse(m[1]);
      if (b['@type'] === 'Article') assert.equal(b.publisher['@id'], org['@id'], `${p}: the article's publisher is Meetbell`);
    }
  }
  assert.equal(app.offers.price, '0');
  assert.match(app.operatingSystem, /Windows/);
  assert.match(app.operatingSystem, /macOS/);
  assert.deepEqual(app.downloadUrl, [CONFIG.msStoreUrl, CONFIG.macStoreUrl]);
  assert.equal(app.inLanguage.length, 24);
  assert.equal(app.softwareVersion, B.winFacts(CONFIG).WIN_VERSION);
  for (const p of PAGES) assert.doesNotMatch(html[p], /aggregateRating|ratingValue|reviewCount/, `${p}: no rating in the structured data`);
});

test('sitemap.xml lists exactly the indexable pages; robots.txt allows all and names it', () => {
  const locs = [...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).sort();
  const want = indexable.map((p) => (p === 'index.html' ? CONFIG.siteUrl : CONFIG.siteUrl + p)).sort();
  assert.deepEqual(locs, want);
  assert.ok(!locs.some((l) => l.includes('404')), 'the 404 page is not listed');
  const robots = read('robots.txt');
  assert.match(robots, /^User-agent: \*\nAllow: \/\n/);
  assert.match(robots, /Sitemap: https:\/\/meetbell\.accessisight\.com\/sitemap\.xml/);
  assert.doesNotMatch(robots, /Disallow: \/\s*$/m);
});

test("sitemap lastmod is each page's own date (from _src/lastmod.json), shown in its dateline; not one date for all", () => {
  const record = JSON.parse(fs.readFileSync(path.join(ROOT, '_src', 'lastmod.json'), 'utf8'));
  const xml = read('sitemap.xml');
  const dates = {};
  for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod>/g)) dates[m[1].replace(CONFIG.siteUrl, '') || 'index.html'] = m[2];
  assert.deepEqual(Object.keys(dates).sort(), indexable.slice().sort());
  const today = new Date(Date.now() + 14 * 3600e3).toISOString().slice(0, 10);
  for (const p of indexable) {
    assert.equal(dates[p], record[p].date, `${p}: lastmod is its recorded date`);
    assert.ok(dates[p] <= today, `${p}: ${dates[p]} is not in the future`);
    const shown = pick(html[p], /<p class="dateline">[\s\S]*?<time datetime="(\d{4}-\d{2}-\d{2})"/);
    if (shown) assert.equal(shown, dates[p], `${p}: its dateline shows the same date`);
  }
  assert.ok(new Set(Object.values(dates)).size >= 2, 'the pages do not all share one date');
  const newest = Object.values(dates).sort().pop();
  assert.ok(html['index.html'].includes(`site updated <time datetime="${newest > CONFIG.updated ? newest : CONFIG.updated}">`), "the footer's date is the newest page's, or config.updated");
});

test('llms.txt lists every indexable page and the key facts; llms-full.txt carries their text', () => {
  const llms = read('llms.txt');
  for (const p of indexable) assert.ok(llms.includes(`](${p === 'index.html' ? CONFIG.siteUrl : CONFIG.siteUrl + p})`), `llms.txt lists ${p}`);
  assert.ok(llms.startsWith(`# Meetbell\n\n> ${CONFIG.sentence} `), 'llms.txt opens with the one canonical sentence');
  assert.ok(llms.includes(CONFIG.msStoreUrl) && llms.includes(CONFIG.macStoreUrl) && llms.includes(CONFIG.winget));
  const full = read('llms-full.txt');
  for (const p of indexable) assert.ok(full.includes(`Address: ${p === 'index.html' ? CONFIG.siteUrl : CONFIG.siteUrl + p}`), `llms-full.txt has ${p}`);
  // the hero's demo card is decoration: an AI reader would quote a 4:30 PM "Design review" as a fact about Meetbell
  assert.doesNotMatch(full, /^(Starting (in \d+ minutes?|now)|Teams meeting · \d{1,2}:\d\d [AP]M|Join now ?Snooze.*|Running late\?)$/m, 'no line of the demo card');
  const home = full.slice(full.indexOf(`Address: ${CONFIG.siteUrl}\n`));
  assert.match(home, /^Address: \S+\n\nMeetbell is a free meeting reminder/, "the home's text starts with its lead");
});

test('the 404 page is never indexed and its links work from any depth', () => {
  const h = html['404.html'];
  assert.match(h, /<meta name="robots" content="noindex" \/>/);
  assert.doesNotMatch(h, /rel="canonical"/);
  for (const m of h.matchAll(/(?:href|src)="([^"#][^"]*)"/g)) assert.match(m[1], /^(https:|mailto:)/, `404: ${m[1]} is a full address`);
});

test('every internal link and #anchor resolves; links to other sites are https and open safely', () => {
  const broken = [];
  for (const p of PAGES) {
    for (const m of html[p].matchAll(/(href|src|srcset)="([^"]+)"/g)) {
      const vals = m[1] === 'srcset' ? m[2].split(',').map((c) => c.trim().split(/\s+/)[0]) : [m[2]];
      for (let v of vals) {
        if (/^mailto:/.test(v)) continue;
        if (v.startsWith(CONFIG.siteUrl)) v = v.slice(CONFIG.siteUrl.length) || './';
        if (/^https?:/.test(v)) {
          if (!/^https:/.test(v)) broken.push(`${p} → ${v} (not https)`);
          continue;
        }
        const [file, anchor] = v.split('#');
        const target = file === '' ? p : file === './' ? 'index.html' : file;
        if (!fs.existsSync(path.join(ROOT, target))) broken.push(`${p} → ${v}`);
        else if (anchor && target.endsWith('.html') && !new RegExp(`id="${anchor}"`).test(html[target])) broken.push(`${p} → ${v} (no #${anchor})`);
      }
    }
    for (const a of html[p].matchAll(/<a [^>]*href="https:\/\/(?!meetbell\.accessisight\.com)[^"]+"[^>]*>/g)) {
      if (/<link /.test(a[0])) continue;
      assert.match(a[0], /rel="[^"]*noopener/, `${p}: ${a[0]} has rel=noopener`);
    }
  }
  assert.deepEqual(broken, []);
});

test('every picture has its width, height and a text alternative (empty only when decorative)', () => {
  for (const p of PAGES) {
    for (const m of html[p].matchAll(/<img [^>]*>/g)) {
      assert.match(m[0], /\swidth="\d+"/, `${p}: ${m[0]} has a width`);
      assert.match(m[0], /\sheight="\d+"/, `${p}: ${m[0]} has a height`);
      assert.match(m[0], /\salt="[^"]*"/, `${p}: ${m[0]} has alt`);
    }
  }
});

test('the stylesheets: no fixed background (it repaints on every scroll on phones), and one file a page: the home its own', () => {
  for (const f of ['style.css', 'home.css']) assert.doesNotMatch(read(f), /background-attachment:\s*fixed/, f);
  for (const p of PAGES) {
    // (the home's no-script stylesheet is inside <noscript>: a visitor with script never loads it)
    const sheets = [...html[p].replace(/<noscript>[\s\S]*?<\/noscript>/g, '').matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(sheets.map((h) => h.replace(CONFIG.siteUrl, '')), [p === 'index.html' ? 'home.css' : 'style.css'], `${p}: one stylesheet`);
  }
  assert.deepEqual(PAGES.filter((p) => /<noscript>/.test(html[p])), ['index.html'], 'only the home has a no-script stylesheet');
  assert.doesNotMatch(read('style.css'), /sky-hero|\.rcard|\.rig\b/, "the home's flight is in home.css only, so no other page carries it");
  // the home's first paint waits for home.css: it is published from _src/home.css without its comments (a third of
  // its bytes), so the only comment left is the line that says where its source is
  assert.deepEqual(CONFIG.styles, ['home.css', 'home-nojs.css']);
  assert.deepEqual(read('home.css').match(/\/\*[\s\S]*?\*\//g), ['/* Built by _tools/build-site.js from _src/home.css, its comments left out: edit that, not this file. */']);
  assert.ok(fs.statSync(path.join(ROOT, 'home.css')).size < 0.8 * fs.statSync(path.join(ROOT, '_src', 'home.css')).size);
});

test('the IndexNow key is one file at the root whose content is its own name, and no page or sitemap lists it', () => {
  const keys = fs.readdirSync(ROOT).filter((f) => /^[a-f0-9]{32}\.txt$/.test(f));
  assert.equal(keys.length, 1);
  assert.equal(read(keys[0]).trim(), keys[0].replace('.txt', ''));
  assert.ok(!read('sitemap.xml').includes(keys[0]));
});

// Other products, the domain of their own page (the only source a claim about them may have).
const OTHERS = {
  'In Your Face': 'inyourface.app',
  'Ahem!': 'ahemapp.com',
  'NextUp Alert': 'nextupalert.com',
  'Meeting Ringer': 'meetingringer-site.pages.dev',
  MeetingBar: 'github.com/leits/MeetingBar',
  Dato: 'sindresorhus.com/dato',
  QuakPit: 'quakpit.app',
  Slapss: 'apps.apple.com/app/id6767488326',
  Aligrio: 'time-blind-web.pages.dev',
  // its Microsoft Store page could not be read on 23 Nov 2026; its AlternativeTo listing is cited and named as such
  'Meeting On Time': 'apps.microsoft.com/detail/9NB6F9CQ10R8'
};

test('a page that describes another product links that product\'s own page as its source and says when it was checked', () => {
  for (const p of indexable) {
    const main = pick(html[p], /<main[^>]*>([\s\S]*?)<\/main>/) || '';
    // A link to one of our own pages is not a claim (that page has the sources), so its text is left out.
    const said = main.replace(/<a href="[a-z0-9-]+\.html(#[^"]*)?"[^>]*>[\s\S]*?<\/a>/g, '');
    const named = Object.keys(OTHERS).filter((n) => said.includes(n));
    if (!named.length) continue;
    const sources = pick(main, /<h2 id="sources">Sources<\/h2>([\s\S]*?)(?:<h2|$)/);
    assert.ok(sources, `${p} names ${named.join(', ')} and needs a Sources section`);
    assert.ok(sources.includes(`<time datetime="${B.checkedFor(CONFIG, p)}">`), `${p}: the sources say when they were checked`);
    for (const n of named) assert.ok(sources.includes(`https://${OTHERS[n]}`) || sources.includes(`https://www.${OTHERS[n]}`), `${p}: ${n}'s own page is a source`);
  }
});

test('the content pages: the nav offers Features, Guides, FAQ and Download; the guides hub links every guide and comparison', () => {
  for (const p of ['features.html', 'download.html', 'faq.html', 'guides.html', 'changelog.html', 'about.html']) assert.ok(PAGES.includes(p), `${p} exists`);
  assert.match(html['index.html'], /<nav class="site-nav" aria-label="Site"><a href="features.html">Features<\/a><a href="guides.html"[^>]*>Guides<\/a><a href="faq.html">FAQ<\/a><a href="download.html">Download<\/a><\/nav>/);
  const hub = html['guides.html'];
  for (const p of indexable.filter((f) => /^(guide-|best-|compare-|meetingbar-|outlook-|new-outlook-|full-screen-|google-|never-|adhd-|meetbell-vs-)/.test(f))) {
    assert.ok(hub.includes(`href="${p}"`), `guides.html links ${p}`);
  }
});

test('every article page has a visible breadcrumb and dateline, article data, and links on to at least two other pages', () => {
  for (const p of indexable.filter((f) => /<p class="dateline">/.test(html[f]))) {
    assert.match(html[p], /<nav class="crumbs" aria-label="Breadcrumb">/, `${p}: breadcrumb`);
    assert.match(html[p], /"@type": "BreadcrumbList"/, `${p}: breadcrumb data`);
    assert.match(html[p], /"@type": "Article"/, `${p}: article data`);
    const main = pick(html[p], /<main[^>]*>([\s\S]*?)<\/main>/);
    const links = new Set([...main.matchAll(/href="([a-z0-9-]+\.html)/g)].map((m) => m[1]).filter((f) => f !== p));
    assert.ok(links.size >= 2, `${p} links on to ${links.size} other page(s)`);
  }
});

test('the questions page carries FAQPage data that parses and lists exactly the questions and answers it shows', () => {
  const faq = html['faq.html'];
  const blocks = [...faq.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  const data = blocks.find((b) => b['@type'] === 'FAQPage');
  assert.ok(data, 'a FAQPage block');
  assert.equal(data.url, `${CONFIG.siteUrl}faq.html`);
  const shown = [...faq.matchAll(/<details class="qa"[^>]*>\s*<summary>([\s\S]*?)<\/summary>\s*<div>([\s\S]*?)<\/div>\s*<\/details>/g)].map((m) => [B.htmlToText(m[1]), B.htmlToText(m[2])]);
  assert.ok(shown.length >= 15, `${shown.length} questions on the page`);
  assert.deepEqual(data.mainEntity.map((q) => [q.name, q.acceptedAnswer.text]), shown, 'the same questions, in order, with their visible answers');
  for (const q of data.mainEntity) assert.ok(q.name.endsWith('?') && q.acceptedAnswer.text.length > 20, q.name);
  assert.ok(!/%[A-Z_]+%/.test(JSON.stringify(data)), 'no token left');
  assert.equal(indexable.filter((p) => /"@type": "FAQPage"/.test(html[p])).join(), 'faq.html', 'only the questions page says it is one');
});

test('the facts the site states match its config: both stores, versions, the winget line, free', () => {
  const home = html['index.html'];
  assert.ok(home.includes(`href="${MS_LINK}"`) && home.includes(`href="${CONFIG.macStoreUrl}"`), 'the home links both stores');
  const dl = html['download.html'];
  for (const s of [MS_LINK, CONFIG.macStoreUrl, B.winFacts(CONFIG).WIN_VERSION, B.macFacts(CONFIG).MAC_VERSION]) assert.ok(dl.includes(s), `download.html says ${s}`);
  assert.ok(B.htmlToText(dl).includes(CONFIG.winget), 'download.html shows the winget line');
  assert.doesNotMatch(dl, /\.exe"/, 'no installer file is linked (the stores sign and update it)');
});

test('the home hero: Meetbell first in the h1, the painted sky preloaded, one deferred same-origin script, nothing third-party', () => {
  const home = html['index.html'];
  assert.match(B.htmlToText(pick(home, /<h1[^>]*>([\s\S]*?)<\/h1>/)), /^Meetbell\b/);
  for (const [img, media] of [['img/sky/golden-d.webp', '(min-width: 760px)'], ['img/sky/golden-p.webp', '(max-width: 759px)']]) {
    assert.ok(home.includes(`<link rel="preload" as="image" href="${img}" media="${media}" fetchpriority="high" />`), `preloads ${img}`);
    assert.ok(fs.existsSync(path.join(ROOT, img)));
  }
  const scripts = [...home.matchAll(/<script(?![^>]*application\/ld\+json)([^>]*)>([\s\S]*?)<\/script>/g)].map((m) => m[1] + (m[2] ? ' inline' : ''));
  // the one-line Mac check in the head (WEB-7: a class before the first paint, allowed by its hash), and one tiny
  // same-origin script
  assert.deepEqual(scripts, [' inline', ' src="js/boot.js" defer'], 'the Mac check and one tiny same-origin script');
  const inline = pick(home, /<script>([\s\S]*?)<\/script>/);
  assert.ok(inline.length < 400 && !/fetch|XMLHttpRequest|src|import/.test(inline), 'the inline one only sets a class');
  const boot = fs.readFileSync(path.join(ROOT, 'js', 'boot.js'), 'utf8');
  assert.ok(boot.length < 1500, 'boot.js stays tiny');
  assert.ok(boot.includes("addEventListener('load'"), 'the live sky is fetched only after the page has loaded, so it never competes with the first paint');
  assert.ok(boot.includes('js/live-sky.js'));
  assert.ok(boot.includes('js/home.js'), "the flight's script comes after load too");
  assert.doesNotMatch(home, /<img[^>]+whole\.webp/, 'the clouds are CSS pictures, fetched after the stylesheet, not with it');
  assert.match(home, /script-src 'sha256-[A-Za-z0-9+/=]+' 'self';/);
  for (const p of PAGES.filter((f) => !['index.html', 'approved.html'].includes(f))) assert.match(html[p], /script-src 'none';/, `${p} runs no script`);
  for (const p of PAGES) assert.doesNotMatch(html[p], /fonts\.googleapis|fonts\.gstatic|<link[^>]+href="https?:\/\/(?!meetbell\.accessisight\.com)[^"]*"[^>]*rel="(stylesheet|preload)"/, `${p} loads nothing from another site`);
  const gz = require('zlib').gzipSync(fs.readFileSync(path.join(ROOT, 'js', 'live-sky.js'))).length;
  assert.ok(gz < 30 * 1024, `the live sky is ${Math.round(gz / 1024)} KB gzipped`);
});

test('approved.html on the home domain is never indexed (a searcher must not land on "your IT approved Meetbell")', () => {
  assert.match(html['approved.html'], /<meta name="robots" content="noindex" \/>/);
  assert.ok(!read('sitemap.xml').includes('approved.html'));
  assert.ok(!read('llms.txt').includes('approved.html'));
});

// (meetingbar-for-windows.html too: it says "Also on the Mac", so a sentence without its platform reads as a Mac claim;
// festivals.html and the changelog cover both platforms the same way)
test('the home, features, FAQ, About, the MeetingBar, festivals and changelog pages say which platform notices calls and presentations (a Mac cannot)', () => {
  for (const p of ['index.html', 'features.html', 'faq.html', 'about.html', 'meetingbar-for-windows.html', 'festivals.html', 'changelog.html']) {
    const text = B.htmlToText(pick(html[p], /<main[^>]*>([\s\S]*?)<\/main>/));
    for (const m of text.matchAll(/[^.?!]*(on a call|presenting)[^.?!]*[.?!]/gi)) {
      if (m[0].endsWith('?')) continue; // a question's heading; its answer names the platform
      assert.match(m[0], /Windows|Mac|menu bar|I'm presenting|tray/, `${p}: "${m[0].trim()}" names the platform`);
    }
  }
  // the tray's menu is the menu bar's on a Mac: an answer that sends a visitor to the tray says so
  const addAnswer = B.htmlToText(pick(html['faq.html'], /<summary>Can I get reminders for meetings that aren't in a calendar\?<\/summary>([\s\S]*?)<\/details>/) || '');
  assert.match(addAnswer, /tray \(the menu bar on a Mac\)/, "the FAQ's Add a reminder answer names the Mac's menu bar");
});

// The ADHD page weighs Windows and Mac apps (Ahem!, Aligrio, In Your Face): its title doesn't call it a Windows page.
test('the ADHD page\'s title names no single platform', () => {
  const title = pick(html['adhd-meeting-reminders.html'], /<title>([^<]*)<\/title>/);
  assert.doesNotMatch(title, /\((Windows|Mac)\)/);
  assert.match(B.htmlToText(html['adhd-meeting-reminders.html']), /Aligrio/);
});

// The plane and its card do cover part of the screen; what they never do is take the clicks (the overlay is
// click-through everywhere but the card). No page says it doesn't cover your work.
test('no page says the plane flies over your work without covering it', () => {
  for (const p of PAGES) assert.doesNotMatch(B.htmlToText(html[p]), /without covering (it|your work|anything)/i, p);
  assert.doesNotMatch(read('llms-full.txt'), /without covering (it|your work|anything)/i);
});

test('the home ends with a way to get Meetbell, and the download page shows both store buttons before its details', () => {
  const main = pick(html['index.html'], /<main[^>]*>([\s\S]*?)<\/main>/);
  const last = main.slice(main.lastIndexOf('<section'));
  assert.ok(last.includes(`href="${MS_LINK}"`) && last.includes(`href="${CONFIG.macStoreUrl}"`), 'the last section offers both stores');
  const dl = pick(html['download.html'], /<main[^>]*>([\s\S]*?)<\/main>/);
  const firstDl = dl.indexOf('<dl');
  assert.ok(dl.indexOf(`href="${MS_LINK}"`) < firstDl && dl.indexOf(`href="${CONFIG.macStoreUrl}"`) < firstDl, 'both store buttons come before the details');
});

test('the hero paints cheaply: one baked plane picture to start, no filter or blend layer, the bob and the world only after load', () => {
  assert.doesNotMatch(read('style.css'), /mix-blend-mode|filter:/, 'no blend mode or filter on the other pages');
  const css = read('home.css');
  assert.doesNotMatch(css, /mix-blend-mode/, 'no blend mode on the home');
  assert.doesNotMatch(css, /filter:/, 'no filter on the home, not even a backdrop blur behind the signs (a render pass of the moving world for each, every frame)');
  assert.doesNotMatch(css, /^\s*\.rig \.bob \{[^}]*animation/m, 'the bob never runs during the first paint');
  assert.match(css, /\.ready \.rig \.bob\.moving \{ animation: bob/);
  assert.match(css, /\.ready \.cl\.hero-cloud, \.ready \.cl\.hero-far \{ background-image: url\(img\/sky\/golden-whole\.webp\)/);
  // (one exception: from 18 to 26 December the first plane is the Christmas one from the first paint, WEB-17, in place of
  // the golden plane, never beside it)
  for (const m of css.matchAll(/^([^{}@]*)\{[^}]*url\(img\/(?:world|sky\/(?!golden-[dp]\.webp))/gm)) if (m[1].trim() !== '.xmas .rig .plane.p-golden') assert.match(m[1], /\.ready|\.art|reduced/, `${m[1].trim()}: the world's pictures come only after load`);
  assert.ok(read('js/home.js').includes("classList.add('ready')"), 'home.js marks the page ready once it has loaded');
  const pose = pick(html['index.html'], /<div class="pose">([\s\S]*?)<i class="beam">/);
  const pics = [...pose.matchAll(/<img [^>]*>/g)].map((m) => m[0]);
  assert.ok(pics.length >= 2 && pics.every((p) => /class="plane /.test(p)), 'the pose is a stack of plane pictures');
  assert.match(pics[0], /\ssrc="img\/sky\/plane-golden-725\.webp"[^>]*fetchpriority="high"/, 'the first is the golden plane, fetched first');
  for (const p of pics.slice(1)) assert.doesNotMatch(p, /\s(src|srcset)=/, 'the others have no source until the page has loaded');
  for (const sky of ['golden', 'day', 'night', 'golden-gearup', 'day-gearup', 'dusk-gearup', 'night-gearup']) for (const w of [725, 1360]) assert.ok(fs.existsSync(path.join(ROOT, 'img', 'sky', `plane-${sky}-${w}.webp`)), `plane-${sky}-${w}.webp`);
});

test("each store's version is one switch (winNext.live, macNext.live): until the store publishes it, the site names its live version and says the next is coming; flipped, every page names the new one and its features", () => {
  const os = require('os');
  const mac = B.macFacts(CONFIG);
  const win = B.winFacts(CONFIG);
  const soon = CONFIG.macNext && !CONFIG.macNext.live;
  const winSoon = CONFIG.winNext && !CONFIG.winNext.live;
  const text = (f) => B.htmlToText(read(f));
  assert.ok(text('download.html').includes(`version ${mac.MAC_VERSION}${soon ? `; ${CONFIG.macNext.version} is coming soon` : ''})`));
  assert.ok(text('download.html').includes(`version ${win.WIN_VERSION}${winSoon ? `; ${CONFIG.winNext.version} is coming soon` : ''})`));
  assert.ok(text('index.html').includes(`Windows ${win.WIN_VERSION}${winSoon ? ` (${CONFIG.winNext.version} coming soon)` : ''} · Mac ${mac.MAC_VERSION}${soon ? ` (${CONFIG.macNext.version} coming soon)` : ''} · site updated`), 'the footer');
  assert.ok(read('llms.txt').includes(`(version ${mac.MAC_VERSION}${soon ? `; ${CONFIG.macNext.version} is coming soon` : ''})`));
  assert.ok(html['changelog.html'].includes(`id="v${win.WIN_VERSION.replace(/\./g, '-')}"`), 'the changelog has the Windows version');
  // (a version "coming soon": another product's own words, such as QuakPit's Windows build, are not the switch's)
  if (!soon && !winSoon) for (const p of PAGES) assert.doesNotMatch(html[p], /\d+\.\d+\.\d+ (is )?coming soon/i, `${p}: no version "coming soon" while the switches are on`);
  for (const p of PAGES) assert.doesNotMatch(html[p], /<!--\/?(mac-)?(next|now)-->/, `${p}: no release block left in the page`);
  // Both positions of the switches in scratch builds, whatever the config says today.
  const build = (live) => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'mb-switch-'));
    try {
      B.buildSite({ config: { ...CONFIG, winVersion: '1.1.4', winNext: { version: '1.2.0', live }, macVersion: '9.9.8', macNext: { version: '9.9.9', live } }, outDir: out });
      return Object.fromEntries(fs.readdirSync(out).filter((n) => /\.(html|txt)$/.test(n)).map((n) => [n, fs.readFileSync(path.join(out, n), 'utf8')]));
    } finally {
      fs.rmSync(out, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  };
  const off = build(false);
  assert.ok(B.htmlToText(off['download.html']).includes('(version 9.9.8; 9.9.9 is coming soon)'));
  assert.ok(B.htmlToText(off['download.html']).includes('(version 1.1.4; 1.2.0 is coming soon)'));
  assert.ok(B.htmlToText(off['faq.html']).includes('Windows 1.1.4 (1.2.0 coming soon) · Mac 9.9.8 (9.9.9 coming soon) · site updated'), 'the footer, off');
  assert.ok(!off['changelog.html'].includes('id="v1-2-0"') && !off['features.html'].includes('id="never-miss"'), "off: no 1.2.0 entry or feature yet");
  assert.ok(B.htmlToText(off['features.html']).includes('Meetbell 1.1.4 recognizes 24 other services'), 'off: the services of the live version');
  assert.match(B.htmlToText(off['meeting-reminder-app-mac.html']), /It doesn't take over the whole screen/);
  const on = build(true);
  for (const [f, t] of Object.entries(on)) assert.doesNotMatch(t, /\d+\.\d+\.\d+ (is )?coming soon/i, `${f}: no version "coming soon" once it is live`);
  assert.ok(on['download.html'].includes('(version 9.9.9)') && on['download.html'].includes('(version 1.2.0)'));
  assert.ok(B.htmlToText(on['faq.html']).includes('Windows 1.2.0 · Mac 9.9.9 · site updated'), 'the footer, on');
  assert.ok(on['changelog.html'].includes('id="v1-2-0"') && on['changelog.html'].includes('id="v1-1-4"'), 'on: the 1.2.0 entry above 1.1.4');
  assert.ok(on['features.html'].includes('id="never-miss"'), 'on: never-miss mode on the features page');
  assert.ok(B.htmlToText(on['features.html']).includes('Meetbell 1.2.0 recognizes 33 other services'), 'on: the services of 1.2.0');
  assert.match(B.htmlToText(on['index.html']), /Never miss a meeting/);
  assert.match(B.htmlToText(on['meeting-reminder-app-mac.html']), /Return joins/);
  for (const [f, t] of Object.entries(on)) assert.doesNotMatch(t, /whole screen: the plane|Fly where you like/, `${f}: the words of 1.1.4 are gone`);
  // SW2-2: F1-F6 ship in 1.2.0, named by the app's own labels (en.json settings.skipWords, pass.earlier,
  // settings.leaveMinutes, card.copyId / copyCode, settings.keys.showPass; Gong in platforms.js)
  const F = ['Skip meetings with these words in the title', 'Remind me 10 min earlier', 'Time to leave for in-person meetings', 'Copy meeting ID', 'Copy meeting code', "Show today's boarding pass", 'Gong links join too'];
  for (const p of ['changelog.html', 'features.html']) {
    for (const words of F) {
      assert.ok(B.htmlToText(on[p]).includes(words), `on: ${p} names "${words}"`);
      assert.ok(!B.htmlToText(off[p]).includes(words), `off: ${p} doesn't name "${words}" yet`);
    }
    // SITE-WORDS round 3: Teams links carry an ID only in their short /meet/<id> form (meetingid.js TEAMS_PATH), and the
    // skip words say what the app's hint says (en.json settings.skipWordsHint)
    assert.match(B.htmlToText(on[p]), /Copy meeting ID \(Zoom, and Teams' short \/meet\/ links\)/, `on: ${p} says which Teams links carry an ID`);
    assert.ok(B.htmlToText(on[p]).includes('VIP meetings and reminders you add always fly'), `on: ${p} words the skip rule as the app does`);
    assert.doesNotMatch(B.htmlToText(on[p]), /never a VIP meeting or a reminder you added/, `on: ${p}`);
  }
  // The vs pages' "You want to be stopped" choice says Meetbell can stop you too once never-miss mode ships (opt-in)
  for (const p of ['meetbell-vs-ahem.html', 'meetbell-vs-in-your-face.html']) {
    const stopped = (h) => B.htmlToText(pick(h, /(<li><strong>You want to be stopped[\s\S]*?<\/li>)/) || '');
    assert.match(stopped(on[p]), /\(Meetbell's last call can dim the screen too, if you turn on "Never miss a meeting"\)\.$/, `on: ${p}`);
    assert.doesNotMatch(stopped(off[p]), /Never miss/, `off: ${p}`);
    assert.ok(stopped(off[p]).length > 20, `off: ${p} still has the choice`);
  }
  // "Your timing" is about when a plane comes: Features lists it with "When", not under Less noise
  const section = (h, id) => h.slice(h.indexOf(`<h2 id="${id}">`), h.indexOf('<h2', h.indexOf(`<h2 id="${id}">`) + 4));
  assert.ok(section(on['features.html'], 'reminder').includes('Your timing:'), 'on: Your timing sits in "A plane before every meeting"');
  assert.ok(!section(on['features.html'], 'noise').includes('Your timing:'), 'on: not under Less noise');
});

test("every link a visitor clicks to Meetbell's Microsoft Store page carries the site's campaign ID; the Mac's link and the data stay plain", () => {
  assert.equal(MS_LINK, `${CONFIG.msStoreUrl}?cid=site`);
  const id = CONFIG.msStoreUrl.split('/').pop();
  let links = 0;
  for (const p of PAGES) {
    for (const m of html[p].matchAll(/<a [^>]*href="(https:\/\/apps\.microsoft\.com\/detail\/[^"]+)"/g)) {
      if (!m[1].includes(id)) continue;
      links++;
      assert.equal(m[1], MS_LINK, `${p}: ${m[1]} carries ?cid=site`);
    }
    for (const m of html[p].matchAll(/href="(https:\/\/apps\.apple\.com\/[^"]+)"/g)) assert.doesNotMatch(m[1], /[?&](ct|pt|cid)=/, `${p}: the Mac App Store link is plain`);
  }
  assert.ok(links >= 5, `${links} links to the Microsoft Store`);
  const app = [...html['index.html'].matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])).find((b) => b['@type'] === 'SoftwareApplication');
  assert.ok(!JSON.stringify(app).includes('cid='), 'the structured data names the plain store page');
  assert.ok(!read('llms.txt').includes('cid='), 'llms.txt names the plain store page (an AI answer is not a click on the site)');
});

test('fix guides follow the template: a 40-60 word short answer under the h1, the fixes first, Meetbell only in the last section, sources dated', () => {
  const guides = indexable.filter((p) => /<p class="lead">\s*<strong>Short answer:<\/strong>/.test(html[p]));
  for (const p of ['outlook-reminders-not-showing.html', 'new-outlook-reminders-not-working.html', 'outlook-reminders-not-showing-mac.html']) assert.ok(guides.includes(p), `${p} is a fix guide`);
  for (const p of guides) {
    const main = pick(html[p], /<main[^>]*>([\s\S]*?)<\/main>/);
    const short = B.htmlToText(pick(main, /<p class="lead">([\s\S]*?)<\/p>/)).replace(/^Short answer:\s*/, '');
    const words = short.split(/\s+/).length;
    assert.ok(words >= 40 && words <= 60, `${p}: the short answer is ${words} words`);
    const h2s = [...main.matchAll(/<h2 id="([^"]+)">([\s\S]*?)<\/h2>/g)].map((m) => [m[1], B.htmlToText(m[2])]);
    const last = h2s.filter(([id]) => id !== 'sources').pop();
    assert.match(last[1], /^(Still |If (it|banners) still )/, `${p}: the last section before the sources is the "if it still ..." one: ${last[1]}`);
    const before = main.slice(0, main.indexOf(`id="${last[0]}"`));
    assert.doesNotMatch(B.htmlToText(before.replace(/<p class="dateline">[\s\S]*?<\/p>/, '')), /Meetbell/, `${p}: Meetbell appears only in the last section`);
    assert.match(pick(main, /<h2 id="sources">Sources<\/h2>([\s\S]*)$/), /checked on <time datetime="\d{4}-\d{2}-\d{2}">/i, `${p}: its sources say when they were checked`);
  }
});

test('no page says what Meetbell must never claim (SEO-STRATEGY §2 "Never say")', () => {
  const NEVER = [/no IT approval/i, /without (IT|admin(istrator)?) approval/i, /bypass(es|ing)? (IT|your IT|admin)/i, /\bthe (only|first) (plane|meeting reminder|reminder app)/i, /impossible to miss/i, /Mac (detects|notices|sees|knows about) (your )?calls/i];
  for (const p of PAGES) {
    const text = B.htmlToText(pick(html[p], /<main[^>]*>([\s\S]*?)<\/main>/) || '');
    for (const re of NEVER) assert.doesNotMatch(text, re, `${p}: ${re}`);
  }
  for (const re of NEVER) assert.doesNotMatch(read('llms.txt'), re, `llms.txt: ${re}`);
});

test('the Windows and Mac landings: the canonical sentence, the store, a six-row "what it reads" table, what it does not do, one app entity', () => {
  const home = [...html['index.html'].matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])).find((b) => b['@type'] === 'SoftwareApplication');
  for (const [p, os, store, version] of [
    ['meeting-reminder-app-windows.html', /Windows 10.*Windows 11/, CONFIG.msStoreUrl, B.winFacts(CONFIG).WIN_VERSION],
    ['meeting-reminder-app-mac.html', /macOS 13/, CONFIG.macStoreUrl, B.macFacts(CONFIG).MAC_VERSION]
  ]) {
    const h = html[p];
    const main = pick(h, /<main[^>]*>([\s\S]*?)<\/main>/);
    assert.ok(B.htmlToText(pick(main, /<p class="lead">([\s\S]*?)<\/p>/)).startsWith(CONFIG.sentence), `${p}: opens with the canonical sentence`);
    const app = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])).find((b) => b['@type'] === 'SoftwareApplication');
    assert.equal(app['@id'], home['@id'], `${p}: the same app as the home`);
    assert.match(app.operatingSystem, os);
    assert.equal(app.downloadUrl, store);
    assert.equal(app.softwareVersion, version);
    assert.equal(app.offers.price, '0');
    assert.equal(app.publisher['@id'], `${CONFIG.siteUrl}#org`);
    const reads = pick(main, /<h2 id="reads">[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/);
    // (the new Outlook's own window is a seventh row on Windows once the Store has 1.2.0)
    const rows = p.includes('windows') && B.releaseFlags(CONFIG).win ? 7 : 6;
    assert.equal((reads.match(/<tr>/g) || []).length, rows, `${p}: ${rows} calendars in "what it reads"`);
    assert.match(main, /<h2 id="not">What it doesn't do/, `${p}: what it does not do`);
    for (const other of ['index.html', 'download.html']) assert.ok(html[other].includes(`href="${p}"`), `${other} links ${p}`);
    assert.ok(pick(html['faq.html'], /<footer>([\s\S]*?)<\/footer>/).includes(`href="${p}"`), `the footer links ${p}`);
  }
  const win = html['meeting-reminder-app-windows.html'];
  assert.ok(win.includes(`href="${MS_LINK}"`) && B.htmlToText(win).includes(CONFIG.winget), 'Windows: the Store (with the campaign ID) and winget');
  assert.ok(html['meeting-reminder-app-mac.html'].includes(`href="${CONFIG.macStoreUrl}"`), 'Mac: the Mac App Store');
});

test('the Mac landing never says a Mac notices calls: every sentence about a call is a "doesn\'t" (or the final call)', () => {
  const text = B.htmlToText(pick(html['meeting-reminder-app-mac.html'], /<main[^>]*>([\s\S]*?)<\/main>/));
  const sentences = [...text.matchAll(/[^.?!:]*\bcalls?\b[^.?!]*[.?!]/gi)].map((m) => m[0].trim()).filter((s) => !/final call/i.test(s));
  assert.ok(sentences.length >= 1);
  for (const s of sentences) assert.match(s, /doesn't|can't|never|not /, `"${s}"`);
  assert.doesNotMatch(text, /hidden from screen shares|microphone|camera/i, 'no screen-share or microphone claim for the Mac');
});

test('the roundup: the disclosure comes first, every row is dated the day its page was read, other apps get their wins, and it links the landings and comparisons', () => {
  const p = 'best-meeting-reminder-apps.html';
  const main = pick(html[p], /<main[^>]*>([\s\S]*?)<\/main>/);
  const disclosure = main.indexOf('I make Meetbell');
  const leadEnd = main.indexOf('</p>', main.indexOf('<p class="lead">'));
  assert.ok(disclosure > 0 && disclosure < leadEnd && disclosure < main.indexOf('<h2'), 'the disclosure in the lead (its last words), before the first section');
  const rows = [...pick(main, /<h2 id="table">[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/).matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((m) => m[1]);
  assert.ok(rows.length >= 10, `${rows.length} apps`);
  // a row re-read on a later day than the rest carries its own app's date (config.rivals.<id>.checked)
  const own = (r) => Object.values(CONFIG.rivals).find((c) => B.htmlToText(r).startsWith(c.name) && c.checked > B.checkedFor(CONFIG, p));
  for (const r of rows) assert.ok(r.includes(`<td data-th="Checked"><time datetime="${own(r) ? own(r).checked : B.checkedFor(CONFIG, p)}">`), `every row is dated: ${B.htmlToText(r).slice(0, 40)}`);
  assert.match(main, /<h2 id="where-others-win">/, 'where other apps do better');
  for (const w of ['whole screen', 'iPhone', 'open', 'ratings', 'Linux']) assert.ok(B.htmlToText(pick(main, /<h2 id="where-others-win">[\s\S]*?<ul>([\s\S]*?)<\/ul>/)).includes(w), `others win on: ${w}`);
  for (const link of ['meeting-reminder-app-windows.html', 'meeting-reminder-app-mac.html', 'meetingbar-for-windows.html', 'full-screen-meeting-reminder-windows.html']) assert.ok(main.includes(`href="${link}"`), `links ${link}`);
  for (const back of ['meetingbar-for-windows.html', 'full-screen-meeting-reminder-windows.html', 'guides.html']) assert.ok(html[back].includes(`href="${p}"`), `${back} links the roundup`);
  assert.doesNotMatch(B.htmlToText(main), /only (app|one) (that|to) read/i, 'never "the only app that reads classic Outlook"');
});

test('a Mac and screen shares: every page says it in the one wording from the config, and none promises the planes are hidden there', () => {
  const pages = ['index.html', 'faq.html', 'features.html', 'meeting-reminder-app-mac.html'];
  for (const p of pages) assert.ok(B.htmlToText(html[p]).includes(B.htmlToText(CONFIG.macShare)), `${p}: says ${CONFIG.macShare}`);
  assert.ok(read('llms.txt').includes(CONFIG.macShare), 'llms.txt');
  const PROMISE = /(On a Mac|a Mac)[^.]*(hidden from (screen )?shares|stays out of screen shares|out of screen shares)/i;
  for (const p of PAGES) assert.doesNotMatch(B.htmlToText(pick(html[p], /<main[^>]*>([\s\S]*?)<\/main>/) || ''), PROMISE, `${p}: no Mac screen-share promise`);
  assert.doesNotMatch(read('llms.txt'), PROMISE);
});

// Windows keeps a window out of captures only from Windows 10 version 2004 (the app's logic/capture.js); the FAQ said
// so and the home's own share answer didn't.
test('every "Will people see it when I share my screen?" answer names the Windows version it needs', () => {
  for (const p of ['index.html', 'faq.html']) {
    const answer = B.htmlToText(pick(html[p], /<summary>Will people see (?:it|the plane) when I share my screen\?<\/summary>([\s\S]*?)<\/details>/) || '');
    assert.match(answer, /Windows 10 version 2004 or later; on older versions the card says only "Meeting"/, p);
  }
});

test("the IT page offers the policy templates it names, and its table lists exactly the ADMX's policies", () => {
  const h = html['for-it.html'];
  const files = ['policy/Meetbell.admx', 'policy/en-US/Meetbell.adml', 'policy/mac/Meetbell.mobileconfig'];
  for (const f of files) {
    assert.ok(h.includes(`href="${f}" download`), `for-it.html links ${f}`);
    assert.ok(fs.statSync(path.join(ROOT, f)).size > 500, `${f} is there`);
  }
  const admx = read('policy/Meetbell.admx');
  const inAdmx = [...admx.matchAll(/<policy [^>]*name="([A-Za-z]+)"/g)].map((m) => m[1]).sort();
  const section = h.slice(h.indexOf('id="policy"'));
  const onPage = [...section.matchAll(/<th scope="row" data-th="Policy"><code>([A-Za-z]+)<\/code><\/th>/g)].map((m) => m[1]).sort();
  assert.ok(inAdmx.length >= 10, `${inAdmx.length} policies in the ADMX`);
  assert.deepEqual(onPage, inAdmx);
  const mobile = read('policy/mac/Meetbell.mobileconfig');
  for (const n of inAdmx) assert.ok(mobile.includes(`<key>${n}</key>`), `the Mac profile has ${n}`);
  for (const p of ['changelog.html', 'meeting-reminder-app-windows.html']) assert.ok(html[p].includes('href="for-it.html#policy"'), `${p} points IT at the templates`);
});

test("every count of Meetbell's languages, festivals and meeting services comes from the config", () => {
  const want = { languages: String(CONFIG.languages.length), festivals: B.siteVars(CONFIG).FESTIVALS, services: B.siteVars(CONFIG).SERVICES };
  // a sentence about another product keeps that product's own numbers ("17 languages" is Ahem!'s)
  const OTHER = /Ahem|In Your Face|MeetingBar|QuakPit|Meeting Ringer|Dato|Slapss|Aligrio|Meeting On Time|NextUp|Fantastical|Calendly|Zoom's|Outlook's|Teams'/i;
  // each paragraph, list item, cell or line on its own: a section about another app says so in its own words
  const blocks = (h) => h.split(/<\/(?:p|li|td|dd|h[1-6]|summary)>/).map((b) => B.htmlToText(b));
  const texts = Object.fromEntries([...indexable.map((p) => [p, blocks(pick(html[p], /<main[^>]*>([\s\S]*?)<\/main>/) || '')]), ['llms.txt', read('llms.txt').split(/\n/)]]);
  // (llms-full.txt is these pages' own text)
  let seen = 0;
  for (const [f, list] of Object.entries(texts)) {
    for (const sentence of list) {
      if (OTHER.test(sentence)) continue;
      // on a page that compares apps, a block that doesn't name Meetbell is about one of the others
      if (/^(best-|full-screen-|meetingbar-|adhd-|compare-|meetbell-vs-)/.test(f) && !/Meetbell/.test(sentence)) continue;
      for (const m of sentence.matchAll(/\b(\d+)(?:,| other)? (languages|festivals)\b|\b(\d+) (?:other (?:meeting )?services|others \()/g)) {
        const kind = m[2] || 'services';
        seen++;
        assert.equal(m[1] || m[3], want[kind], `${f}: "${m[0]}" in "${sentence.slice(0, 120)}"`);
      }
    }
  }
  assert.ok(seen >= 15, `${seen} counts checked`);
});

// SW2-1: the app's 1.2.0 build added Gong (app/backend/logic/platforms.js, the `other` group's names: 33 since d47d96a),
// and the site still said 32. When the app's list changes, change services["1.2.0"] and this count together.
test('1.2.0 recognizes the 33 other services of the app\'s platforms.js, Gong among them', () => {
  const list = CONFIG.services['1.2.0'];
  assert.equal(list.length, 33);
  assert.equal(new Set(list).size, list.length, 'each name once');
  for (const n of ['Gong', 'BigBlueButton', 'Lifesize', 'GoTo Meeting']) assert.ok(list.includes(n), n);
  for (const n of CONFIG.services['1.1.4'] || []) assert.ok(list.includes(n), `${n}: 1.2.0 still knows what 1.1.4 knew`);
});

test('the privacy line ("no account, no ads") is said once a page at most, and no page calls itself honest', () => {
  for (const p of indexable) {
    const main = pick(html[p], /<main[^>]*>([\s\S]*?)<\/main>/) || '';
    const lines = main.split(/<\/(?:p|li|td|dd|h[1-6]|summary)>/).map((b) => B.htmlToText(b)).filter((t) => /no account/i.test(t) && /no ads/i.test(t));
    assert.ok(lines.length <= 1, `${p}: ${lines.length} privacy lines: ${lines.join(' | ')}`);
    assert.doesNotMatch(B.htmlToText(html[p]), /\ban honest (table|roundup)\b/i, `${p}: says what it is, not that it is honest`);
  }
});

test("other apps' facts come from the one rivals list: each table row says its price, platforms and calendars, dated the day its page was read, and links that page", () => {
  const rivals = CONFIG.rivals;
  assert.ok(Object.keys(rivals).length >= 10, 'every app the comparisons name');
  const pages = ['best-meeting-reminder-apps.html', 'full-screen-meeting-reminder-windows.html', 'meetingbar-for-windows.html', 'adhd-meeting-reminders.html', 'meetbell-vs-ahem.html', 'meetbell-vs-in-your-face.html'];
  let cells = 0;
  for (const p of pages) {
    const main = pick(html[p], /<main[^>]*>([\s\S]*?)<\/main>/);
    for (const [id, r] of Object.entries(rivals)) {
      const head = `<tr><th scope="row" data-th="App">${r.name}</th>`;
      if (!main.includes(`<strong>${r.name}</strong>`) && !main.includes(head)) continue;
      const site = new URL(r.source);
      assert.ok(main.includes(`href="${r.source}"`) || main.includes(`href="${site.origin}/`), `${p}: links ${r.name}'s own page, ${r.source}`);
      const at = main.indexOf(head);
      if (at < 0) continue;
      const row = main.slice(at, main.indexOf('</tr>', at));
      for (const [th, f] of [['Price', 'price'], ['Platforms', 'platforms'], ['Calendars', 'calendars']]) {
        const from = row.indexOf(`<td data-th="${th}">`);
        if (from < 0) continue;
        const cell = row.slice(from, row.indexOf('</td>', from));
        cells++;
        assert.equal(B.htmlToText(cell), r[f], `${p}: ${r.name}'s ${f} is the list's (${id})`);
      }
      const checked = (row.match(/<td data-th="Checked"><time datetime="([^"]+)"/) || [])[1];
      if (checked) assert.equal(checked, r.checked, `${p}: ${r.name}'s row is dated the day its page was read`);
    }
  }
  assert.ok(cells >= 40, `${cells} cells from the list`);
});

test('every content page ends with a next step: a pair of buttons after its text', () => {
  for (const p of indexable.filter((f) => !['index.html', 'download.html'].includes(f))) {
    const main = pick(html[p], /<main[^>]*>([\s\S]*?)<\/main>/);
    const last = Math.max(main.lastIndexOf('<div class="cta">'), main.lastIndexOf('<div class="cta has-send">'));
    assert.ok(last > 0 && !/<h2[\s>]/.test(main.slice(last)), `${p}: ends with its buttons`);
  }
  assert.doesNotMatch(B.htmlToText(html['accessibility.html']), /The pages need no script/, 'the home page has a script');
});

// The owner's SEO list (GAP 3.3, 6 Dec 2026): the answer first, ending with the disclosure; then the callout and the
// line that says which question the page answers and links the others, before the first section (GAP 9 added the two
// vs pages).
test('the six comparison pages: the answer first (ending "(I make Meetbell…)"), then the question line linking the other five; the app data names its version', () => {
  const pages = ['best-meeting-reminder-apps.html', 'full-screen-meeting-reminder-windows.html', 'meetingbar-for-windows.html', 'compare-windows-notifications.html', 'meetbell-vs-ahem.html', 'meetbell-vs-in-your-face.html'];
  for (const p of pages) {
    const main = pick(html[p], /<main[^>]*>([\s\S]*?)<\/main>/);
    const top = main.slice(main.indexOf('</h1>'), main.indexOf('<h2'));
    const first = pick(top, /(<p(?! class="dateline")[^>]*>[\s\S]*?<\/p>)/);
    assert.ok(first.startsWith('<p class="lead">'), `${p}: the lead comes first`);
    assert.match(B.htmlToText(first), /\(I make Meetbell[^)]*\.\)$/, `${p}: the lead ends with the disclosure`);
    const question = pick(top, /<p class="muted small">(The question here:[\s\S]*?)<\/p>/);
    assert.match(B.htmlToText(question || ''), /^The question here: .+\? The other comparisons: /, `${p}: the question line before the first section`);
    // (MeetingBar's read "What does MeetingBar's job on Windows…": a possessive where the verb should be)
    assert.doesNotMatch(B.htmlToText(question), /^The question here: What does [\w!]+'s /, `${p}: the question reads as one`);
    for (const o of pages.filter((x) => x !== p)) assert.ok(question.includes(`href="${o}"`), `${p} links ${o} there`);
  }
  const app = [...html['index.html'].matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])).find((b) => b['@type'] === 'SoftwareApplication');
  assert.equal(app.softwareVersion, B.winFacts(CONFIG).WIN_VERSION);
  assert.equal(app.featureList.some((f) => /Never miss a meeting/.test(f)), B.releaseFlags(CONFIG).win, 'never-miss mode in the feature list once 1.2.0 is out');
});

// The app's smart size (app/backend/logic/smart.js decideSize) puts the busy rule (a call, presenting, a full-screen app,
// the I'm presenting switch) before the final-call and VIP rules: on a call even the final call comes small. A page may
// say a final call or a VIP meeting comes big only for the other times (SW-1).
const BUSY = /on a call|\bcalls\b|presenting|presentations?/i;
const busyBigClaims = (text) => {
  const sentences = [...text.matchAll(/[^.?!]*[.?!]/g)].map((m) => m[0].trim());
  // a sentence about the final call or VIP coming big, in or right after one about calls or presenting
  return sentences.filter((s, i) => /final call|VIP/i.test(s) && /\bbig\b/i.test(s) && (BUSY.test(s) || BUSY.test(sentences[i - 1] || '')))
    .filter((s) => !/otherwise|other times|rest of the time|outside calls|even for the final call/i.test(s));
};
test('no page says a final call or a VIP meeting still comes big on a call or while presenting (the busy rule comes first)', () => {
  for (const p of PAGES) {
    const text = B.htmlToText(pick(html[p], /<main[^>]*>([\s\S]*?)<\/main>/) || '');
    assert.deepEqual(busyBigClaims(text), [], p);
  }
  for (const f of ['llms.txt', 'llms-full.txt']) assert.deepEqual(busyBigClaims(read(f)), [], f);
  assert.equal(busyBigClaims('On Windows, when you are on a call, it comes small. A final call or a VIP meeting still flies big.').length, 1, 'the check itself');
});

// Once 1.2.0 is live, "Never miss a meeting" (opt-in) takes the keyboard for its big card: no page may still say it never
// does, and the FAQ answers "Can it take over my screen?" (SW-5).
test('switched to 1.2.0, no page says the plane never takes the keyboard without naming never-miss mode, and the FAQ asks about taking over the screen', () => {
  const os = require('os');
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'mb-keys-'));
  try {
    B.buildSite({ config: { ...CONFIG, winNext: { version: '1.2.0', live: true }, macNext: { version: '1.2.0', live: true } }, outDir: out });
    for (const n of fs.readdirSync(out).filter((x) => x.endsWith('.html'))) {
      const text = B.htmlToText(fs.readFileSync(path.join(out, n), 'utf8'));
      for (const m of text.matchAll(/[^.?!]*never takes (your|the) keyboard[^.?!]*[.?!]/gi)) assert.match(m[0], /Never miss a meeting/, `${n}: "${m[0].trim()}"`);
    }
    assert.match(fs.readFileSync(path.join(out, 'faq.html'), 'utf8'), /"name": ?"Can it take over my screen\?"/, 'the FAQPage data has the question');
    // its answer says what a Mac does too (en.json settings.neverMissHintMac: Return joins, a locked screen, focus time)
    const answer = B.htmlToText(pick(fs.readFileSync(path.join(out, 'faq.html'), 'utf8'), /<summary>Can it take over my screen\?<\/summary>([\s\S]*?)<\/details>/));
    assert.match(answer, /On Windows it never comes[^.]*\. On a Mac, Return joins; it never comes on a locked screen or in Meetbell's focus time/);
  } finally {
    fs.rmSync(out, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

// Only the biggest days have their own livery (the app's themes.js `livery`: nine festivals, seven designs); the others
// keep the service's plane with their own tag, animation and sound (SW-3).
test('no page says every festival has its own plane: the liveries are for the biggest days, as festivals.html lists them', () => {
  const all = (p) => B.htmlToText(html[p]);
  for (const p of PAGES) assert.doesNotMatch(all(p), /festivals,? (each )?with (their|its) own (planes?|livery|liveries)|dresses up with its own livery/i, p);
  for (const f of ['llms.txt', 'llms-full.txt']) assert.doesNotMatch(read(f), /festivals,? (each )?with (their|its) own (planes?|livery|liveries)/i, f);
  const list = pick(html['festivals.html'], /<h2 id="liveries">[\s\S]*?<ul>([\s\S]*?)<\/ul>/);
  assert.equal((list.match(/<li>/g) || []).length, 7, 'seven livery designs');
  assert.equal((list.match(/ and (Independence Day|Eid al-Adha)/g) || []).length, 2, 'nine days: two designs fly on two days each');
});

// The app warns that Microsoft 365 work accounts in the Calendar app may have stopped updating (en.json
// accounts.mac.ews: Exchange Web Services switched off); the Mac page's row must not promise them (SW-4).
test("the Mac page's \"Calendars on this Mac\" row says a Microsoft 365 work account there may have stopped updating", () => {
  const row = pick(html['meeting-reminder-app-mac.html'], /(<tr><th scope="row"[^>]*>Calendars on this Mac<\/th>[\s\S]*?<\/tr>)/);
  assert.match(B.htmlToText(row), /Microsoft 365 work account[^.]*may have stopped updating[\s\S]*Microsoft sign-in/);
});

// Other apps' long facts ("Free; Pro $4.99 once") belong in table
// cells; running text takes the short forms (priceShort, platformsShort, calendarsShort), so no sentence gets double
// brackets or a run-on (SW-6).
test("rival facts in running text use their short forms: no long value with a semicolon outside a table cell, no nested brackets", () => {
  const SRC = path.join(ROOT, '_src');
  const long = [];
  for (const [id, r] of Object.entries(CONFIG.rivals)) {
    for (const f of ['price', 'platforms', 'calendars']) if (/;/.test(r[f] || '')) long.push(`%RIVAL_${id.toUpperCase()}_${f.toUpperCase()}%`);
  }
  assert.ok(long.length >= 3, 'the check has long values to look for');
  for (const p of fs.readdirSync(SRC).filter((f) => f.endsWith('.html'))) {
    const src = fs.readFileSync(path.join(SRC, p), 'utf8').replace(/<td\b[^>]*>[\s\S]*?<\/td>/g, '');
    for (const tok of long) assert.ok(!src.includes(tok), `${p}: ${tok} outside a table cell`);
  }
  // (a quoted label such as Windows' "Outlook (new)" may nest; the pages that describe other apps never do)
  for (const p of Object.keys(CONFIG.competitorsCheckedOn)) {
    const main = pick(html[p], /<main[^>]*>([\s\S]*?)<\/main>/) || '';
    for (const m of main.matchAll(/<(p|li|td)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
      const t = B.htmlToText(m[2]);
      assert.doesNotMatch(t, /\([^)]*\(|\)\s*\(/, `${p}: "${t.slice(0, 120)}"`);
    }
  }
});

// An admin who approves the app also deploys it, and a MicrosoftClientId set without the right registration breaks
// sign-in (the app's docs/IT.md, sign-in/providers.js: http://localhost) (SW-8).
test('the IT page says how to deploy (Intune, winget, no admin rights or ports) and what MicrosoftClientId needs', () => {
  const text = B.htmlToText(pick(html['for-it.html'], /<h2 id="deploy">([\s\S]*?)<h2/));
  for (const s of ['Microsoft Store app (new)', '9P13SJFZP6DD', CONFIG.winget, 'no administrator rights', 'no network ports']) assert.ok(text.includes(s), s);
  const row = B.htmlToText(pick(html['for-it.html'], /(<tr><th scope="row" data-th="Policy"><code>MicrosoftClientId[\s\S]*?<\/tr>)/));
  for (const s of ['Calendars.Read', 'offline_access', 'Mobile and desktop', 'http://localhost']) assert.ok(row.includes(s), s);
});

// One voice: American spelling, as the app's store words (voice rule 6). A short list of the British forms that crept in.
test('the pages spell the American way (organization, recognize, color, favorite, license, canceled)', () => {
  const BRITISH = /\b(organis(e|es|ed|ing|ation|ations)|recognis(e|es|ed|ing)|colour[\w-]*|favourite|licences?|cancelled|cancelling|minimised|greyed)\b/i;
  for (const p of PAGES) {
    const m = B.htmlToText(html[p]).match(BRITISH);
    assert.equal(m && m[0], null, `${p}: "${m && m[0]}"`);
  }
  for (const f of ['llms.txt', 'llms-full.txt']) assert.doesNotMatch(read(f), BRITISH, f);
});

// Voice rule 7 (no "can't miss" promises), and the comparisons' year from one setting (config.compareYear) (P3).
test('no page promises a reminder "you can\'t miss"; the comparisons name the year from the config', () => {
  for (const p of PAGES) assert.doesNotMatch(B.htmlToText(html[p]), /can[’']t miss|cannot miss/i, p);
  for (const p of ['best-meeting-reminder-apps.html', 'full-screen-meeting-reminder-windows.html', 'meetingbar-for-windows.html']) {
    assert.ok(pick(html[p], /<title>([^<]*)<\/title>/).includes(`(${CONFIG.compareYear})`), p);
  }
  assert.ok(pick(html['best-meeting-reminder-apps.html'], /<h1>([^<]*)<\/h1>/).endsWith(`in ${CONFIG.compareYear}`));
});

// GAP 4.1: a big picture allowed in results for every page that may be indexed; a noindex page keeps its own meta alone.
test('every built page has exactly one robots meta: max-image-preview:large, or its own noindex', () => {
  for (const p of PAGES) {
    const metas = [...html[p].matchAll(/<meta name="robots" content="([^"]*)"/g)].map((m) => m[1]);
    assert.equal(metas.length, 1, p);
    assert.ok(metas[0] === 'max-image-preview:large' || /noindex/.test(metas[0]), `${p}: ${metas[0]}`);
  }
});

// GAP 4.2: the Article data carries its sharing picture, and og:type says "article" exactly on the pages with Article
// data, with the same two dates.
test('Article data has a 1200 px picture; og:type is "article" exactly where there is Article data, with its dates', () => {
  let articles = 0;
  for (const p of PAGES) {
    const blocks = [...html[p].matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    const article = blocks.find((b) => b['@type'] === 'Article');
    assert.equal(pick(html[p], /<meta property="og:type" content="([^"]*)"/), article ? 'article' : 'website', p);
    if (!article) continue;
    articles++;
    assert.ok(article.image && article.image.width >= 1200 && fs.existsSync(path.join(ROOT, article.image.url.slice(CONFIG.siteUrl.length))), `${p}: the image is real and wide`);
    assert.equal(pick(html[p], /<meta property="article:published_time" content="([^"]*)"/), article.datePublished, p);
    assert.equal(pick(html[p], /<meta property="article:modified_time" content="([^"]*)"/), article.dateModified, p);
  }
  assert.ok(articles >= 10, `${articles} article pages`);
});

// SW3-1: an Article keeps the day it first went live (its source's own meta), never its last edit's; the pages already
// live keep the day they first appeared on the published site (git log origin/main --diff-filter=A).
const FIRST_LIVE = {
  'accessibility.html': '2026-11-08', 'adhd-meeting-reminders.html': '2026-11-08', 'compare-windows-notifications.html': '2026-11-08',
  'full-screen-meeting-reminder-windows.html': '2026-11-08', 'google-calendar-reminders-windows.html': '2026-11-08',
  'guide-caldav-calendars.html': '2026-11-08', 'guide-icloud-calendar-windows.html': '2026-11-08',
  'guide-teams-meeting-reminder.html': '2026-11-08', 'meetingbar-for-windows.html': '2026-11-08',
  'never-miss-a-zoom-meeting.html': '2026-11-08', 'outlook-reminders-not-showing.html': '2026-11-08',
  'best-meeting-reminder-apps.html': '2026-11-23', 'new-outlook-reminders-not-working.html': '2026-11-23'
};
test('every Article is dated by its own first-published meta, never after its dateline; live pages keep their first day', () => {
  let n = 0;
  for (const p of PAGES) {
    const blocks = [...html[p].matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    const article = blocks.find((b) => b['@type'] === 'Article');
    if (!article) continue;
    n++;
    const src = fs.readFileSync(path.join(ROOT, '_src', p), 'utf8');
    const meta = pick(src, /<meta name="article:published" content="(\d{4}-\d{2}-\d{2})"/);
    assert.ok(meta, `${p}: _src/${p} has its own <meta name="article:published">`);
    assert.equal(article.datePublished, meta, `${p}: datePublished is its source's meta`);
    assert.ok(article.datePublished <= article.dateModified, `${p}: published ${article.datePublished} after modified ${article.dateModified}`);
    if (FIRST_LIVE[p]) assert.equal(article.datePublished, FIRST_LIVE[p], `${p}: first live on ${FIRST_LIVE[p]}`);
  }
  for (const p of Object.keys(FIRST_LIVE)) assert.ok(PAGES.includes(p), `${p} is still published`);
  assert.ok(n >= 16, `${n} article pages`);
});

// GAP 3.3: every article answers under its h1 in a quotable 40-55 words, the owner's range (round 3 found three at
// 58-62: the lead as a whole, "Short answer:" included, stays within 55; the answer itself is 40 at least).
test('every article page opens with one answer of 40-55 words in its first p.lead', () => {
  let n = 0;
  for (const p of PAGES) {
    if (!/"@type": "Article"/.test(html[p])) continue;
    n++;
    const whole = B.htmlToText(pick(pick(html[p], /<main[^>]*>([\s\S]*?)<\/main>/), /<p class="lead">([\s\S]*?)<\/p>/) || '');
    const count = (t) => t.split(/\s+/).filter(Boolean).length;
    assert.ok(count(whole) <= 55, `${p}: the lead is ${count(whole)} words`);
    assert.ok(count(whole.replace(/^Short answer:\s*/, '')) >= 40, `${p}: the answer is ${count(whole.replace(/^Short answer:\s*/, ''))} words`);
  }
  assert.ok(n >= 10);
});

// GAP 3.1: the searched words plus one true hook (free, no tab, one-click Join), each under 60 characters.
test('the four retitled pages carry the owner\'s titles, and og:title follows', () => {
  const want = {
    'index.html': 'Meetbell: free meeting reminder app for Windows and Mac',
    'meeting-reminder-app-windows.html': 'Free meeting reminder app for Windows 10 and 11 · Meetbell',
    'google-calendar-reminders-windows.html': 'Google Calendar reminders on Windows without a browser tab',
    'guide-teams-meeting-reminder.html': 'Teams meeting reminder on Windows: free, one-click Join'
  };
  for (const [p, t] of Object.entries(want)) {
    assert.equal(B.htmlToText(pick(html[p], /<title>([\s\S]*?)<\/title>/)), t, p);
    assert.equal(B.htmlToText(pick(html[p], /<meta property="og:title" content="([^"]*)"/)), t, `${p}: og:title`);
  }
});

// GAP 6: the policy covers the website too, and what it says is true of every page.
test('the privacy policy says what this website collects, and no page loads anything that would make it untrue', () => {
  const sec = pick(html['privacy.html'], /<h2 id="website">This website<\/h2>\s*<p>([\s\S]*?)<\/p>/);
  assert.ok(sec, 'privacy.html has a "This website" section');
  assert.match(sec, /no cookies, no analytics and no scripts from other sites/);
  assert.match(sec, /GitHub Pages, which logs each visitor's IP address for security/);
  assert.match(sec, /href="https:\/\/docs\.github\.com\/en\/site-policy\/privacy-policies\/github-general-privacy-statement"/);
  for (const p of PAGES) {
    assert.doesNotMatch(html[p], /<script[^>]*\ssrc="(https?:)?\/\//, `${p}: a script from another site`);
    assert.doesNotMatch(html[p], /<iframe\b/, `${p}: an embedded page`);
    assert.doesNotMatch(html[p], /document\.cookie|googletagmanager|google-analytics|gtag\(/, `${p}: cookies or analytics`);
  }
});

// GAP 6.3: Search Console found the ADHD page but didn't index it; a strong page links to it in its body, not only the footer.
test('the features page links to the ADHD page from its main text', () => {
  const main = pick(html['features.html'], /<main[^>]*>([\s\S]*?)<\/main>/);
  assert.match(main, /<p>[^<]*<a href="adhd-meeting-reminders\.html">Meeting reminders for ADHD and time blindness<\/a>/);
});

// GAP 9 (7.2): one page per rival, answering "X vs Meetbell" only: the rival's wins first, then Meetbell's, then one
// table (price, platforms, calendars, how it reminds, privacy), Sources from its own pages, read on the page's date.
test('the vs pages: the rival\'s wins first, one table with privacy, both in llms.txt and the guides hub', () => {
  for (const [p, id] of [['meetbell-vs-ahem.html', 'ahem'], ['meetbell-vs-in-your-face.html', 'inyourface']]) {
    const r = CONFIG.rivals[id];
    const main = pick(html[p], /<main[^>]*>([\s\S]*?)<\/main>/);
    const heads = [...main.matchAll(/<h2 id="([\w-]+)">([^<]*)<\/h2>/g)].map((m) => m[2].replace(/&amp;/g, '&'));
    assert.deepEqual(heads.slice(0, 3), [`Where ${r.name} is better`, 'Where Meetbell is better', 'At a glance'], p);
    assert.equal(heads[heads.length - 1], 'Sources', p);
    const head = pick(main, /<h2 id="table">[\s\S]*?<thead>([\s\S]*?)<\/thead>/);
    for (const th of ['How it reminds you', 'Price', 'Platforms', 'Calendars', 'Privacy']) assert.ok(head.includes(`<th>${th}</th>`), `${p}: ${th}`);
    const rows = [...pick(main, /<tbody>([\s\S]*?)<\/tbody>/).matchAll(/<th scope="row" data-th="App">([^<]*)<\/th>/g)].map((m) => m[1]);
    assert.deepEqual(rows, ['Meetbell', r.name], `${p}: Meetbell and ${r.name} only`);
    assert.ok(B.checkedFor(CONFIG, p) >= r.checked, `${p}: read again for this page, on or after the list's ${r.checked}`);
    assert.ok(read('llms.txt').includes(`${CONFIG.siteUrl}${p}`), `llms.txt lists ${p}`);
    assert.ok(read('sitemap.xml').includes(`${CONFIG.siteUrl}${p}`), `sitemap lists ${p}`);
    const words = B.htmlToText(pick(main, /<p class="lead">([\s\S]*?)<\/p>/)).split(/\s+/).length;
    assert.ok(words <= 55, `${p}: ${words} words in the lead`);
    // a fact from a store listing has that listing in Sources, or says whose page it read it on; one source a line
    // (the sources' own list, never the side card's or the CTA's store links; the article's paragraphs and list items,
    // never the side card's, the CTA's or the table's)
    const sources = pick(main, /<h2 id="sources">Sources<\/h2>[\s\S]*?(<ul class="sources">[\s\S]*?<\/ul>)/);
    const article = main.slice(0, main.indexOf('<h2 id="sources">')).replace(/<aside[\s\S]*?<\/aside>|<table[\s\S]*?<\/table>/g, '');
    const body = (article.match(/<(p|li)(?: class="lead")?>[\s\S]*?<\/\1>/g) || []).map((b) => B.htmlToText(b).replace(/Ahem!/g, 'Ahem')).join('\n');
    assert.ok(body.length > 500 && !/Send the link/.test(body), `${p}: the article's own words`);
    for (const [store, host] of [['Mac App Store', 'apps.apple.com'], ['Microsoft Store', 'apps.microsoft.com']]) {
      for (const m of body.matchAll(new RegExp(`[^.?!]*${store}[^.?!]*[.?!]`, 'g'))) {
        if (/Meetbell/.test(m[0])) continue;
        assert.ok(sources.includes(`href="https://${host}/`) || /\bpage says\b/.test(m[0]), `${p}: "${m[0].trim()}" names its source`);
      }
    }
    for (const li of sources.match(/<li>[\s\S]*?<\/li>/g) || []) assert.doesNotMatch(B.htmlToText(li), /;/, `${p}: one source a line: ${B.htmlToText(li)}`);
  }
});

// Item 3 (RESEARCH.md §1 idea 5): Outlook for Mac's reminders get their own fix guide, linked both ways with the
// Windows one; on a Mac Meetbell claims nothing about calls, and it doesn't read Outlook for Mac itself.
test('the Outlook for Mac guide: linked both ways with the Windows guide, no call claim, says what Meetbell reads on a Mac', () => {
  const p = 'outlook-reminders-not-showing-mac.html';
  assert.ok(html['outlook-reminders-not-showing.html'].includes(`href="${p}"`));
  assert.ok(html[p].includes('href="outlook-reminders-not-showing.html"'));
  const text = B.htmlToText(pick(html[p], /<main[^>]*>([\s\S]*?)<\/main>/));
  assert.doesNotMatch(text, /\bcalls?\b|presenting|microphone|camera/i);
  assert.match(text, /doesn't read Outlook for Mac itself/);
});

test('no page, llms.txt or llms-full.txt sells classic Outlook as the way round IT ("no approval", "without approval")', () => {
  const bad = /no approval|without (IT )?approval|hasn't approved|IT must approve/i;
  const files = [...PAGES, 'llms.txt', 'llms-full.txt'];
  for (const f of files) {
    const m = read(f).match(bad);
    assert.equal(m, null, `${f}: "${m && m[0]}"`);
  }
  for (const f of fs.readdirSync(path.join(ROOT, '_src')).filter((x) => x.endsWith('.html') || x.endsWith('.txt'))) {
    const m = fs.readFileSync(path.join(ROOT, '_src', f), 'utf8').match(bad);
    assert.equal(m, null, `_src/${f}: "${m && m[0]}"`);
  }
});

test('the privacy policy and the IT page: "Last updated" is the day their text last changed (the sitemap\'s lastmod)', () => {
  const lastmod = JSON.parse(fs.readFileSync(path.join(ROOT, '_src', 'lastmod.json'), 'utf8'));
  for (const p of ['privacy.html', 'for-it.html']) {
    const m = html[p].match(/Last updated: (\d{1,2}) (\w+) (\d{4})/);
    assert.ok(m, `${p}: has a Last updated line`);
    const iso = new Date(`${m[1]} ${m[2]} ${m[3]} UTC`).toISOString().slice(0, 10);
    assert.equal(iso, lastmod[p].date, `${p}: Last updated ${m[0]} vs lastmod ${lastmod[p].date}`);
  }
});

test('the privacy policy says the new Outlook\'s meetings are kept up to 14 days in the "Kept briefly" list too', () => {
  assert.match(html['privacy.html'], /for 24 hours at most \(those read from the new Outlook's window: up to 14 days\)/);
});

// E3-R2 (Fable gate, round 2): the app's PRIVACY.md and docs/IT.md say classic Outlook is read at start and how to stop
// it; the policy people read here said neither
test('the privacy policy says classic Outlook is read as soon as Meetbell starts, and how to stop that, in the calendar row', () => {
  const row = pick(html['privacy.html'], /<td data-th="Where it goes">([\s\S]*?)<\/td>/);
  assert.ok(row, 'privacy.html has the calendar events row');
  assert.match(row, /classic Outlook on this computer \(read as soon as Meetbell starts, if Outlook is set up there: press “Stop reading it” on its row in the Calendars window to end that\)/);
});

test('the IT page says classic Outlook is read as soon as Meetbell starts, and how a user stops it, as docs/IT.md does', () => {
  const sec = pick(html['for-it.html'], /<h2>Classic Outlook on the PC<\/h2>\s*<p>([\s\S]*?)<\/p>/);
  assert.ok(sec, 'for-it.html has its classic Outlook section');
  assert.match(sec.replace(/\s+/g, ' '), /It's read as soon as Meetbell starts, when Outlook is set up on the PC; a user can stop that with "Stop reading it" on its row in the Calendars window\./);
});

const crlfToLf = (text) => text.replace(/\r\n/g, '\n');

test('crlfToLf: only CRLF becomes LF, so different text still differs', () => {
  assert.equal(crlfToLf('a\r\nb\r\n'), 'a\nb\n');
  assert.equal(crlfToLf('a \r b\t\n'), 'a \r b\t\n');
  assert.notEqual(crlfToLf('a\r\nb'), crlfToLf('a\r\nc'));
});

test('L-8: the policy templates offered for download name the new Outlook\'s value (newoutlook) and are the same on both sites', () => {
  const GH = process.env.MEETBELL_SITE_GH || path.join(ROOT, '..', 'site-gh');
  for (const f of ['en-US/Meetbell.adml', 'mac/Meetbell.mobileconfig']) {
    assert.match(read(`policy/${f}`), /newoutlook/, `${f} names newoutlook`);
    if (fs.existsSync(path.join(GH, 'policy', f))) {
      // (the other site's Windows checkout has CRLF line endings; the text is what must match)
      assert.equal(crlfToLf(fs.readFileSync(path.join(GH, 'policy', f), 'utf8')), crlfToLf(fs.readFileSync(path.join(ROOT, 'policy', f), 'utf8')), `${f}: same on both sites`);
    }
  }
});

// Meeting Ringer's own page (read 25 Dec 2026) says it connects to Outlook / Microsoft 365; only iCloud is still coming
test('no comparison says Meeting Ringer lacks Outlook', () => {
  assert.match(CONFIG.rivals.meetingringer.calendars, /^Google Calendar, Outlook \/ Microsoft 365;/);
  for (const p of PAGES) assert.doesNotMatch(B.htmlToText(html[p]), /Outlook (and iCloud )?\(?"?in active development|Outlook and iCloud "in active/i, p);
});

test('robots.txt names the AI search crawlers and lets them in', () => {
  const robots = read('robots.txt');
  for (const a of ['GPTBot', 'OAI-SearchBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended']) assert.match(robots, new RegExp(`^User-agent: ${a}$`, 'm'), a);
});

test('every indexable page is linked from at least three other pages', () => {
  const inbound = Object.fromEntries(indexable.map((p) => [p, new Set()]));
  for (const from of PAGES) {
    for (const m of html[from].matchAll(/<a [^>]*href="([^"#?]+)/g)) {
      const to = m[1].replace(CONFIG.siteUrl, '').replace(/^\.\//, '') || 'index.html';
      if (to !== from && inbound[to]) inbound[to].add(from);
    }
  }
  const lonely = indexable.filter((p) => inbound[p].size < 3).map((p) => `${p} (${inbound[p].size})`);
  assert.deepEqual(lonely, []);
});

// The owner, 26 Dec 2026: nothing on the site about another company may be wrong or claim a tie. Star counts go stale in
// days, so none is printed; every fact comes from the app's own page or store listing; every such page says there is no
// tie and where to write about a mistake.
test('the pages about other apps: no star counts, no second-hand sources, no tie claimed, and a way to correct them', () => {
  const pages = Object.keys(CONFIG.competitorsCheckedOn);
  assert.equal(pages.length, 7);
  for (const r of Object.values(CONFIG.rivals)) assert.doesNotMatch(JSON.stringify(r), /alternativeto|g2\.com|capterra|\bstars?\b|\d+ ratings/i, r.name);
  for (const p of pages) {
    const main = pick(html[p], /<main[^>]*>([\s\S]*?)<\/main>/);
    const text = B.htmlToText(main);
    assert.doesNotMatch(text, /\d(\.\d)? stars|\d+ ratings|\d out of 5/i, `${p}: no star counts`);
    assert.doesNotMatch(main, /href="https:\/\/(www\.)?(alternativeto|g2|capterra)\./i, `${p}: the apps' own pages only`);
    assert.match(text, /Meetbell isn't connected with [^.]*(its maker|their makers)\./, `${p}: no tie`);
    assert.match(main, /wrong or out of date\? Write to <a href="mailto:/, `${p}: where to write`);
    assert.doesNotMatch(text, /\b(partner(s|ed|ship)?|endorsed|sponsored|official app of)\b/i, `${p}: no partnership words`);
  }
});
