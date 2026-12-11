// The article layout of every inner page (WEB-11). What these pin, and why:
// - the inner pages read as part of the product: from 1100 px the article (720 px at most) has a side card that stays
//   in view, with the plane, three facts, both stores at the same weight (no script there to know the visitor's
//   computer; a phone gets its own button) and the page's sections; narrower, the card follows the first section;
// - every guide and comparison page has one real picture of the app near the top, with its size set;
// - the pages' own files change little: the build adds all of it, and it is not part of the page's text for llms.txt.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const B = require('../build-site.js');

const ROOT = B.ROOT;
const CONFIG = B.readConfig();
const vars = B.siteVars(CONFIG);
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const GUIDES = ['guide-teams-meeting-reminder.html', 'outlook-reminders-not-showing.html', 'new-outlook-reminders-not-working.html', 'google-calendar-reminders-windows.html', 'never-miss-a-zoom-meeting.html', 'guide-icloud-calendar-windows.html', 'guide-caldav-calendars.html', 'adhd-meeting-reminders.html', 'best-meeting-reminder-apps.html', 'meetingbar-for-windows.html', 'compare-windows-notifications.html', 'full-screen-meeting-reminder-windows.html', 'meetbell-vs-ahem.html', 'meetbell-vs-in-your-face.html', 'outlook-reminders-not-showing-mac.html'];

const page = (h2s) => `<body><main id="main" class="doc">\n        <h1>T</h1>\n        <p class="lead">L</p>\n${h2s.map((id) => `\n        <h2 id="${id}">Head ${id}</h2>\n        <p>x</p>`).join('')}\n      </main></body>`;

