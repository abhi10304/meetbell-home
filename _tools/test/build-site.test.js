// _tools/build-site.js writes the published pages at the repository root from _src/.
// What these pin, and why:
// - one address (siteUrl) feeds every canonical, og:url, sitemap, robots and llms line, so the home domain is
//   the only address search engines are told about;
// - the parts every page shares (head, header, footer, social tags, breadcrumb and article data) are made once,
//   from what the page itself shows, so structured data never says something the page doesn't;
// - the published files at the root are exactly what a fresh build writes (nobody edits them by hand).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const B = require('../build-site.js');

const tmpDirs = [];
test.after(() => {
  for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});
function tmp() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'meetbell-site-'));
  tmpDirs.push(d);
  return d;
}

const GOOD = {
  siteUrl: 'https://meetbell.accessisight.com/',
  msStoreUrl: 'https://apps.microsoft.com/detail/9P13SJFZP6DD',
  macStoreUrl: 'https://apps.apple.com/app/meetbell-meeting-reminders/id6820375345',
  winget: 'winget install 9P13SJFZP6DD -s msstore',
  winVersion: '1.1.2',
  macVersion: '1.1.1',
  updated: '2026-11-08',
  competitorsChecked: '2026-11-08',
  languages: ['en', 'hi'],
  festivals: 25,
  services: { '1.1.2': ['Jitsi', 'Whereby'], '1.2.0': ['Jitsi', 'Whereby', 'Lifesize'] },
  sentence: 'Meetbell is a free meeting reminder app for Windows and Mac: a plane flies across your screen.',
  macShare: "On a Mac, screenshots don't show the planes, but newer sharing apps do.",
  profiles: { linkedin: 'https://www.linkedin.com/company/1/', x: 'https://x.com/meetbell' }
};

test('checkConfig refuses an address that is not https, has no trailing slash or a query, and bad dates or versions', () => {
  assert.doesNotThrow(() => B.checkConfig(GOOD));
  const bad = (patch, re) => assert.throws(() => B.checkConfig({ ...GOOD, ...patch }), re);
  bad({ siteUrl: 'http://meetbell.accessisight.com/' }, /https/);
  bad({ siteUrl: 'https://meetbell.accessisight.com' }, /end with/);
  bad({ siteUrl: 'https://meetbell.accessisight.com/?a=1' }, /query/);
  bad({ siteUrl: 'not a url' }, /not an address/);
  bad({ msStoreUrl: 'http://apps.microsoft.com/x' }, /msStoreUrl/);
  bad({ updated: '8 Nov 2026' }, /updated/);
  bad({ competitorsChecked: '' }, /competitorsChecked/);
  bad({ winVersion: '1.1' }, /winVersion/);
  bad({ languages: [] }, /languages/);
  bad({ festivals: 0 }, /festivals/);
  bad({ services: {} }, /services/);
  bad({ services: { '1.1.2': [] } }, /services/);
  bad({ services: { '1.0.0': ['Jitsi'] } }, /no list for 1\.1\.2/);
  bad({ sentence: '' }, /sentence/);
  bad({ sentence: 'A free app.' }, /sentence/);
  bad({ profiles: {} }, /profiles/);
  bad({ macShare: undefined }, /macShare/);
  bad({ macShare: 'Hidden from shares.' }, /macShare/);
  bad({ macNext: { version: '1.1', live: false } }, /macNext/);
  bad({ macNext: { version: '1.1.4', live: 'yes' } }, /macNext/);
  bad({ profiles: { x: 'http://x.com/meetbell' } }, /profiles\.x/);
  bad({ profiles: { x: 'https://x.com/meetbell?ref=site' } }, /profiles\.x/);
});

test('organization: Meetbell with its logo and sentence, the maker as founder, sameAs its own profiles then both stores', () => {
  const org = B.organization(GOOD);
  assert.equal(org['@type'], 'Organization');
  assert.equal(org['@id'], 'https://meetbell.accessisight.com/#org');
  assert.equal(org.description, GOOD.sentence);
  assert.equal(org.logo.url, 'https://meetbell.accessisight.com/img/icon.png');
  assert.equal(org.founder['@id'], 'https://meetbell.accessisight.com/about.html#abhishek');
  assert.deepEqual(org.sameAs, ['https://www.linkedin.com/company/1/', 'https://x.com/meetbell', GOOD.msStoreUrl, GOOD.macStoreUrl]);
  const vars = B.siteVars(GOOD);
  assert.deepEqual(JSON.parse(vars.ORG_JSONLD), org, 'the %ORG_JSONLD% token is that data');
  assert.equal(vars.PROFILE_LINKEDIN, 'https://www.linkedin.com/company/1/');
  assert.equal(vars.PROFILE_X, 'https://x.com/meetbell');
  assert.equal(vars.SENTENCE, GOOD.sentence);
  assert.equal(vars.FESTIVALS, '25');
  assert.equal(vars.SERVICES, '2', 'the services of the Windows version the site names');
  assert.equal(vars.SERVICE_NAMES, 'Jitsi, Whereby');
  assert.equal(vars.MAC_SHARE, GOOD.macShare, 'one wording of what screen shares show on a Mac');
});

