// _tools/site-audit.js (copied from RequestFox, same owner), the website's quality gate. What these pin:
// - its local server never serves a file outside the site folder (path
//   traversal: "..", encoded "..", absolute and drive paths);
// - judge() names every missed budget (page speed, weight, contrast, focus,
//   headings, landmarks, reflow, next step) and passes a clean page;
// - the link check finds a missing page and a missing #anchor.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { safePath, judge, linkCheck, startServer, BUDGETS } = require('../site-audit.js');

const tmpDirs = [];
test.after(() => {
  for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});
function tmp() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'meetbell-audit-'));
  tmpDirs.push(d);
  return d;
}

test('the audit server never leaves the site folder', () => {
  const root = path.resolve('/srv/site');
  assert.equal(safePath(root, '/'), path.join(root, 'index.html'));
  assert.equal(safePath(root, '/faq.html?x=1#y'), path.join(root, 'faq.html'));
  assert.equal(safePath(root, '/img/a.webp'), path.join(root, 'img', 'a.webp'));
  for (const bad of ['/../secret.txt', '/img/../../x', '/%2e%2e/x', '/..%2fx', '//etc/passwd', '/C:/Windows/win.ini', '/a%00.html', '/%E0%A4%A']) {
    assert.equal(safePath(root, bad), null, `${bad} is refused`);
  }
});

test('the audit server answers a traversal with 404 and sends the security headers', async () => {
  const root = tmp();
  fs.writeFileSync(path.join(root, 'index.html'), '<base href="https://site.example/"><p>home</p>');
  fs.writeFileSync(path.join(path.dirname(root), 'outside-secret.txt'), 'secret');
  const { server, port, base } = await startServer(root, { siteUrl: 'https://site.example/' });
  const get = (p) => new Promise((resolve) => http.get({ host: '127.0.0.1', port, path: p }, (res) => { let b = ''; res.on('data', (d) => (b += d)); res.on('end', () => resolve({ status: res.statusCode, body: b, headers: res.headers })); }));
  try {
    const home = await get('/');
    assert.equal(home.status, 200);
    assert.equal(home.headers['x-content-type-options'], 'nosniff');
    assert.ok(home.body.includes('<base href="' + base + '">'), 'the site address is served as this server');
    assert.match(home.headers['content-security-policy'], /frame-ancestors 'none'/);
    const gz = await new Promise((resolve) => http.get({ host: '127.0.0.1', port, path: '/', headers: { 'Accept-Encoding': 'gzip' } }, (res) => { res.resume(); resolve(res.headers); }));
    assert.equal(gz['content-encoding'], 'gzip', 'text is gzipped when asked, as a static host does');
    const out = await get('/../outside-secret.txt');
    assert.equal(out.status, 404);
    assert.doesNotMatch(out.body, /secret/);
  } finally {
    server.close();
    fs.rmSync(path.join(path.dirname(root), 'outside-secret.txt'), { force: true });
  }
});

const clean = () => ({
  speed: { desktop: { lcp: 400, cls: 0, tbt: 0, kb: 120, stylesheets: 1 }, mobile: { lcp: 1800, cls: 0, tbt: 0, kb: 120, stylesheets: 1 } },
  a11y: { dark: { textFails: [], uiFails: [], targetFails: [], focusProblems: [] } },
  structure: { h1: 1, skippedLevels: [], landmarks: ['banner', 'main', 'contentinfo', 'navigation'], unnamed: [], reflowWide: [], docScrollWidth: 320, vw: 320, textSpacingCut: [], animationsWithReducedMotion: 0, nextStep: true }
});

test('judge passes a clean page and names every missed budget', () => {
  assert.deepEqual(judge(clean()), []);
  const p = clean();
  p.speed.mobile.lcp = BUDGETS.lcpMs + 1;
  p.speed.desktop.cls = 0.2;
  p.speed.mobile.kb = BUDGETS.pageKB + 10;
  p.speed.mobile.stylesheets = 2;
  p.a11y.dark.textFails = [{ ratio: 3.9, text: 'muted' }];
  p.a11y.dark.focusProblems = [{}];
  p.structure.h1 = 2;
  p.structure.skippedLevels = ['H4 after H2: x'];
  p.structure.landmarks = ['main'];
  p.structure.docScrollWidth = 400;
  p.structure.nextStep = false;
  const m = judge(p).join('\n');
  for (const re of [/mobile LCP/, /desktop CLS/, /mobile weight/, /2 stylesheets/, /dark: 1 text contrast fail.*3\.9:1/, /dark: 1 focus stop/, /2 h1/, /level skipped/, /no banner landmark/, /no contentinfo landmark/, /sideways at 320/, /no next step/]) assert.match(m, re);
});

