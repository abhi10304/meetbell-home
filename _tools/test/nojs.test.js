// The home without script. What these pin, and why:
// - js/home.js turns the world on after load (.ready: its layers; .art: their pictures) and starts the plane's drift;
//   without script none of that came, so the flight was the plane over one painted golden sky all the way down;
// - a stylesheet inside <noscript> (home-nojs.css) does what the script would, so the flight looks as it does with
//   script, and a visitor with script never loads it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const B = require('../build-site.js');

const ROOT = B.ROOT;
const CONFIG = B.readConfig();
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const home = read('index.html');
const pick = (h, re) => (h.match(re) || [])[1];
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].some((p) => fs.existsSync(p)) || !!process.env.CHROME_PATH;

// the pictures a stylesheet's rules take, for the rules whose selector passes `keep`
const urlsWhere = (css, keep) => [...new Set([...css.matchAll(/([^{}]*)\{[^}]*?url\(([^)]+)\)/g)].filter((m) => keep(m[1])).map((m) => m[2]))].sort();

test('without script the flight looks as it does with script: a no-script stylesheet turns on the world, its pictures and the drift, and costs a visitor with script nothing', () => {
  const head = pick(home, /<head>([\s\S]*?)<\/head>/);
  assert.match(head, /<link rel="stylesheet" href="home\.css" \/>[\s\S]*<noscript><link rel="stylesheet" href="home-nojs\.css" \/><\/noscript>/, 'after home.css, only inside <noscript>');
  assert.ok(CONFIG.styles.includes('home-nojs.css'), 'built from _src without its comments');
  const css = read('home.css');
  const nojs = read('home-nojs.css');
  // every golden-hour picture home.css gives the world once it is ready (.ready) or flying (.art); not the live sky's
  // other moments ([data-phase]) nor Christmas's livery (.xmas: the head's script sets it, so a page without script is
  // never Christmas, and home-nojs.css has none of its pictures)
  const withScript = urlsWhere(css, (sel) => /\.ready|\.art/.test(sel) && !/data-phase|\.xmas/.test(sel));
  assert.doesNotMatch(nojs, /christmas/, 'no Christmas without script');
  assert.ok(withScript.length >= 12, `${withScript.length} pictures`);
  assert.deepEqual(urlsWhere(nojs, () => true), withScript, 'the same pictures without script');
  assert.match(nojs, /html:not\(\.ready\) \.world > :not\(\.golden, \.sky-light\), html:not\(\.ready\) \.world\.front \{ display: block; \}/, 'the layers home.css keeps off until .ready');
  assert.match(css, /html:not\(\.ready\) \.world > :not\(\.golden, \.sky-light\), html:not\(\.ready\) \.world\.front \{ display: none; \}/, 'which a visitor with script still gets for the first paint');
  assert.match(nojs, /@media \(max-width: 759px\) \{\s*html:not\(\.ready\) \.world > :is\(\.cl\.hero-far, \.cl\.g-far2, \.cl\.d-high2, \.cl\.n-far2, \.g-mid\) \{ display: none; \}/, 'a phone shows fewer, as with script');
  assert.match(nojs, /@media \(prefers-reduced-motion: no-preference\) \{\s*\.rig \.bob \{ animation: bob 4\.8s ease-in-out; \}/, 'one drift, under five seconds, not with reduced motion');
  assert.match(nojs, /@media \(prefers-reduced-motion: no-preference\) and \(forced-colors: none\) \{\s*html:not\(\.ready\) \.deck-line \{ display: block; \}/, 'the white-out line with the veil, never where home.css hides both');
  assert.deepEqual(read('home-nojs.css').match(/\/\*[\s\S]*?\*\//g), ['/* Built by _tools/build-site.js from _src/home-nojs.css, its comments left out: edit that, not this file. */']);
});

test('in Chrome without script: the first screen\'s clouds, the deck\'s white-out with its line, dusk over the city and the drift are there', { skip: !CHROME, timeout: 600000 }, async () => {
  const { launchChrome } = require('../shoot-pages.js');
  const { startServer } = require('../site-audit.js');
  const { server, base } = await startServer(ROOT);
  const chrome = await launchChrome();
  // (the longest each read may take to come true: a loaded computer, the pictures still arriving)
  const LIMIT = 20000;
  try {
    for (const view of [{ width: 1440, height: 900 }, { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }]) {
      const tab = await chrome.open('about:blank', { theme: 'dark', ...view });
      await tab.send('Emulation.setScriptExecutionDisabled', { value: true });
      await tab.send('Page.navigate', { url: base + 'index.html' });
      // (plain evaluations, the waits here: with the page's script off, its timers and frame callbacks never run, so each
      // read is asked again every 100 ms until what it checks is there, LIMIT at most; the assertions below say what the
      // last read saw. A fixed sleep read the white-out before the scroll-driven veil had caught up, once: "(0)")
      const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
      const until = async (read, ok, place = null) => {
        const end = Date.now() + LIMIT;
        for (;;) {
          if (place) await place();
          const v = await tab.evaluate(read);
          if (ok(v) || Date.now() > end) return v;
          await sleep(100);
        }
      };
      const cs = 'const cs = (q) => getComputedStyle(document.querySelector(q));';
      const go = (q, p) => tab.evaluate(`(() => { const el = document.querySelector('${q}'); const top = el.getBoundingClientRect().top + scrollY; scrollTo(0, top - innerHeight + (el.offsetHeight + innerHeight) * ${p}); return 0; })()`);
      await until("document.readyState === 'complete'", Boolean);
      const r = await until(
        `(() => { ${cs} return { ready: document.documentElement.classList.contains('ready'), cloud: cs('.cl.hero-cloud').display + ' ' + cs('.cl.hero-cloud').backgroundImage, bob: cs('.rig .bob').animationName === 'bob' && cs('.rig .bob').animationIterationCount === '1' }; })()`,
        (v) => /^block .*golden-whole\.webp/.test(v.cloud) && v.bob,
      );
      // without script the signs are laid out as they come near (their real sizes, not the first paint's guess), so the
      // page settles as it is scrolled: one pass down first, and each place found again at every read (go)
      const height = await tab.evaluate('document.documentElement.scrollHeight');
      for (let y = 0; y < height; y += 400) {
        await tab.evaluate(`scrollTo(0, ${y}); 0`);
        await sleep(60);
      }
      Object.assign(r, await until(`(() => { ${cs} return { veil: Number(cs('.veil').opacity), line: Number(cs('.deck-line').opacity) }; })()`, (v) => v.veil > 0.8 && v.line > 0.95, () => go('#st-deck', 0.5)));
      Object.assign(
        r,
        await until(
          `(() => { ${cs} return { city: cs('.ground').display + ' ' + cs('.ground .city').backgroundImage, duskSky: Number(cs('.sky.dusk').opacity) + ' ' + cs('.sky.dusk').backgroundImage }; })()`,
          (v) => /^block .*city-(desktop|phone)\.webp/.test(v.city) && /^1 .*sky-dusk\.webp/.test(v.duskSky),
          () => go('#st-dusk', 0.6),
        ),
      );
      await tab.close();
      const v = `${view.width} x ${view.height}`;
      assert.equal(r.ready, false, 'no script ran');
      assert.match(r.cloud, /^block .*golden-whole\.webp/, `${v}: the first screen's cloud`);
      assert.ok(r.bob, `${v}: the plane drifts`);
      assert.ok(r.veil > 0.8 && r.line > 0.95, `${v}: the white-out (${r.veil}) and its line (${r.line})`);
      assert.match(r.city, /^block .*city-(desktop|phone)\.webp/, `${v}: the city`);
      assert.match(r.duskSky, /^1 .*sky-dusk\.webp/, `${v}: the dusk sky`);
    }
  } finally {
    await chrome.close();
    server.close();
  }
});
