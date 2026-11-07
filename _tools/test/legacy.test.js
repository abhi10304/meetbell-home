// The old copy at https://abhi10304.github.io/meetbell-site/ (repository meetbell-site), checked from a checkout
// beside this one (../site-gh, or MEETBELL_SITE_GH). Installed apps read its version.json every day and Microsoft's
// admin approval returns to its approved.html, so nothing there may move, redirect, be blocked or change content.
// What these pin: each page names its home-domain twin as canonical (and og:url), and nothing else changed:
// no redirect, no noindex, no robots block, version.json and the files the apps and Microsoft use as they were.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { readConfig, ROOT } = require('../build-site.js');

const GH = process.env.MEETBELL_SITE_GH || path.join(ROOT, '..', 'site-gh');
const HAVE = fs.existsSync(path.join(GH, 'version.json'));
const CONFIG = readConfig();
const read = (f) => fs.readFileSync(path.join(GH, f), 'utf8').replace(/\r\n/g, '\n');

test('every page of the github.io copy names its home-domain twin as canonical and og:url', { skip: !HAVE && 'no meetbell-site checkout beside this one' }, () => {
  for (const [file, home] of [['index.html', CONFIG.siteUrl], ['privacy.html', `${CONFIG.siteUrl}privacy.html`], ['for-it.html', `${CONFIG.siteUrl}for-it.html`], ['approved.html', `${CONFIG.siteUrl}approved.html`]]) {
    const h = read(file);
    const canon = [...h.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(canon, [home], `${file}: one canonical, to ${home}`);
    const og = (h.match(/<meta property="og:url" content="([^"]+)"/) || [])[1];
    if (og) assert.equal(og, home, `${file}: og:url is the home domain`);
    assert.doesNotMatch(h, /http-equiv="refresh"|name="robots"|location\.(href|replace)\s*=|location\.replace\(/, `${file}: no redirect and no robots meta`);
  }
});

test('what the installed apps and Microsoft use is where it was, as it was', { skip: !HAVE && 'no meetbell-site checkout beside this one' }, () => {
  assert.equal(read('version.json').trim(), '{ "version": "1.1.1", "url": "https://abhi10304.github.io/meetbell-site/" }');
  assert.ok(fs.existsSync(path.join(GH, 'demo.ics')));
  assert.equal(read('google39cb00ef8223d8fe.html').trim(), 'google-site-verification: google39cb00ef8223d8fe.html');
  const approved = read('approved.html');
  assert.match(approved, /const q = new URLSearchParams\(location\.search\);/, 'approved.html still reads Microsoft\'s answer');
  assert.match(approved, /<h1 id="title">Meetbell is approved ✈<\/h1>/);
  const forIt = read('for-it.html');
  assert.match(forIt, /redirect_uri=https%3A%2F%2Fabhi10304\.github\.io%2Fmeetbell-site%2Fapproved\.html/, 'the approval link still returns to github.io');
  assert.ok(!fs.existsSync(path.join(GH, 'robots.txt')) || !/Disallow: \/\s*$/m.test(read('robots.txt')), 'nothing blocks crawlers from reading the canonicals');
});