test('the festival count follows the Windows version the site names (1.2.0 flies 40, by country)', () => {
  const counts = { ...GOOD, festivals: { '1.1.2': 25, '1.2.0': 40 } };
  assert.doesNotThrow(() => B.checkConfig(counts));
  assert.equal(B.siteVars(counts).FESTIVALS, '25', 'the store\'s version');
  const soon = { ...counts, winNext: { version: '1.2.0', live: false }, macNext: { version: '1.2.0', live: false } };
  assert.equal(B.siteVars(soon).FESTIVALS, '25', 'still the store\'s while the next one is coming');
  const live = { ...counts, winNext: { version: '1.2.0', live: true }, macNext: { version: '1.2.0', live: true } };
  assert.equal(B.siteVars(live).FESTIVALS, '40', 'the new version\'s once it is on the store');
  assert.throws(() => B.checkConfig({ ...GOOD, festivals: { '1.2.0': 40 } }), /no count for 1\.1\.2/);
  assert.throws(() => B.checkConfig({ ...soon, festivals: { '1.1.2': 25 } }), /no count for 1\.2\.0/);
  assert.throws(() => B.checkConfig({ ...GOOD, festivals: { '1.1.2': 0 } }), /festivals/);
});

test('longDate writes an ISO date in words', () => {
  assert.equal(B.longDate('2026-11-08'), '8 November 2026');
  assert.equal(B.longDate('2026-01-31'), '31 January 2026');
});

test('render fills the facts and the shared parts, and leaves made-from-the-page tokens for later', () => {
  const vars = B.siteVars(GOOD);
  const out = B.render('<p>%SITE_URL% %WIN_VERSION% %MAC_VERSION% %LANG_COUNT% %UPDATED_LONG% %CHECKED_LONG%</p>%HEADER%', vars, { partials: { HEADER: '<header>h</header>' } });
  assert.equal(out, '<p>https://meetbell.accessisight.com/ 1.1.2 1.1.1 2 8 November 2026 8 November 2026</p><header>h</header>');
  assert.equal(B.render('%UNKNOWN_THING%', vars), '%UNKNOWN_THING%', 'an unknown token is left for the build to refuse');
});

test('markCurrent marks the page you are on, and its section for a guide or a comparison', () => {
  const nav = '<nav class="site-nav" aria-label="Site"><a href="features.html">Features</a><a href="guides.html" data-nav="guide">Guides</a><a href="faq.html">FAQ</a></nav>';
  assert.match(B.markCurrent(nav, 'features.html'), /<a href="features.html" aria-current="page">/);
  assert.match(B.markCurrent(nav, 'guide-teams-meeting-reminder.html'), /data-nav="guide" aria-current="true"/);
  assert.match(B.markCurrent(nav, 'guides.html'), /href="guides.html" data-nav="guide" aria-current="page"/);
  assert.doesNotMatch(B.markCurrent(nav, 'index.html'), /aria-current/);
});