test('articleLayout: the first section, the side card, then the rest; the card\'s sections from the page\'s h2s', () => {
  const out = B.articleLayout(page(['a', 'b', 'c', 'sources']), vars, 'x.html', { 'x.html': { src: 'img/p.webp', width: 10, height: 5, alt: 'A picture' } });
  const main = out.match(/<main id="main" class="doc has-side">([\s\S]*)<\/main>/)[1];
  assert.ok(main.indexOf('<div class="article">') === 0);
  assert.ok(main.indexOf('<h1>') < main.indexOf('<aside') && main.indexOf('<aside') < main.indexOf('id="a"'), 'the card after the first section');
  assert.match(main, /<figure class="figure lead-pic small w-10"><img src="img\/p\.webp" width="10" height="5" alt="A picture" loading="lazy" decoding="async" \/><\/figure>\s*<\/div><!--llms-skip--><aside/, 'the picture ends the first section');
  assert.match(main, /<nav class="side-toc" aria-label="On this page">[\s\S]*<a href="#a">Head a<\/a>[\s\S]*<a href="#c">Head c<\/a>/);
  assert.doesNotMatch(main, /href="#sources"/, 'not the sources');
  const cta = main.match(/<aside[\s\S]*?<div class="cta">([\s\S]*?)<\/div>/)[1];
  const pills = [...cta.matchAll(/<a class="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(pills, ['pill', 'pill'], 'both stores, the same weight');
  assert.ok(cta.includes(vars.MS_STORE_LINK) && cta.includes(vars.MAC_STORE));
  assert.doesNotMatch(B.articleLayout(page(['a', 'b']), vars, 'x.html'), /side-toc/, 'no list for two sections');
  assert.equal(B.articleLayout(page(['a']), vars, 'download.html'), page(['a']), 'the download page has its own buttons');
  assert.equal(B.articleLayout('<main id="main" class="doc"><h1>T</h1></main>', vars, 'x.html'), '<main id="main" class="doc"><h1>T</h1></main>', 'a page without sections stays');
});

// The changelog's first h2 opens a <section class="release">: the cut went between the two, so the card's </div> closed
// the article inside the section and left the 1.1.4 region empty, its h2 and list outside it.
test('articleLayout never cuts a section, article or div between its opening tag and its first h2', () => {
  const wrapped = '<main id="main" class="doc">\n        <h1>T</h1>\n        <p class="lead">L</p>\n\n        <section class="release" id="v1" aria-labelledby="v1-t">\n          <div class="x">\n          <h2 id="v1-t">1.0</h2>\n          <ul><li>a</li></ul>\n          </div>\n        </section>\n        <h2 id="b">B</h2>\n      </main>';
  const main = B.articleLayout(wrapped, vars, 'x.html').match(/<main[^>]*>([\s\S]*)<\/main>/)[1];
  const first = main.slice(0, main.search(/<!--llms-skip--><aside/));
  assert.doesNotMatch(first, /<section|<div class="x"/, 'the wrapper starts after the card');
  assert.match(main, /<div class="article rest">\s*<section class="release" id="v1" aria-labelledby="v1-t">\s*<div class="x">\s*<h2 id="v1-t">/);
});
test('on every built page, the article before the side card and the one after it each close what they open', () => {
  for (const f of fs.readdirSync(ROOT).filter((n) => n.endsWith('.html'))) {
    const main = (read(f).match(/<main id="main" class="doc has-side[^"]*">([\s\S]*)<\/main>/) || [])[1];
    if (!main) continue;
    // each article part around the cards (a fix guide has two after its card: the last section's words, then the rest)
    const parts = main.split(/<!--llms-skip--><(?:aside|nav) class="side[\s\S]*?<\/(?:aside|nav)><!--\/llms-skip-->/);
    assert.ok(parts.length >= 2, `${f}: the article before and after the card`);
    for (const [i, part] of parts.entries()) {
      for (const tag of ['section', 'article', 'div', 'ul', 'table']) {
        const open = (part.match(new RegExp(`<${tag}\\b`, 'g')) || []).length;
        const shut = (part.match(new RegExp(`</${tag}>`, 'g')) || []).length;
        assert.equal(open, shut, `${f}: article part ${i + 1}, <${tag}> ${open} opened, ${shut} closed`);
      }
    }
  }
});

test('a fix guide keeps Meetbell for its last section: its card and picture come there, beside it from 1100 px', () => {
  const fix = '<main id="main" class="doc">\n        <h1>T</h1>\n        <p class="lead"><strong>Short answer:</strong> x</p>\n        <h2 id="a">A</h2>\n        <p>x</p>\n        <h2 id="b">B</h2>\n        <p>x</p>\n        <h2 id="still">If it still fails</h2>\n        <p>Meetbell</p>\n        <h2 id="sources">Sources</h2>\n      </main>';
  const out = B.articleLayout(fix, vars, 'f.html');
  assert.match(out, /class="doc has-side late-side"/);
  // SL-22: the card comes after the last section's words, before its Sources (on a phone it sat between that section's
  // picture and its words, and the page's own "Send the link" came two screens later); from 1100 px it spans both rows
  assert.ok(out.indexOf('<aside') > out.indexOf('<p>Meetbell') && out.indexOf('<aside') < out.indexOf('id="sources"'), 'the card after the last section\'s words, before the sources');
  // SITE-WORDS round 3: the list of its sections comes before the first fix in the reading order (a screen reader met it
  // after the last one): the intro, the list, the fixes, the last section's words, the card, the Sources
  assert.match(out, /<main id="main" class="doc has-side late-side"><div class="article intro">\s*<h1>T<\/h1>\s*<p class="lead">[\s\S]*?<\/p>\s*<\/div><!--llms-skip--><nav class="side side-pages"[\s\S]*?<\/nav><!--\/llms-skip--><div class="article">\s*<h2 id="a">/);
  assert.match(out, /If it still fails<\/h2>\s*<\/div><div class="article rest">\s*<p>Meetbell<\/p>\s*<\/div><!--llms-skip--><aside[\s\S]*?<\/aside><!--\/llms-skip--><div class="article rest">\s*<h2 id="sources">/);
  const pages = out.match(/<nav class="side side-pages" aria-label="On this page">[\s\S]*?<\/nav>/);
  assert.ok(pages && out.indexOf(pages[0]) < out.indexOf('<aside'), 'beside the fixes, its own card: the page\'s sections');
  assert.ok(out.indexOf(pages[0]) < out.indexOf('id="a"'), 'before the first fix');
  assert.match(pages[0], /<a href="#a">A<\/a>[\s\S]*<a href="#still">/, 'every section');
  assert.doesNotMatch(pages[0], /Meetbell/, 'and nothing of Meetbell');
  assert.doesNotMatch(out.match(/<aside[\s\S]*?<\/aside>/)[0], /side-toc/, 'the product card has no second list');
  assert.match(read('style.css'), /\.side-pages \{\s*display: none;/, 'from 1100 px only (the guide has its own list)');
  // from 1100 px: the list beside the intro and the fixes (rows 1-2), the card beside the last words and the Sources (3-4)
  assert.match(read('style.css'), /\.has-side\.late-side > \.side \{\s*grid-row: 3 \/ span 2;/);
  assert.match(read('style.css'), /\.has-side\.late-side > \.side-pages \{\s*display: block;\s*grid-row: 1 \/ span 2;/);
  assert.match(read('style.css'), /\.has-side\.late-side > \.intro > :last-child \{\s*margin-bottom: 0;/, 'the intro and the fixes as far apart as in one article');
  // (SL-24) under 1100 px the card stands right before the Sources: the closing row keeps "More guides" alone, so a phone
  // never has two "Send the link to my computer" buttons (or a tablet two rows of store buttons) in one screen
  const narrow = [...read('style.css').matchAll(/@media \(max-width: 1099px\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join('\n');
  assert.match(narrow, /\.late-side > \.article\.rest:last-child \.cta > :not\(\.ghost\) \{\s*display: none;\s*\}/);
  const end = out.slice(out.lastIndexOf('<div class="article rest">'));
  assert.ok(end.includes('<h2 id="sources">') && !end.includes('<aside'), 'the last article part is the Sources and the closing row, after the card');
});

test('every inner page but download, approved, 404, privacy and for-it (pinned to the github.io copy) has the side card, its stores a phone\'s button too', () => {
  for (const f of fs.readdirSync(ROOT).filter((n) => n.endsWith('.html') && n !== 'index.html')) {
    const html = read(f);
    const has = /<main id="main" class="doc has-side( late-side| cmp-side)?">/.test(html);
    assert.equal(has, !['download.html', 'approved.html', '404.html', 'privacy.html', 'for-it.html'].includes(f), f);
    if (!has) continue;
    assert.match(html, /<aside class="side( cmp)?" aria-label="Get Meetbell">[\s\S]*?<div class="cta has-send">/, `${f}: the phone's button in the card`);
    assert.match(html, /<img src="img\/sky\/plane-golden-725\.webp" width="725" height="363" alt="" loading="lazy"/, `${f}: the plane, decoration`);
  }
  assert.doesNotMatch(read('llms-full.txt'), /On this page|No account\nWindows and Mac/);
});

test('every guide and comparison page has a real picture near the top (a fix guide: where Meetbell comes in), with its size', () => {
  for (const f of GUIDES) {
    const first = read(f).match(/<div class="article">([\s\S]*?)<\/div><!--llms-skip--><(aside|nav)/);
    assert.ok(first, `${f}: its first section`);
    assert.match(first[1], /<img [^>]*width="\d+" height="\d+" alt="[^"]{20,}"/, `${f}: a picture with its size and words`);
  }
});

test('the layout: two columns from 1100 px, the article 720 px at most, the card staying in view', () => {
  const css = read('style.css');
  const wide = css.match(/@media \(min-width: 1100px\) \{([\s\S]*?)\n\}/)[1];
  assert.match(wide, /grid-template-columns: minmax\(0, 720px\) 300px;/);
  assert.match(wide, /\.side-card \{\s*position: sticky;\s*top: 24px;/);
  // a sticky card taller than the window kept its last links out of reach: it scrolls inside itself
  assert.match(wide, /\.side-card \{[^}]*max-height: calc\(100vh - 48px\);\s*overflow-y: auto;/);
  assert.match(wide, /\.has-side > \.side \{\s*grid-column: 2;\s*grid-row: 1 \/ span 2;/);
});

test('Features\' first picture is fetched first and sized for the column it has (WEB-18)', () => {
  const first = read('features.html').match(/<div class="article rest">[\s\S]*?(<img [^>]*>)/)[1];
  assert.match(first, /src="img\/1-sky\.webp"/, 'the article\'s first picture (the side card\'s plane is decoration, lazy)');
  assert.match(first, /fetchpriority="high"/);
  assert.doesNotMatch(first, /loading="lazy"/, 'the page\'s main picture is never lazy');
  assert.match(first, /sizes="\(max-width: 752px\) calc\(100vw - 32px\), 720px"/);
});

// SL-3: a small picture without its box until it loaded moved the article down (CLS 0.06-0.09 on four guides).
// SL-2: under 1100 px the article ran 1,067 px wide (no cap) at 1099 px.
test('every small top picture keeps its box before it loads (SL-3)', () => {
  const css = read('style.css');
  assert.doesNotMatch(css, /\.lead-pic\.small img \{[^}]*width: auto/, 'no "width: auto" on the picture');
  for (const [f, p] of Object.entries(CONFIG.pictures)) {
    if (p.srcset) continue;
    assert.ok(read(f).includes(`<figure class="figure lead-pic small w-${p.width}"><img src="${p.src}"`), f);
    assert.match(css, new RegExp(`\\.lead-pic\\.w-${p.width} \\{\\s*width: min\\(${p.width}px, 100%\\);`), `${f}: its width is in style.css`);
  }
});

test('under 1100 px the article keeps .doc\'s 820 px (SL-2)', () => {
  const css = read('style.css');
  const wide = '@media (min-width: 1100px) {\n  .wrap:has(> .has-side)';
  assert.ok(css.includes(wide));
  assert.doesNotMatch(css.slice(0, css.indexOf(wide)), /\.doc\.has-side \{\s*max-width: none;/, 'the cap is lifted only beside the side card');
  assert.match(css, /@media \(min-width: 1100px\) \{\n {2}\.wrap:has\(> \.has-side\) \{[^}]*\}\n {2}\.doc\.has-side \{\n {4}max-width: none;/);
});

// SL-4: the press kit's plane ran edge to edge across the top of its tile, two-thirds of it empty below.
test('the press kit\'s logo and plane sit centred in their tiles, the plane on the sunset sky, the captions at the foot', () => {
  const html = read('press.html');
  assert.match(html, /<div class="gallery kit">\s*<figure class="kit-icon">[\s\S]*?<figure class="kit-plane">/);
  const css = read('style.css');
  assert.match(css, /\.kit figure \{\s*display: grid;\s*grid-template-rows: 1fr auto;/);
  assert.match(css, /\.kit figure > a \{\s*display: grid;\s*place-items: center;/);
  assert.match(css, /\.kit \.kit-plane > a \{\s*background:[^}]*linear-gradient\(180deg, #3b3478/);
  // SL-23: the plane's caption took two lines beside the icon's one ("…PNG with a transparent background, 1200 × 501"):
  // both captions keep to about the icon's length, so they line up at the tiles' foot (a tile is 352 px at 1440)
  const captions = [...html.matchAll(/<figure class="kit-(?:icon|plane)">[\s\S]*?<figcaption>([\s\S]*?)<\/figcaption>/g)].map((m) => B.htmlToText(m[1]).trim());
  assert.equal(captions.length, 2);
  for (const c of captions) assert.ok(c.length <= 40, `"${c}": ${c.length} characters`);
});

// SL-12: the card's three facts sat two on a line and "Windows and Mac" alone under them.
test('the side card lists its three facts one a line', () => {
  assert.match(read('style.css'), /\n\.side-facts \{\s*display: grid;\s*gap: 6px;/);
});

test('S-3: a card\'s title sits at the card\'s padding, not under .doc h3\'s 26 px (the later, equal rule must not win)', () => {
  const css = read('style.css');
  assert.match(css, /\.doc h3 \{[^}]*margin: 26px 0 6px;[^}]*\}/, 'the article\'s h3 keeps its top room');
  const doc = css.indexOf('.doc h3 {');
  const card = css.search(/\.doc \.card h3 \{\s*margin: 0 0 6px;/);
  assert.ok(card > doc, '.doc .card h3 comes after .doc h3 and puts the card\'s margin back');
});

test('S-11: a comparison page puts its picture and the side card after the table\'s section (under 1100 px), and "On this page" is a closed disclosure', () => {
  for (const f of ['best-meeting-reminder-apps.html', 'meetbell-vs-ahem.html', 'meetbell-vs-in-your-face.html', 'meetingbar-for-windows.html', 'compare-windows-notifications.html']) {
    const html = read(f);
    if (!/class="doc has-side cmp-side"/.test(html)) continue;
    const table = html.search(/<table[\s>]/);
    const card = html.indexOf('<aside class="side cmp"');
    assert.ok(table > 0 && card > table, `${f}: the card comes after the table`);
    assert.match(html, /<details class="toc"><summary>On this page<\/summary>/, `${f}: the list is a disclosure`);
    assert.doesNotMatch(html, /<details class="toc" open/, `${f}: closed`);
  }
  assert.ok(/class="doc has-side cmp-side"/.test(read('best-meeting-reminder-apps.html')), 'the best-apps page is laid out so');
  const css = read('style.css');
  assert.match(css, /\.cmp-side \.narrow-pic,\s*\.cmp-side \.toc \{\s*display: block;/);
  assert.match(css, /@media \(min-width: 1100px\) \{\s*\.cmp-side \.narrow-pic,\s*\.cmp-side \.toc \{\s*display: none;/, 'from 1100 px the old layout');
});
