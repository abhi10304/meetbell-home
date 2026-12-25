// _src/js/live-sky.js paints the home page's sky for the visitor's own moment with the app's own painter
// (src/widget/sky.js look, src/widget/scene.js skyAt, src/ui/astro.js sunPosition, copied into _src/js).
// What these pin, and why:
// - every word on the sky reads at 4.5:1 or better on every sky the script can paint, day, golden hour, twilight and
//   night, Sun east or west: the script picks dark or white ink and, when white needs it, a navy scrim behind the
//   words; the navigation's white keeps 4.5:1 over its own scrim;
// - the place comes from the time zone only (nothing is asked for or sent);
// - it is one same-origin file that waits for the page to load.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', '..', '_src', 'js');
const Astro = require(path.join(SRC, 'astro.js'));
const SkyScene = require(path.join(SRC, 'scene.js'));
const SkyLook = require(path.join(SRC, 'sky.js'));
const Live = require(path.join(SRC, 'live-sky.js'));

const WHITE = [255, 255, 255];

function skies() {
  const out = [];
  for (let alt = -40; alt <= 72; alt += 2) {
    for (const az of [100, 260]) out.push({ alt, az, look: SkyLook.look({ alt, az, lat: 28.6, condition: 'clear', aqi: 55 }) });
  }
  return out;
}

test('contrast follows WCAG: white on black is 21:1, equal colours 1:1', () => {
  assert.equal(Math.round(Live.contrast(WHITE, [0, 0, 0])), 21);
  assert.equal(Live.contrast([120, 120, 120], [120, 120, 120]), 1);
});

test('chooseInk: dark ink on a bright band, white with just enough navy scrim on a dark or mid one', () => {
  assert.deepEqual(Live.chooseInk([[250, 210, 160], [240, 200, 150]]).ink, 'dark');
  const night = Live.chooseInk([[10, 14, 40], [30, 40, 80]]);
  assert.equal(night.ink, 'light');
  assert.equal(night.scrim, 0);
  const mid = Live.chooseInk([[90, 110, 160], [150, 160, 200]]);
  assert.equal(mid.ink, 'light');
  assert.ok(mid.scrim > 0, 'a mid-tone sky gets a scrim');
  assert.ok(Live.contrast(WHITE, mid.backdrop) >= 4.5);
});

test('every sky the script can paint keeps the words at 4.5:1 or better, and the navigation too', () => {
  const phases = new Set();
  for (const s of skies()) {
    phases.add(s.alt < -6 ? 'night' : s.alt < 0 ? 'twilight' : s.alt < 8 ? 'golden' : 'day');
    // wherever the words begin on this layout (phones about 0.5 of the hero, desktops about 0.7)
    for (const from of [0.4, 0.55, 0.7, 0.85]) {
      const band = Live.samplePixels(SkyScene, s.look, from, 1);
      const pick = Live.chooseInk(band);
      const ink = pick.ink === 'dark' ? Live.INK : WHITE;
      for (const p of band) {
        const behind = Live.mix(p, Live.NAVY, pick.scrim);
        const c = Live.contrast(ink, behind);
        assert.ok(c >= 4.5, `alt ${s.alt} az ${s.az} from ${from}: ${pick.ink} ink on rgb(${behind.map(Math.round)}) is ${c.toFixed(2)}:1`);
      }
    }
    const top = Live.samplePixels(SkyScene, s.look, Live.TOP[0], Live.TOP[1]);
    const nav = Live.navScrim(top);
    for (const p of top) assert.ok(Live.contrast(WHITE, Live.mix(p, Live.NAVY, nav)) >= 4.5, `alt ${s.alt}: navigation`);
    assert.ok(nav >= 0.42, 'the navigation keeps at least its painted scrim');
  }
  assert.deepEqual([...phases].sort(), ['day', 'golden', 'night', 'twilight']);
});

test('the band starts just above where the words stand, never above 0.4 of the hero (the scrim at full) or below 0.9', () => {
  assert.equal(Live.bandStart(630, 900), 0.68);
  assert.equal(Live.bandStart(200, 900), 0.4);
  assert.equal(Live.bandStart(890, 900), 0.9);
  assert.equal(Live.bandStart(100, 0), 0.4, 'no height: the whole band');
});

