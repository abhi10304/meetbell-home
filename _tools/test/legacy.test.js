// The old copy at https://abhi10304.github.io/meetbell-site/ (repository meetbell-site), checked from a checkout
// beside this one (../site-gh, or MEETBELL_SITE_GH). Installed apps read its version.json every day and Microsoft's
// admin approval returns to its approved.html, so nothing there may move, redirect, be blocked or change content.
// What these pin: each page names its home-domain twin as canonical (and og:url), and nothing else changed:
// no redirect, no robots block, noindex only on approved.html (whose home twin is noindex), version.json and the files the apps and Microsoft use as they were.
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
    assert.doesNotMatch(h, /http-equiv="refresh"|location\.(href|replace)\s*=|location\.replace\(/, `${file}: no redirect`);
    // GAP 7: approved.html is canonical to the home's approved.html, which is noindex, so it says noindex too (still
    // crawlable: no robots.txt block); the other three have no robots meta, so search engines follow their canonicals.
    const robots = [...h.matchAll(/<meta name="robots" content="([^"]*)"/g)].map((m) => m[1]);
    assert.deepEqual(robots, file === 'approved.html' ? ['noindex'] : [], `${file}: robots meta`);
    assert.equal((h.match(/name="robots"/g) || []).length, robots.length, `${file}: every robots meta in the usual form`);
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

// The privacy policy is the same text in both repositories: the stores, Google's verification and installed apps point
// at one or the other. Compared as the words a reader sees, from its heading to its contact line.
const policyText = (h) => {
  const B = require('../build-site.js');
  const from = h.indexOf('<h1>Privacy policy</h1>');
  const mark = '<p>Questions: <a href="mailto:elyxaj@gmail.com">elyxaj@gmail.com</a></p>';
  assert.ok(from >= 0 && h.indexOf(mark) > from, 'the policy has its heading and its contact line');
  return B.htmlToText(h.slice(from, h.indexOf(mark) + mark.length).replace(/&#37;/g, '%'));
};
test('the privacy policy says the same words in both repositories', { skip: !HAVE && 'no meetbell-site checkout beside this one' }, () => {
  const mine = policyText(fs.readFileSync(path.join(ROOT, 'privacy.html'), 'utf8').replace(/\r\n/g, '\n'));
  assert.equal(policyText(read('privacy.html')), mine);
});

// Google's verification read these paragraphs: they change only on purpose, word for word, in both copies.
test("the privacy policy keeps Google's Limited Use words exactly", () => {
  const B = require('../build-site.js');
  const text = B.htmlToText(fs.readFileSync(path.join(ROOT, 'privacy.html'), 'utf8'));
  for (const s of [
    "Meetbell's use and transfer of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements. Google Calendar data is used only on your computer: to show your reminders, the widget, your boarding pass and landing report, and to address a “running late” message that you choose to send. It is not stored on any server, not used for advertising, not sold, not used to train AI models, and not read by people. It is protected as described in How your data is protected.",
    "Meetbell treats your calendar events, sign-in tokens, app passwords and calendar links as sensitive data, including all Google user data, and protects them with these mechanisms:",
    "Least access. Meetbell asks Google only for your name and e-mail address and for read-only access to your calendar events and list of calendars (calendar.events.readonly and calendar.calendarlist.readonly), and Microsoft only for read-only calendar access (Calendars.Read). It can't change, send or delete anything. If you untick calendar access on Google's consent page, Meetbell gives the sign-in back to Google at once.",
    'No human access. No person, including the developer, reads your Google user data. It is never sold, shared, or used for advertising or to train AI models.'
  ]) assert.ok(text.includes(s), s.slice(0, 60));
});

test("the github.io copy: its home sends people to the new site, and its IT page says what the new site's says", { skip: !HAVE && 'no meetbell-site checkout beside this one' }, () => {
  const B = require('../build-site.js');
  const index = read('index.html');
  assert.match(index, new RegExp(`<a class="pill" href="${CONFIG.siteUrl}">`), 'one button to the new home');
  assert.doesNotMatch(B.htmlToText(index), /Free for Windows 10 and 11|on its way/, 'no Windows-only or "Mac on its way" words');
  const itText = (h) => {
    const from = h.indexOf('<h1>Meetbell for IT administrators</h1>');
    const mark = '<p>Abhishek Johri, <a href="mailto:elyxaj@gmail.com">elyxaj@gmail.com</a></p>';
    return B.htmlToText(h.slice(from, h.indexOf(mark) + mark.length).replace(/&#37;/g, '%'));
  };
  assert.equal(itText(read('for-it.html')), itText(fs.readFileSync(path.join(ROOT, 'for-it.html'), 'utf8')));
  for (const f of ['policy/Meetbell.admx', 'policy/en-US/Meetbell.adml', 'policy/mac/Meetbell.mobileconfig']) {
    assert.equal(read(f), fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n'), `${f}: the same template in both copies`);
  }
  for (const m of read('for-it.html').matchAll(/href="(?!https?:|mailto:|#)([^"#]+)/g)) assert.ok(fs.existsSync(path.join(GH, m[1])), `for-it.html links ${m[1]}, which is there`);
});

// SL-17: on a phone the github.io home's lead was six centered lines; under 600 px it reads from its start.
// SL-26: then the icon, heading, button and small lines stayed centered beside it: the whole hero takes one alignment.
test("the github.io home's hero reads from its start on a phone, all of it", { skip: !HAVE && 'no meetbell-site checkout beside this one' }, () => {
  assert.match(read('index.html'), /<div class="hero">\s*<img class="icon"[\s\S]*?<h1>[\s\S]*?<p class="lead">[\s\S]*?<a class="pill"[\s\S]*?<p class="muted small">/);
  const css = read('style.css');
  assert.match(css, /\.hero \{\s*text-align: center;/, 'the hero is centered on a computer');
  const phone = css.match(/@media \(max-width: 599px\) \{([\s\S]*?)\n\}/);
  assert.ok(phone, 'a phone rule');
  assert.match(phone[1], /(^|\n)\s*\.hero \{\s*text-align: start;\s*\}/, 'the whole hero from its start');
  assert.match(phone[1], /\.hero \.icon \{\s*margin-inline: 0;\s*\}/, 'the icon at the start too');
  for (const m of phone[1].matchAll(/([^{}]+)\{([^}]*)\}/g)) assert.doesNotMatch(m[2], /text-align: center/, `${m[1].trim()}: nothing centered again on a phone`);
});
