// The right button for each visitor (WEB-7). What these pin, and why:
// - a phone can't install a desktop app: every row of store buttons on the site (and every "Get Meetbell" that leads to
//   the download page) carries "Send the link to my computer", an e-mail with the site's address, shown in CSS alone on
//   a narrow touch screen, with the store pages it stands in for as plain links under it;
// - a Mac visitor on the home gets the Mac App Store as the filled button, from a class set before the first paint;
// - inner pages have no script, so where they offer both stores the two buttons weigh the same.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const B = require('../build-site.js');
const Try = require('../../_src/js/try-card.js');

const ROOT = B.ROOT;
const vars = B.siteVars(B.readConfig());
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const SEND = 'mailto:?subject=Meetbell%3A%20try%20this%20on%20your%20computer&amp;body=' + encodeURIComponent(`Meetbell, a free meeting reminder for Windows and Mac: ${vars.SITE_URL}`);

test('sendHref: an e-mail to yourself with the subject and the site\'s address', () => {
  assert.equal(B.sendHref(vars.SITE_URL), SEND);
  assert.equal(vars.SEND_HREF, SEND);
});

test('phoneSend: a row that leads to a store or the download page gets the phone\'s button and the stores it stands in for', () => {
  const both = B.phoneSend('<div class="cta"><a class="pill" href="download.html">Get Meetbell, free</a><a class="pill ghost" href="faq.html">Questions</a></div>', vars);
  assert.match(both, /^<div class="cta has-send"><!--llms-skip--><p class="send"><a class="pill" href="mailto:/);
  assert.ok(both.includes(`href="${SEND}"`));
  assert.match(both, /Or open the <a href="[^"]+\?cid=site" rel="noopener">Microsoft Store<\/a> or the <a href="https:\/\/apps\.apple\.com\/[^"]+" rel="noopener">Mac App Store<\/a>\./);
  assert.match(both, /<a class="pill get" href="download\.html">/, 'the button it stands in for is hidden on a phone');
  assert.match(both, /<a class="pill ghost" href="faq\.html">/, 'other buttons stay');
  const mac = B.phoneSend(`<div class="cta"><a class="pill ghost" href="${vars.MAC_STORE}" rel="noopener">Mac</a></div>`, vars);
  assert.match(mac, /Or open the <a href="https:\/\/apps\.apple\.com\/[^"]+" rel="noopener">Mac App Store<\/a>\./, 'only the store it stands in for');
  assert.doesNotMatch(mac, /Microsoft Store/);
  assert.match(mac, /class="pill ghost get"/);
  const none = '<div class="cta"><a class="pill" href="guides.html">More guides</a></div>';
  assert.equal(B.phoneSend(none, vars), none, 'a row with no store is left alone');
  assert.throws(() => B.phoneSend('<div class="cta"><div><a class="pill" href="download.html">x</a></div></div>', vars), /keep its buttons flat/);
});

test('every published page: each store row has the phone\'s button, kept out of llms.txt', () => {
  for (const f of fs.readdirSync(ROOT).filter((n) => n.endsWith('.html'))) {
    const html = read(f);
    for (const m of html.matchAll(/<div class="cta[^"]*">([\s\S]*?)<\/div>/g)) {
      const leadsToStore = /<a class="pill[^"]*" href="(download\.html|https:\/\/apps\.(microsoft|apple)\.com[^"]*)"/.test(m[1]);
      if (!leadsToStore) continue;
      assert.match(m[0], /^<div class="cta has-send"><!--llms-skip--><p class="send">/, `${f}: a store row with the phone's button`);
    }
  }
  assert.doesNotMatch(read('llms-full.txt'), /Send the link to my computer/);
});

test('CSS alone decides: a narrow touch screen sees the phone\'s button, others the store buttons', () => {
  const css = read('style.css');
  assert.match(css, /\.send \{\s*display: none;\s*\}/);
  const phone = css.match(/@media \(max-width: 759px\) and \(pointer: coarse\) \{([\s\S]*?)\n\}/)[1];
  assert.match(phone, /\.has-send > \.send \{\s*display: block;/);
  assert.match(phone, /\.has-send > \.get \{\s*display: none;/);
  const home = read('home.css');
  const hp = home.match(/@media \(max-width: 759px\) and \(pointer: coarse\) \{([^}]*\}[^}]*\}[^}]*\})\s*\}/)[1];
  assert.match(hp, /\.sky-hero \.act > :is\(\.btn, \.alt\), \.has-send > \.get \{ display: none; \}/);
});

test('the home: the phone\'s button in the hero, a Mac\'s filled button from a class set before the first paint', () => {
  const home = read('index.html');
  const act = home.match(/<div class="act">([\s\S]*?)<\/div>/)[1];
  assert.ok(act.indexOf('send-btn') < act.indexOf('class="btn"'), 'first in the row, for a phone\'s Tab order');
  assert.ok(act.includes(`<a class="send-btn" href="${SEND}">Send the link to my computer</a>`));
  const head = home.slice(0, home.indexOf('</head>'));
  const script = head.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(script && /navigator\.platform/.test(script[1]) && /maxTouchPoints < 2/.test(script[1]) && /classList\.add\('mac'\)/.test(script[1]), 'a Mac, not an iPad');
  assert.ok(head.indexOf('<script>') < head.indexOf('rel="preload"'), 'in the head, before the first paint');
  assert.match(head, /script-src 'sha256-[^']+' 'self'/, 'allowed by its hash');
  const css = read('home.css');
  assert.match(css, /\.mac \.sky-hero \.act > \.alt \{ order: -1; [^}]*background: #12163a; color: #fff;/);
  assert.match(css, /\.mac \.closing \.cta > \.pill\.ghost\.get \{ order: -1; background: #fff;/);
  assert.match(home, /<a class="alt" href="[^"]+" rel="noopener"><span class="on-mac">Get it from the&nbsp;<\/span>Mac App Store<\/a>/, 'a no-break space: a flex item drops a plain one');
});

test('the card to try points Join at the filled button: a phone\'s, a Mac\'s or the Microsoft Store', () => {
  assert.equal(Try.PHONE, '(max-width: 759px) and (pointer: coarse)');
  assert.equal(Try.mainButton(true, true), '.sky-hero .send-btn');
  assert.equal(Try.mainButton(false, true), '.sky-hero .alt');
  assert.equal(Try.mainButton(false, false), '.sky-hero .btn');
});

test('inner pages have no script: where they offer both stores, the two buttons weigh the same', () => {
  const row = read('download.html').match(/<div class="cta has-send">[\s\S]*?<\/div>/)[0];
  assert.match(row, /<a class="pill get" href="[^"]*apps\.microsoft\.com[^"]*"/);
  assert.match(row, /<a class="pill get" href="https:\/\/apps\.apple\.com[^"]*"/);
});