test("a short laptop's words stand beside the plane, high in the hero: the band and the scrim start where they do", () => {
  // (max-height: 699px): the words begin about a fifth of the way down, beside the plane, not under its card
  assert.equal(Live.bandStart(130, 590, 0.12), 0.2, 'the words at 22 % of the hero: the band from 20 %');
  assert.equal(Live.bandStart(40, 590, 0.12), 0.12, 'never above the floor the page gives');
  assert.equal(Live.bandStart(130, 590), 0.4, 'without a floor, as before');
  assert.equal(Live.bandStart(130, 590, NaN), 0.4, 'a floor that is not a number counts as none');
  const css = fs.readFileSync(path.join(__dirname, '..', '..', 'home.css'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(css, /\.sky-hero\[data-ink\]::after \{[^}]*rgba\(11, 16, 48, 0\) calc\(var\(--band, 40%\) - 8%\), rgba\(11, 16, 48, var\(--scrim, 0\)\) var\(--band, 40%\)/, 'the scrim is full from the band on');
  assert.match(css, /@media \(max-height: 699px\) and \(min-width: 760px\) \{[^@]*--band-floor: 0\.12;/);
  const js = fs.readFileSync(path.join(__dirname, '..', '..', '_src', 'js', 'live-sky.js'), 'utf8');
  assert.match(js, /getPropertyValue\('--band-floor'\)/, 'the script reads the floor from the page');
  assert.match(js, /setProperty\('--band', /, 'and tells the scrim where the band starts');
});

test('the place comes from the time zone alone', () => {
  assert.deepEqual(Live.placeFor('Asia/Kolkata', 330), [28.6, 77.2]);
  assert.deepEqual(Live.placeFor('America/New_York', -300), [40.7, -74]);
  assert.deepEqual(Live.placeFor('Africa/Lagos', 60), [30, 15], 'an unknown zone: 30 degrees north, its standard offset as longitude');
  assert.deepEqual(Live.placeFor('Australia/Perth', 480), [-30, 120]);
});

test('phaseOf matches the app (night < -6 <= twilight < 0 <= golden < 8 <= day)', () => {
  assert.equal(Live.phaseOf(-7), 'night');
  assert.equal(Live.phaseOf(-3), 'twilight');
  assert.equal(Live.phaseOf(4), 'golden');
  assert.equal(Live.phaseOf(30), 'day');
});

test('the script waits for the page to load, sends nothing and reads nothing but the clock and the time zone', () => {
  const code = fs.readFileSync(path.join(SRC, 'live-sky.js'), 'utf8');
  assert.match(code, /addEventListener\('load'/);
  assert.doesNotMatch(code, /fetch\(|XMLHttpRequest|sendBeacon|navigator\.geolocation|localStorage|document\.cookie|WebSocket/);
});

test('the painter works row by row (short tasks) and samples the words\' band from those rows, the same colours as sampling afresh', () => {
  const look = SkyLook.look({ alt: 3, az: 250, lat: 28.6, condition: 'clear', aqi: 55 });
  const grid = Live.newGrid(SkyScene);
  for (let y = 0; y < grid.h; y += 7) Live.fillRows(SkyScene, look, grid, y, Math.min(grid.h, y + 7));
  for (const [from, to] of [[0.4, 1], [0.7, 1], [0, 0.16]]) assert.deepEqual(Live.gridPixels(grid, from, to), Live.samplePixels(SkyScene, look, from, to));
});

test('placeFromOffsets: the place from the clock\'s winter and summer offsets alone (no Intl, which costs a slow phone ~0.1 s to start)', () => {
  assert.deepEqual(Live.placeFromOffsets(330, 330), [28.6, 77.2], 'India');
  assert.deepEqual(Live.placeFromOffsets(0, 60), [51.5, -0.1], 'the UK');
  assert.deepEqual(Live.placeFromOffsets(60, 120), [52.5, 13.4], 'central Europe');
  assert.deepEqual(Live.placeFromOffsets(-300, -240), [40.7, -74], 'US Eastern');
  assert.deepEqual(Live.placeFromOffsets(-480, -420), [34.05, -118.2], 'US Pacific');
  assert.deepEqual(Live.placeFromOffsets(660, 600), [-33.9, 151.2], 'Sydney: summer in January');
  assert.deepEqual(Live.placeFromOffsets(540, 540), [35.7, 139.7], 'Japan');
  assert.deepEqual(Live.placeFromOffsets(60, 60), [30, 15], 'no daylight saving, unknown: 30 degrees north, the offset as longitude');
  assert.deepEqual(Live.placeFromOffsets(-180, -180), [30, -45]);
  assert.deepEqual(Live.placeFromOffsets(-120, -180), [-30, -45], 'summer time in January: the south');
});

test('timeText: the card\'s time in English 12-hour form without Intl', () => {
  assert.equal(Live.timeText(new Date(2026, 10, 8, 16, 35)), '4:35 PM');
  assert.equal(Live.timeText(new Date(2026, 10, 8, 0, 5)), '12:05 AM');
  assert.equal(Live.timeText(new Date(2026, 10, 8, 12, 0)), '12:00 PM');
});

test('W14: the hero\'s focus ring is two-tone, its outer ring the words\' ink, so it reads at 3:1 on every sky the painter can make', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', '..', 'home.css'), 'utf8').replace(/\r\n/g, '\n');
  const rule = css.match(/\.sky-hero :is\(\.btn, \.alt\):focus-visible \{([^}]*)\}/);
  assert.ok(rule, 'a focus rule for the hero\'s store button and Mac link');
  assert.match(rule[1], /outline: 3px solid var\(--sky-ink\);/);
  assert.match(rule[1], /box-shadow: 0 0 0 3px var\(--sky-ring-in\);/);
  assert.match(css, /\.sky-hero \{[^}]*--sky-ring-in: #fff;/);
  assert.match(css, /\.sky-hero\[data-ink='light'\] \{[^}]*--sky-ring-in: #12163a;/);
  assert.doesNotMatch(css, /outline-color: currentColor/);
  for (const s of skies()) {
    for (const from of [0.4, 0.7]) {
      const band = Live.samplePixels(SkyScene, s.look, from, 1);
      const pick = Live.chooseInk(band);
      const outer = pick.ink === 'dark' ? Live.INK : WHITE;
      for (const p of band) assert.ok(Live.contrast(outer, Live.mix(p, Live.NAVY, pick.scrim)) >= 3, `alt ${s.alt}: ring`);
    }
  }
});

test('shouldPaint: phones (a coarse pointer on a small screen) and machines with 4 cores or fewer keep the painted sky', () => {
  assert.equal(Live.shouldPaint({ coarse: true, width: 390, cores: 8 }), false);
  assert.equal(Live.shouldPaint({ coarse: false, width: 1440, cores: 4 }), false);
  assert.equal(Live.shouldPaint({ coarse: false, width: 1440, cores: 8 }), true);
  assert.equal(Live.shouldPaint({ coarse: true, width: 1366, cores: 8 }), true, 'a touch laptop paints');
  assert.equal(Live.shouldPaint({ coarse: false, width: 1440, cores: undefined }), false, 'unknown cores: the painted sky');
});

test('runInSlices: the work is done in slices of at most the budget, waiting between them', async () => {
  let t = 0;
  const slices = [];
  let current = 0;
  const units = Array.from({ length: 30 }, () => () => {
    t += 3;
    current += 3;
  });
  await Live.runInSlices(units, {
    now: () => t,
    wait: async () => {
      slices.push(current);
      current = 0;
    },
    budget: 12
  });
  slices.push(current);
  assert.equal(slices.reduce((a, b) => a + b, 0), 90, 'every unit ran');
  assert.ok(slices.every((s) => s <= 15), `slices ${slices.join(',')} stay within the budget plus one unit`);
  assert.ok(slices.length >= 7);
});

test("lightPlanes: the plane's pictures for the light; one with no variant keeps its own, one not loaded yet gets it later", () => {
  const pic = (ds, srcset = '') => ({ dataset: { ...ds }, srcset });
  const first = pic({ daySrcset: 'day.webp 725w', nightSrcset: 'night.webp 725w' }, 'golden.webp 725w');
  const gearUp = pic({ srcset: 'golden-gearup.webp 725w', nightSrcset: 'night-gearup.webp 725w' });
  Live.lightPlanes([first, gearUp], 'golden');
  assert.equal(first.srcset, 'golden.webp 725w', 'golden: as the page starts');
  Live.lightPlanes([first, gearUp], 'day');
  assert.equal(first.srcset, 'day.webp 725w');
  assert.equal(gearUp.dataset.srcset, 'golden-gearup.webp 725w', 'no day variant: it keeps its own');
  Live.lightPlanes([first, gearUp], 'night');
  assert.equal(first.srcset, 'night.webp 725w');
  assert.equal(gearUp.dataset.srcset, 'night-gearup.webp 725w', "not loaded yet: the page's script gives it this one");
  assert.equal(gearUp.srcset, '', 'and nothing is fetched before that');
  const loaded = pic({ nightSrcset: 'night-gearup.webp 725w' }, 'golden-gearup.webp 725w');
  Live.lightPlanes([loaded], 'twilight');
  assert.equal(loaded.srcset, 'night-gearup.webp 725w', 'already loaded: its source changes');
});

test('lightPlanes at Christmas: no everyday picture is fetched under the festive ones the stylesheet shows', () => {
  const pic = (ds, srcset = '') => ({ dataset: { ...ds }, srcset });
  const first = pic({ nightSrcset: 'plane-night-725.webp 725w' }, 'plane-golden-725.webp 725w');
  const back = pic({ daySrcset: 'plane-golden-gearup-725.webp 725w', nightSrcset: 'plane-dusk-gearup-725.webp 725w' });
  Live.lightPlanes([first, back], 'night', true);
  assert.equal(first.srcset, 'plane-golden-725.webp 725w', 'it has a source and wears Christmas already');
  assert.equal(back.srcset, 'plane-christmas-night-gearup-725.webp 725w', 'a first source, or it would stay hidden: the file it shows');
  const day = pic({ daySrcset: 'plane-golden-gearup-725.webp 725w' });
  Live.lightPlanes([day], 'day', true);
  assert.equal(day.srcset, 'plane-christmas-gearup-725.webp 725w');
});

// S-6: the page may switch its words to white only when the painted sky really is there, and the dark behind them
// must not depend on the canvas alone.
const vm = require('vm');
function runPage({ t, hostWidth, readyAfter = 0, look = 1500 }) {
  const style = () => ({ props: {}, setProperty(k, v) { this.props[k] = v; }, getPropertyValue: () => '' });
  const ctx = {
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData() {}, drawImage() {}, beginPath() {}, arc() {}, fill() {},
  };
  const fakeCanvas = () => ({ width: 0, height: 0, className: '', attrs: {}, listeners: {}, setAttribute() {}, getContext: () => ctx,
    addEventListener(n, f) { this.listeners[n] = f; } });
  const hero = { clientWidth: 1440, clientHeight: 900, offsetTop: 0, style: Object.assign(style(), { backgroundColor: '' }), dataset: {},
    querySelector: () => null, prepend(c) { this.canvas = c; }, getClientRects: () => [1] };
  const born = Date.now();
  const ready = () => Date.now() - born >= readyAfter;
  const world = { clientWidth: hostWidth, clientHeight: 900, style: Object.assign(style(), { backgroundColor: '' }), prepend(c) { this.canvas = c; }, getClientRects: () => (ready() ? [1] : []) };
  const document = {
    readyState: 'complete',
    documentElement: { dataset: {}, classList: { contains: (c) => c === 'ready' && ready() } },
    querySelector: (s) => (s === '[data-live-sky]' ? hero : s === '[data-live-sky-host]' ? world : null),
    querySelectorAll: () => [],
    createElement: () => fakeCanvas(),
  };
  const sandbox = { document, performance: { now: () => 100 }, location: { search: `?t=${t}` }, devicePixelRatio: 1, setTimeout, console,
    getComputedStyle: () => ({ getPropertyValue: () => '' }), addEventListener() {}, URLSearchParams, Date, Math, Promise, Float64Array, Uint8ClampedArray };
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  for (const f of ['astro.js', 'sky.js', 'scene.js', 'live-sky.js']) vm.runInContext(fs.readFileSync(path.join(SRC, f), 'utf8'), context, { filename: f });
  return new Promise((resolve) => setTimeout(() => resolve({ hero, world }), look));
}

test('S-6: after dark the fixed sky gets the words\' dark under its canvas, so a blank canvas never leaves white words on gold', async () => {
  const { hero, world } = await runPage({ t: '2026-12-25T22:30:00Z', hostWidth: 1440 });
  assert.equal(hero.dataset.ink, 'light', 'white ink at night');
  assert.ok(world.style.backgroundColor, 'the host carries the backdrop colour');
  assert.equal(world.style.backgroundColor, hero.style.backgroundColor);
});

test('S-6: a sky that has no pixels (a zero-size canvas) changes nothing: no ink, no phase, the golden picture stays', async () => {
  const { hero, world } = await runPage({ t: '2026-12-25T22:30:00Z', hostWidth: 0 });
  assert.equal(hero.dataset.ink, undefined);
  assert.equal(world.style.backgroundColor, '');
});

test('the live sky waits for home.js to lay the world out: never in the hero under the golden picture with white words', async () => {
  const late = await runPage({ t: '2026-12-25T22:30:00Z', hostWidth: 1440, readyAfter: 700, look: 2600 });
  assert.ok(late.world.canvas, 'the sky is in the world once it is there');
  assert.equal(late.hero.canvas, undefined);
  assert.equal(late.hero.dataset.ink, 'light');
  const never = await runPage({ t: '2026-12-25T22:30:00Z', hostWidth: 1440, readyAfter: Infinity, look: 4500 });
  assert.equal(never.hero.canvas || never.world.canvas, undefined, 'home.js never came: no sky');
  assert.equal(never.hero.dataset.ink, undefined, 'and the words stay dark on the golden picture');
});