test('the link check finds a missing page and a missing anchor, and skips other sites', () => {
  const root = tmp();
  fs.writeFileSync(path.join(root, 'index.html'), '<a href="a.html#here">ok</a><a href="a.html#gone">x</a><a href="missing.html">x</a><a href="https://example.org/">ext</a><a href="#top">self</a><b id="top"></b><img src="a.html" srcset="a.html 1x, gone@2x.webp 2x">');
  fs.writeFileSync(path.join(root, 'a.html'), '<h2 id="here">Here</h2><a href="./">home</a>');
  const r = linkCheck(root);
  assert.equal(r.checked, 8);
  assert.deepEqual(r.broken.sort(), ['index.html → a.html#gone (no #gone)', 'index.html → gone@2x.webp', 'index.html → missing.html']);
});

test('the audit server sends scripts and SVG with their real types (nosniff would refuse them otherwise)', async () => {
  const root = tmp();
  fs.mkdirSync(path.join(root, 'js'));
  fs.writeFileSync(path.join(root, 'js', 'a.js'), 'var a = 1;');
  fs.writeFileSync(path.join(root, 'b.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  const { server, port } = await startServer(root);
  const type = (p) => new Promise((resolve) => http.get({ host: '127.0.0.1', port, path: p }, (res) => { res.resume(); resolve(res.headers['content-type']); }));
  try {
    assert.match(await type('/js/a.js'), /^text\/javascript/);
    assert.match(await type('/b.svg'), /^image\/svg\+xml/);
  } finally {
    server.close();
  }
});

test('medianSpeed: each number is the median of the runs, so one slow run on a busy PC is not a miss', () => {
  const { medianSpeed } = require('../site-audit.js');
  const runs = [{ lcp: 1200, cls: 0, tbt: 0, kb: 30, stylesheets: 1 }, { lcp: 6300, cls: 0.01, tbt: 280, kb: 30, stylesheets: 1 }, { lcp: 1400, cls: 0, tbt: 20, kb: 31, stylesheets: 1 }];
  assert.deepEqual(medianSpeed(runs), { lcp: 1400, cls: 0, tbt: 20, kb: 30, stylesheets: 1, runs: 3, lcpRuns: [1200, 6300, 1400] });
  assert.deepEqual(medianSpeed([{ lcp: 900, cls: 0, tbt: 5 }]), { lcp: 900, cls: 0, tbt: 5, runs: 1, lcpRuns: [900] });
});

// FIX-SITE: one dark run called the side card's Microsoft Store button "without a visible ring" (off screen, no hits),
// though it is in view and ringed; the same page and audit found nothing in two later runs. Tab's scroll can land a frame
// late on a busy PC: the audit reads such a stop again after the next frames, and still reports one that stays unseen.
test('settledFocus: a stop read off screen is read again after a frame; one that stays unseen is still reported', async () => {
  const { settledFocus } = require('../site-audit.js');
  const seq = (...answers) => { let i = 0; return async () => answers[Math.min(i++, answers.length - 1)]; };
  let waits = 0;
  const wait = async () => void waits++;
  const off = { el: 'a.pill', hits: 0, inView: false };
  const on = { el: 'a.pill', hits: 5, inView: true };
  assert.deepEqual(await settledFocus(seq(off, on), wait), on);
  assert.equal(waits, 1);
  waits = 0;
  assert.deepEqual(await settledFocus(seq(on), wait), on, 'a stop in view: read once');
  assert.equal(waits, 0);
  assert.deepEqual(await settledFocus(seq({ el: 'body' }), wait), { el: 'body' });
  assert.equal(waits, 0);
  assert.deepEqual(await settledFocus(seq(off), wait), off, 'still unseen: reported');
  assert.equal(waits, 3);
  assert.match(require('fs').readFileSync(require('path').join(__dirname, '..', 'site-audit.js'), 'utf8'), /const f = await settledFocus\(\(\) => tab\.evaluate\('__a11y\.focusInfo\(\)'\)/);
});

// SL-21: the home's weight depends on the hour (the live sky's pictures for that moment); the audit measures it at
// night and by day too, and those moments really are night and day where the live sky places a visitor in that zone.
test('the audit weighs the home at night and by day as well, and judges those moments like any run', () => {
  const { MOMENTS, MOMENT_ZONE } = require('../site-audit.js');
  const SRC = path.join(__dirname, '..', '..', '_src', 'js');
  const Astro = require(path.join(SRC, 'astro.js'));
  const Live = require(path.join(SRC, 'live-sky.js'));
  assert.equal(MOMENT_ZONE, 'Asia/Kolkata');
  const [lat, lon] = Live.placeFor(MOMENT_ZONE, 330);
  const phases = Object.fromEntries(MOMENTS['index.html'].map((m) => [m.name, Live.phaseOf(Astro.sunPosition(Date.parse(m.t), lat, lon).alt)]));
  assert.deepEqual(phases, { night: 'night', day: 'day' });
  for (const m of MOMENTS['index.html']) assert.match(m.t, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/, 'UTC, no "+" for the query to turn into a space');
  const p = clean();
  p.speed['desktop@night'] = { lcp: 400, cls: 0, tbt: 0, kb: BUDGETS.pageKB + 1, stylesheets: 1 };
  assert.match(judge(p).join('\n'), /desktop@night weight 401 KB > 400/);
});