test('socialTags: Open Graph and Twitter from the page itself, with its canonical address and a 1200x630 picture', () => {
  const tags = B.socialTags({ title: 'A & B', description: 'Say "hi"', canonical: 'https://x.org/a.html' }, 'https://x.org/', 'img/og.jpg');
  assert.match(tags, /<meta property="og:title" content="A &amp; B" \/>/);
  assert.match(tags, /<meta property="og:description" content="Say &quot;hi&quot;" \/>/);
  assert.match(tags, /<meta property="og:url" content="https:\/\/x.org\/a.html" \/>/);
  assert.match(tags, /<meta property="og:image" content="https:\/\/x.org\/img\/og.jpg" \/>/);
  assert.match(tags, /og:image:width" content="1200"/);
  assert.match(tags, /og:image:height" content="630"/);
  assert.match(tags, /twitter:card" content="summary_large_image"/);
  assert.match(tags, /twitter:image" content="https:\/\/x.org\/img\/og.jpg"/);
});

test('breadcrumbJsonLd is made from the visible breadcrumb, the last item being the page', () => {
  const html = '<link rel="canonical" href="https://x.org/guide-a.html" /><nav class="crumbs" aria-label="Breadcrumb"><ol><li><a href="./">Home</a></li><li><a href="guides.html">Guides</a></li><li><span aria-current="page">Guide A</span></li></ol></nav>';
  const data = JSON.parse(B.breadcrumbJsonLd(html, 'https://x.org/'));
  assert.equal(data['@type'], 'BreadcrumbList');
  assert.deepEqual(data.itemListElement.map((i) => [i.position, i.name, i.item]), [[1, 'Home', 'https://x.org/'], [2, 'Guides', 'https://x.org/guides.html'], [3, 'Guide A', 'https://x.org/guide-a.html']]);
  assert.throws(() => B.breadcrumbJsonLd('<p>none</p>', 'https://x.org/'), /no visible breadcrumb/);
});

test('articleJsonLd takes its headline, description, address and date from the page; the author is a real person', () => {
  const html = '<title>T</title><meta name="description" content="D &amp; more" /><meta name="article:published" content="2026-11-01" /><link rel="canonical" href="https://x.org/a.html" /><h1>Head <em>line</em></h1><p class="dateline">Updated <time datetime="2026-11-08">8 November 2026</time></p>';
  const data = JSON.parse(B.articleJsonLd(html, B.siteVars({ ...GOOD, siteUrl: 'https://x.org/' })));
  assert.equal(data['@type'], 'Article');
  assert.equal(data.headline, 'Head line');
  assert.equal(data.description, 'D & more');
  assert.equal(data.mainEntityOfPage, 'https://x.org/a.html');
  assert.equal(data.datePublished, '2026-11-01');
  assert.equal(data.dateModified, '2026-11-08');
  assert.equal(data.author['@type'], 'Person');
  assert.equal(data.author.name, 'Abhishek Johri');
  assert.equal(data.publisher['@type'], 'Organization', 'the publisher is Meetbell, the organization');
  assert.equal(data.publisher['@id'], 'https://x.org/#org');
  assert.equal(data.publisher.name, 'Meetbell');
  assert.equal(data.publisher.logo.url, 'https://x.org/img/icon.png', 'with its logo, so it stands on its own');
  assert.throws(() => B.articleJsonLd('<h1>x</h1>', B.siteVars(GOOD)), /dateline/);
});

// SW3-1: the first-published date is the page's own, never its last edit's.
test('articleDates: published comes only from the page\'s own meta; none, or one after the dateline, stops the build', () => {
  const dateline = '<p class="dateline">Updated <time datetime="2026-12-07">7 December 2026</time></p>';
  const meta = (d) => `<meta name="article:published" content="${d}" />`;
  assert.deepEqual(B.articleDates(meta('2026-11-08') + dateline), { published: '2026-11-08', modified: '2026-12-07' });
  assert.deepEqual(B.articleDates(meta('2026-12-07') + dateline), { published: '2026-12-07', modified: '2026-12-07' });
  assert.throws(() => B.articleDates(dateline), /needs <meta name="article:published"/, 'no fallback to the dateline');
  assert.throws(() => B.articleDates(meta('2026-12-08') + dateline), /after its dateline/);
  const data = JSON.parse(B.articleJsonLd(`<h1>H</h1>${meta('2026-11-23')}${dateline}`, B.siteVars(GOOD)));
  assert.equal(data.datePublished, '2026-11-23');
  assert.equal(data.dateModified, '2026-12-07');
});

test('faqJsonLd is made from the questions the page shows, each with its visible answer, in order', () => {
  const html = '<link rel="canonical" href="https://x.org/faq.html" /><h2>Basics</h2><details class="qa" open><summary>Is it <em>free</em>?</summary><div><p>Yes &amp; always.</p><p>No ads.</p></div></details>\n<details class="qa"><summary>On a Mac?</summary><div><p>Yes, from the <a href="https://apps.apple.com/x">Mac App Store</a>.</p><ul><li>macOS 13</li></ul></div></details>';
  const data = JSON.parse(B.faqJsonLd(html));
  assert.equal(data['@context'], 'https://schema.org');
  assert.equal(data['@type'], 'FAQPage');
  assert.equal(data.url, 'https://x.org/faq.html');
  assert.deepEqual(data.mainEntity.map((q) => [q['@type'], q.name, q.acceptedAnswer['@type'], q.acceptedAnswer.text]), [
    ['Question', 'Is it free?', 'Answer', 'Yes & always. No ads.'],
    ['Question', 'On a Mac?', 'Answer', 'Yes, from the Mac App Store. macOS 13']
  ]);
  assert.throws(() => B.faqJsonLd('<h1>none</h1>'), /no visible questions/);
  assert.doesNotMatch(B.faqJsonLd('<details class="qa"><summary>a</summary><div><p>x</script>y</p></div></details>'), /<\/script/i, 'never closes its own script block');
});

test('the 404 page uses full addresses, since it is served at any missing path', () => {
  const out = B.absoluteAddresses('<a href="./">h</a><a href="faq.html">f</a><img src="img/a.png"><a href="#main">s</a><a href="https://o.org/">o</a>', 'https://x.org/');
  assert.equal(out, '<a href="https://x.org/">h</a><a href="https://x.org/faq.html">f</a><img src="https://x.org/img/a.png"><a href="#main">s</a><a href="https://o.org/">o</a>');
});

test('sitemapXml lists every indexable page with its own date, and never a noindex page', () => {
  const xml = B.sitemapXml([{ canonical: 'https://x.org/', noindex: false, lastmod: '2026-11-08' }, { canonical: 'https://x.org/404.html', noindex: true, lastmod: '2026-11-08' }, { canonical: 'https://x.org/a.html', noindex: false, lastmod: '2026-10-28' }]);
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>/);
  assert.match(xml, /<loc>https:\/\/x.org\/<\/loc>\s*<lastmod>2026-11-08<\/lastmod>/);
  assert.match(xml, /<loc>https:\/\/x.org\/a.html<\/loc>\s*<lastmod>2026-10-28<\/lastmod>/);
  assert.doesNotMatch(xml, /404/);
});

test("htmlToMarkdown leaves out what a page marks as decoration (the hero's demo card), nested blocks and all", () => {
  const md = B.htmlToMarkdown('<p>Before.</p><!--llms-skip--><div class="banner" aria-hidden="true"><div class="reel"><div>Design review</div><div><div>Starting in 5 minutes</div></div></div></div><!--/llms-skip--><p>After.</p><!--llms-skip--><span>Two</span><!--/llms-skip-->');
  assert.equal(md, 'Before.\n\nAfter.');
});

test('htmlToMarkdown keeps headings, lists, definition lists and tables readable', () => {
  const md = B.htmlToMarkdown('<h2>Facts</h2><dl><dt>Price</dt><dd>Free</dd></dl><ul><li>One</li><li>Two</li></ul><table><tr><th>A</th><td>B</td></tr></table><p>Plain &amp; simple.</p>');
  assert.match(md, /## Facts/);
  assert.match(md, /- Price: Free/);
  assert.match(md, /- One\n- Two/);
  assert.match(md, /\| A \| B/);
  assert.match(md, /Plain & simple\./);
});

test('buildSite refuses a page with a token it does not know', () => {
  const src = tmp();
  fs.mkdirSync(path.join(src, '_layout'));
  fs.writeFileSync(path.join(src, 'site.config.json'), JSON.stringify(GOOD));
  fs.writeFileSync(path.join(src, 'index.html'), '<title>x</title><link rel="canonical" href="%SITE_URL%" /><h1>x</h1>%NOPE%');
  assert.throws(() => B.buildSite({ srcDir: src, outDir: tmp() }), /unknown placeholders: %NOPE%/);
});

test('checkBuilt names a published file that differs from a fresh build, and a page with no source', () => {
  const src = tmp();
  const out = tmp();
  fs.mkdirSync(path.join(src, '_layout'));
  fs.writeFileSync(path.join(src, 'site.config.json'), JSON.stringify(GOOD));
  fs.writeFileSync(path.join(src, 'index.html'), '<title>Home</title><meta name="description" content="d" /><link rel="canonical" href="%SITE_URL%" /><main><h1>Home</h1></main>');
  fs.writeFileSync(path.join(src, 'robots.txt'), 'User-agent: *\nAllow: /\nSitemap: %SITE_URL%sitemap.xml\n');
  B.buildSite({ srcDir: src, outDir: out, record: true });
  assert.deepEqual(B.checkBuilt({ srcDir: src, root: out }), []);
  fs.appendFileSync(path.join(out, 'index.html'), '<!-- edited by hand -->');
  fs.writeFileSync(path.join(out, 'orphan.html'), '<p>no source</p>');
  assert.deepEqual(B.checkBuilt({ srcDir: src, root: out }).sort(), ['index.html differs from a fresh build', 'orphan.html has no source in _src']);
});

test('allowInlineScripts lets a page run only its own inline script, by its hash; JSON-LD needs none', () => {
  const crypto = require('crypto');
  const csp = '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'none\'; style-src \'self\'" />';
  const code = '\n      const q = 1;\n    ';
  const page = `${csp}<script type="application/ld+json">{"a":1}</script><script>${code}</script>`;
  const hash = crypto.createHash('sha256').update(code, 'utf8').digest('base64');
  const out = B.allowInlineScripts(page);
  assert.ok(out.includes(`script-src 'sha256-${hash}'`), out);
  assert.doesNotMatch(out, /script-src 'none'/);
  const data = `${csp}<script type="application/ld+json">{"a":1}</script>`;
  assert.equal(B.allowInlineScripts(data), data, 'structured data is not code: the policy stays script-src none');
});

test('WINGET_HTML keeps each word of the command whole, so a phone never breaks "-s" in two', () => {
  const v = B.siteVars(GOOD);
  assert.equal(v.WINGET_HTML, '<span class="nw">winget</span> <span class="nw">install</span> <span class="nw">9P13SJFZP6DD</span> <span class="nw">-s</span> <span class="nw">msstore</span>');
  assert.equal(B.htmlToText(v.WINGET_HTML), GOOD.winget, 'it reads (and copies) as the same command');
});

test('a page that loads a same-origin script file gets script-src self (and only then)', () => {
  const csp = '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'none\'; style-src \'self\'" />';
  const out = B.allowInlineScripts(`${csp}<script src="js/live-sky.js" defer></script>`);
  assert.ok(out.includes("script-src 'self'"), out);
  assert.throws(() => B.allowInlineScripts(`${csp}<script src="https://cdn.example.org/x.js"></script>`), /another site/);
});

test('bundles: the build joins the listed sources into one published file, in order', () => {
  const src = tmp();
  const out = tmp();
  fs.mkdirSync(path.join(src, '_layout'));
  fs.mkdirSync(path.join(src, 'js'));
  fs.writeFileSync(path.join(src, 'js', 'a.js'), 'var a = 1;\n');
  fs.writeFileSync(path.join(src, 'js', 'b.js'), 'var b = 2;\r\n');
  fs.writeFileSync(path.join(src, 'site.config.json'), JSON.stringify({ ...GOOD, bundles: { 'js/ab.js': ['js/a.js', 'js/b.js'] } }));
  fs.writeFileSync(path.join(src, 'index.html'), '<title>Home</title><meta name="description" content="d" /><link rel="canonical" href="%SITE_URL%" /><main><h1>Home</h1></main>');
  const r = B.buildSite({ srcDir: src, outDir: out, record: true });
  const text = fs.readFileSync(path.join(out, 'js', 'ab.js'), 'utf8');
  assert.match(text, /^\/\/ Built by _tools\/build-site\.js from js\/a\.js, js\/b\.js/);
  assert.ok(text.indexOf('var a = 1;') < text.indexOf('var b = 2;') && !text.includes('\r'));
  assert.ok(r.files.includes('js/ab.js'));
  assert.deepEqual(B.checkBuilt({ srcDir: src, root: out }), []);
  fs.appendFileSync(path.join(out, 'js', 'ab.js'), '// edited');
  assert.deepEqual(B.checkBuilt({ srcDir: src, root: out }), ['js/ab.js differs from a fresh build']);
});

test('cssText: a stylesheet published without its comments (fewer bytes before the first paint), rules untouched', () => {
  const src = '/* about the file\n   two lines */\n:root { --a: 1; }\n.a { color: red; } /* why red */\n\n/* a note */\n.b::after { content: \'/* not a comment */\'; }\n.c { background: url("x/*y.webp"); }\n';
  const out = B.cssText(src, 'home.css');
  assert.equal(out, '/* Built by _tools/build-site.js from _src/home.css, its comments left out: edit that, not this file. */\n:root { --a: 1; }\n.a { color: red; }\n\n.b::after { content: \'/* not a comment */\'; }\n.c { background: url("x/*y.webp"); }\n');
  assert.equal(B.cssText('a { b: c; }\r\n/* x */\r\n', 'h.css').includes('\r'), false);
  assert.throws(() => B.cssText('a { b: c; } /* never closed', 'h.css'), /comment/);
});

test('styles: the build publishes each listed stylesheet from _src without its comments, and checkBuilt guards it', () => {
  const src = tmp();
  const out = tmp();
  fs.mkdirSync(path.join(src, '_layout'));
  fs.writeFileSync(path.join(src, 'home.css'), '/* the home */\n.x { color: red; } /* red */\n');
  fs.writeFileSync(path.join(src, 'site.config.json'), JSON.stringify({ ...GOOD, styles: ['home.css'] }));
  fs.writeFileSync(path.join(src, 'index.html'), '<title>Home</title><meta name="description" content="d" /><link rel="canonical" href="%SITE_URL%" /><main><h1>Home</h1></main>');
  const r = B.buildSite({ srcDir: src, outDir: out, record: true });
  assert.ok(r.files.includes('home.css'));
  assert.equal(fs.readFileSync(path.join(out, 'home.css'), 'utf8').split('\n').slice(1).join('\n'), '.x { color: red; }\n');
  assert.deepEqual(B.checkBuilt({ srcDir: src, root: out }), []);
  fs.appendFileSync(path.join(out, 'home.css'), '/* edited */');
  assert.deepEqual(B.checkBuilt({ srcDir: src, root: out }), ['home.css differs from a fresh build']);
  for (const bad of ['../x.css', 'css/x.css', 'x.js']) assert.throws(() => B.buildSite({ srcDir: src, outDir: out, config: { ...GOOD, styles: [bad] } }), /styles/);
});

test("stylesheetFor: style.css unless the config names a page's own; only a .css file at the root", () => {
  assert.equal(B.stylesheetFor({}, 'faq.html'), 'style.css');
  assert.equal(B.stylesheetFor({ stylesheets: { 'index.html': 'home.css' } }, 'index.html'), 'home.css');
  assert.equal(B.stylesheetFor({ stylesheets: { 'index.html': 'home.css' } }, 'faq.html'), 'style.css');
  for (const bad of ['../x.css', 'https://cdn.example/x.css', 'x.js', 'css/x.css']) assert.throws(() => B.stylesheetFor({ stylesheets: { 'a.html': bad } }, 'a.html'), /stylesheet/);
});

test('the build gives each page its own stylesheet through %STYLESHEET% in the shared head', () => {
  const src = fs.mkdtempSync(path.join(os.tmpdir(), 'mb-sheet-'));
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'mb-sheet-out-'));
  try {
    fs.mkdirSync(path.join(src, '_layout'));
    fs.writeFileSync(path.join(src, '_layout', 'head.html'), '<link rel="stylesheet" href="%STYLESHEET%" />');
    fs.writeFileSync(path.join(src, 'site.config.json'), JSON.stringify({ ...GOOD, stylesheets: { 'index.html': 'home.css' } }));
    for (const p of ['index.html', 'faq.html']) fs.writeFileSync(path.join(src, p), `<title>${p}</title><link rel="canonical" href="%SITE_URL%" />%HEAD%<main><h1>x</h1></main>`);
    B.buildSite({ srcDir: src, outDir: out, imgDir: path.join(out, 'img') });
    assert.match(fs.readFileSync(path.join(out, 'index.html'), 'utf8'), /href="home.css"/);
    assert.match(fs.readFileSync(path.join(out, 'faq.html'), 'utf8'), /href="style.css"/);
  } finally {
    fs.rmSync(src, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('lastmod: a page keeps its date while its text is the same; a page whose text changed gets today, and only it', () => {
  const src = tmp();
  const out = tmp();
  fs.mkdirSync(path.join(src, '_layout'));
  fs.writeFileSync(path.join(src, '_layout', 'footer.html'), '<footer>site updated %UPDATED%</footer>');
  fs.writeFileSync(path.join(src, 'site.config.json'), JSON.stringify(GOOD));
  const page = (name, text) => fs.writeFileSync(path.join(src, name), `<title>${name}</title><meta name="description" content="d" /><link rel="canonical" href="%SITE_URL%${name === 'index.html' ? '' : name}" /><main><h1>${name}</h1><p class="dateline">Updated <time datetime="%MODIFIED%">%MODIFIED_LONG%</time></p><p>${text}</p></main>%FOOTER%`);
  page('index.html', 'Home.');
  page('a.html', 'First words.');
  page('b.html', 'Other words.');
  B.buildSite({ srcDir: src, outDir: out, record: true, today: '2026-11-20' });
  const rec = JSON.parse(fs.readFileSync(path.join(src, 'lastmod.json'), 'utf8'));
  assert.deepEqual(Object.keys(rec).sort(), ['a.html', 'b.html', 'index.html']);
  assert.ok(Object.values(rec).every((r) => r.date === '2026-11-20' && /^[0-9a-f]{16}$/.test(r.text)));
  assert.ok(!fs.existsSync(path.join(out, 'lastmod.json')), 'the record is not published');
  // A later build with nothing changed keeps every date.
  let r = B.buildSite({ srcDir: src, outDir: out, record: true, today: '2026-11-23' });
  assert.deepEqual(r.stale, []);
  assert.deepEqual(B.checkBuilt({ srcDir: src, root: out }).filter((p) => !p.includes('differs')), []);
  // One page's text changes: until the build dates it, the check says so; then only that page is dated today.
  page('a.html', 'New words.');
  assert.ok(B.checkBuilt({ srcDir: src, root: out }).some((p) => /^a\.html: its text changed since its date/.test(p)));
  r = B.buildSite({ srcDir: src, outDir: out, record: true, today: '2026-11-23' });
  assert.deepEqual(r.stale, ['a.html']);
  const xml = fs.readFileSync(path.join(out, 'sitemap.xml'), 'utf8');
  assert.match(xml, /a\.html<\/loc>\s*<lastmod>2026-11-23</);
  assert.match(xml, /b\.html<\/loc>\s*<lastmod>2026-11-20</);
  assert.match(fs.readFileSync(path.join(out, 'a.html'), 'utf8'), /Updated <time datetime="2026-11-23">23 November 2026<\/time>/, "the dateline shows the page's own date");
  assert.match(fs.readFileSync(path.join(out, 'b.html'), 'utf8'), /Updated <time datetime="2026-11-20">20 November 2026<\/time>/);
  assert.match(fs.readFileSync(path.join(out, 'b.html'), 'utf8'), /site updated 2026-11-23/, "the site's date is the newest page's when that is later than config.updated");
  assert.deepEqual(B.checkBuilt({ srcDir: src, root: out }), []);
  // Building again on a later day changes nothing: dating a page does not change its fingerprint.
  r = B.buildSite({ srcDir: src, outDir: out, record: true, today: '2026-12-01' });
  assert.deepEqual(r.stale, []);
  assert.equal(JSON.parse(fs.readFileSync(path.join(src, 'lastmod.json'), 'utf8'))['a.html'].date, '2026-11-23');
});

test('pageDate and textKey: the date follows the text, never the dateline', () => {
  const html = (d, words) => `<title>T</title><meta name="description" content="D" /><main><p class="dateline"><time datetime="${d}">x</time></p><p>${words}</p></main>`;
  assert.equal(B.textKey(html('1970-01-01', 'A')), B.textKey(html('1970-01-01', 'A')));
  assert.notEqual(B.textKey(html('1970-01-01', 'A')), B.textKey(html('1970-01-01', 'B')));
  const key = B.textKey(html('1970-01-01', 'A'));
  assert.deepEqual(B.pageDate({ 'a.html': { date: '2026-11-08', text: key } }, 'a.html', key, '2026-11-23'), { date: '2026-11-08', stale: false });
  assert.deepEqual(B.pageDate({ 'a.html': { date: '2026-11-08', text: '0000000000000000' } }, 'a.html', key, '2026-11-23'), { date: '2026-11-23', stale: true });
  assert.deepEqual(B.pageDate({}, 'a.html', key, '2026-11-23'), { date: '2026-11-23', stale: true }, 'a new page is dated the day it is first built');
});

test("macFacts: the Mac's version follows the one switch, macNext.live", () => {
  assert.deepEqual(B.macFacts(GOOD), { MAC_VERSION: '1.1.1', MAC_NEXT: '1.1.1', MAC_SOON: '', MAC_SOON_NOTE: '', MAC_NEXT_STATUS: 'on the Mac App Store' }, 'no next version: the live one alone');
  assert.deepEqual(B.macFacts({ ...GOOD, macNext: { version: '1.1.4', live: false } }), { MAC_VERSION: '1.1.1', MAC_NEXT: '1.1.4', MAC_SOON: ' (1.1.4 coming soon)', MAC_SOON_NOTE: '; 1.1.4 is coming soon', MAC_NEXT_STATUS: 'coming soon to the Mac App Store' });
  assert.deepEqual(B.macFacts({ ...GOOD, macNext: { version: '1.1.4', live: true } }), { MAC_VERSION: '1.1.4', MAC_NEXT: '1.1.4', MAC_SOON: '', MAC_SOON_NOTE: '', MAC_NEXT_STATUS: 'on the Mac App Store' });
  assert.equal(B.siteVars({ ...GOOD, macNext: { version: '1.1.4', live: true } }).MAC_VERSION, '1.1.4');
});

test('msStoreLink: the Microsoft Store page with ?cid=<campaign> (the form Partner Center documents), plain without one', () => {
  assert.equal(B.msStoreLink(GOOD), GOOD.msStoreUrl);
  assert.equal(B.msStoreLink({ ...GOOD, msStoreCampaign: 'site' }), 'https://apps.microsoft.com/detail/9P13SJFZP6DD?cid=site');
  assert.equal(B.siteVars({ ...GOOD, msStoreCampaign: 'site' }).MS_STORE_LINK, 'https://apps.microsoft.com/detail/9P13SJFZP6DD?cid=site');
  assert.equal(B.siteVars({ ...GOOD, msStoreCampaign: 'site' }).MS_STORE, GOOD.msStoreUrl, 'the plain address stays for the data');
  assert.throws(() => B.checkConfig({ ...GOOD, msStoreCampaign: 'a b' }), /msStoreCampaign/);
  assert.throws(() => B.checkConfig({ ...GOOD, msStoreCampaign: 'x'.repeat(101) }), /msStoreCampaign/);
});

test('checkedFor: a page re-checked on its own day keeps its date; the others share competitorsChecked', () => {
  const c = { ...GOOD, competitorsCheckedOn: { 'a.html': '2026-11-23' } };
  assert.equal(B.checkedFor(c, 'a.html'), '2026-11-23');
  assert.equal(B.checkedFor(c, 'b.html'), GOOD.competitorsChecked);
  assert.throws(() => B.checkConfig({ ...GOOD, competitorsCheckedOn: { 'a.html': '23 Nov' } }), /competitorsCheckedOn/);
  assert.throws(() => B.checkConfig({ ...GOOD, competitorsCheckedOn: { '../a.html': '2026-11-23' } }), /competitorsCheckedOn/);
});

test('releaseBlocks: a version\'s words show once its store has it; what they replace shows until then; a stray marker is refused', () => {
  const text = 'a<!--now-->old<!--/now--><!--next-->new<!--/next-->b<!--mac-now-->m-old<!--/mac-now--><!--mac-next-->m-new<!--/mac-next-->';
  assert.equal(B.releaseBlocks(text, { win: false, mac: false }), 'aoldbm-old');
  assert.equal(B.releaseBlocks(text, { win: true, mac: false }), 'anewbm-old');
  assert.equal(B.releaseBlocks(text, { win: true, mac: true }), 'anewbm-new');
  assert.throws(() => B.releaseBlocks('<!--next-->x', { win: true, mac: true }), /no partner/);
  assert.throws(() => B.releaseBlocks('<!--next-->x<!--/now-->', { win: true, mac: true }), /no partner/);
  assert.deepEqual(B.releaseFlags({}), { win: false, mac: false }, 'no next version: today\'s words');
});

test("winFacts: the Windows version follows winNext.live, and the changelog's date only once it is set", () => {
  const base = { ...GOOD, winVersion: '1.1.4' };
  assert.deepEqual(B.winFacts(base), { WIN_VERSION: '1.1.4', WIN_SOON: '', WIN_SOON_NOTE: '', WIN_NEXT_DATE: '' });
  const off = B.winFacts({ ...base, winNext: { version: '1.2.0', live: false } });
  assert.equal(off.WIN_VERSION, '1.1.4');
  assert.equal(off.WIN_SOON, ' (1.2.0 coming soon)');
  const on = B.winFacts({ ...base, winNext: { version: '1.2.0', live: true, date: '2026-12-08' } });
  assert.equal(on.WIN_VERSION, '1.2.0');
  assert.equal(on.WIN_SOON, '');
  assert.match(on.WIN_NEXT_DATE, /<time datetime="2026-12-08">8 December 2026<\/time>/);
  assert.throws(() => B.checkConfig({ ...GOOD, winNext: { version: '1.2.0', live: true, date: 'soon' } }), /winNext\.date/);
  assert.throws(() => B.checkConfig({ ...GOOD, winNext: { version: '1.3.0', live: false } }), /no list for 1\.3\.0/);
  assert.equal(B.siteVars({ ...GOOD, winNext: { version: '1.2.0', live: true } }).SERVICES, '3', 'the services of the version live on the store');
});

test('rivalVars: each text field of a rival as a token, its date in words; checkConfig refuses a rival without its source or date', () => {
  const rivals = { ahem: { name: 'Ahem!', price: '$12.99 once', platforms: 'Windows & Mac', calendars: 'Google', source: 'https://www.ahemapp.com/', checked: '2026-12-03' } };
  const v = B.rivalVars({ rivals });
  assert.equal(v.RIVAL_AHEM_PRICE, '$12.99 once');
  assert.equal(v.RIVAL_AHEM_PLATFORMS, 'Windows &amp; Mac');
  assert.equal(v.RIVAL_AHEM_SOURCE, 'https://www.ahemapp.com/');
  assert.equal(v.RIVAL_AHEM_CHECKED_LONG, '3 December 2026');
  assert.doesNotThrow(() => B.checkConfig({ ...GOOD, rivals }));
  assert.throws(() => B.checkConfig({ ...GOOD, rivals: { ahem: { ...rivals.ahem, source: 'http://x.com' } } }), /source/);
  assert.throws(() => B.checkConfig({ ...GOOD, rivals: { ahem: { ...rivals.ahem, checked: '' } } }), /checked/);
  assert.throws(() => B.checkConfig({ ...GOOD, rivals: { ahem: { ...rivals.ahem, price: '<b>1</b>' } } }), /price/);
  assert.throws(() => B.checkConfig({ ...GOOD, rivals: { 'Ahem!': rivals.ahem } }), /lower-case/);
});

test("storesLine: one sentence when both stores have the same version and the same one coming, else one a store (SW-10)", () => {
  const c = (win, winNext, mac, macNext) => ({ winVersion: win, winNext, macVersion: mac, macNext });
  assert.equal(B.storesLine(c('1.1.4', { version: '1.2.0', live: false }, '1.1.4', { version: '1.2.0', live: false })), 'Both stores have Meetbell 1.1.4; 1.2.0 is coming soon.');
  assert.equal(B.storesLine(c('1.1.4', { version: '1.2.0', live: true }, '1.1.4', { version: '1.2.0', live: true })), 'Both stores have Meetbell 1.2.0.');
  assert.equal(B.storesLine(c('1.1.4', { version: '1.2.0', live: true }, '1.1.4', { version: '1.2.0', live: false })), 'The Microsoft Store has Meetbell 1.2.0. The Mac App Store has 1.1.4 (1.2.0 coming soon).');
  assert.equal(B.storesLine(c('1.1.4', null, '1.1.3', null)), 'The Microsoft Store has Meetbell 1.1.4. The Mac App Store has 1.1.3.');
  for (const s of [B.storesLine(c('1.1.4', { version: '1.2.0', live: false }, '1.1.4', { version: '1.2.0', live: false }))]) assert.doesNotMatch(s, /coming soon and the Mac App Store/);
});

test('S-14: winNext.live and macNext.live flip together unless splitRelease says it is on purpose', () => {
  const both = (win, mac, extra) => ({ ...GOOD, winNext: { version: '1.2.0', live: win }, macNext: { version: '1.2.0', live: mac }, ...extra });
  assert.doesNotThrow(() => B.checkConfig(both(false, false)));
  assert.doesNotThrow(() => B.checkConfig(both(true, true)));
  assert.throws(() => B.checkConfig(both(true, false)), /change together/);
  assert.throws(() => B.checkConfig(both(false, true)), /change together/);
  assert.doesNotThrow(() => B.checkConfig(both(true, false, { splitRelease: true })));
});
