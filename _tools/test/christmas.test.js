// The Christmas plane (WEB-17). What these pin, and why:
// - from 18 to 26 December (the app's own Christmas: themes.js, Christmas Day - 7 to + 1) the home's plane wears the app's
//   Christmas livery, every picture of its flight, with no flash of the usual plane first (a class set in the head, the
//   pictures swapped in CSS); any other day, and without script, the usual plane;
// - the festivals page shows the Christmas plane.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const B = require('../build-site.js');
const Home = require('../../_src/js/home.js');

const ROOT = B.ROOT;
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const home = read('index.html');
const inline = home.match(/<script>([\s\S]*?)<\/script>/)[1];

// the head's script on a stand-in page, on a given day; the classes it sets
function classes(day, { platform = 'Win32', touch = 0, search = '' } = {}) {
  const set = new Set();
  const sandbox = { navigator: { platform, maxTouchPoints: touch }, location: { search }, document: { documentElement: { classList: { add: (c) => set.add(c) } } }, TODAY: new Date(day) };
  assert.ok(inline.includes('new Date()'));
  vm.runInNewContext(inline.replace('new Date()', 'TODAY'), sandbox);
  return [...set];
}

test('the head\'s check: Christmas from 18 to 26 December only, ?xmas any day; a Mac, never an iPad', () => {
  assert.deepEqual(classes('2026-12-17T23:59:00'), []);
  assert.deepEqual(classes('2026-12-18T00:00:00'), ['xmas']);
  assert.deepEqual(classes('2026-12-26T23:59:00'), ['xmas']);
  assert.deepEqual(classes('2026-12-27T00:00:00'), []);
  assert.deepEqual(classes('2027-06-01T12:00:00', { search: '?xmas' }), ['xmas']);
  assert.deepEqual(classes('2027-06-01T12:00:00', { platform: 'MacIntel' }), ['mac']);
  assert.deepEqual(classes('2027-06-01T12:00:00', { platform: 'MacIntel', touch: 5 }), [], 'an iPad says MacIntel too');
});

test('every picture of the flight has its Christmas twin, in CSS for the first paint and in js/home.js for the rest', () => {
  const css = read('home.css');
  for (const cls of ['p-golden', 'p-gearup', 'p-goldgu', 'p-dusk', 'p-nightgu', 'p-night']) assert.match(css, new RegExp(String.raw`\.xmas[^{]*\.${cls}[^{]*\{ content: image-set\(url\(img/sky/plane-christmas`), cls);
  for (const f of css.matchAll(/url\((img\/sky\/plane-christmas[\w-]+\.webp)\)/g)) assert.ok(fs.existsSync(path.join(ROOT, f[1])), f[1]);
  assert.equal(Home.festive('img/sky/plane-golden-gearup-725.webp 725w, img/sky/plane-golden-gearup-1360.webp 1360w'), 'img/sky/plane-christmas-gearup-725.webp 725w, img/sky/plane-christmas-gearup-1360.webp 1360w');
  assert.equal(Home.festive('img/sky/plane-night-gearup-725.webp 725w'), 'img/sky/plane-christmas-night-gearup-725.webp 725w');
  assert.equal(Home.festive('img/sky/plane-night-1360.webp 1360w'), 'img/sky/plane-christmas-night-1360.webp 1360w');
  assert.equal(Home.festive('img/sky/plane-dusk-gearup-725.webp 725w'), 'img/sky/plane-christmas-gearup-725.webp 725w');
  assert.equal(Home.festive('img/sky/plane-day-725.webp 725w'), 'img/sky/plane-christmas-725.webp 725w');
  for (const m of home.matchAll(/data-(?:day-|night-)?srcset="([^"]+)"/g)) for (const u of Home.festive(m[1]).match(/img\/sky\/[\w-]+\.webp/g)) assert.ok(fs.existsSync(path.join(ROOT, u)), u);
  assert.doesNotMatch(read('home-nojs.css'), /christmas/, 'without script, the usual plane');
});

test('the festivals page shows the Christmas plane, with its size and words', () => {
  assert.match(read('festivals.html'), /<img src="img\/sky\/plane-christmas-725\.webp" srcset="[^"]+" sizes="[^"]+" width="1360" height="681" alt="The plane in its Christmas livery[^"]+"/);
});

// SL-10: the list said "pine green with a gold wreath", the caption "pine green and red": one wording, as the picture (the 3D plane's since 25 Dec 2026).
test('the festivals page names the Christmas plane\'s colours the same way in its list, picture and caption', () => {
  const html = read('festivals.html');
  const list = html.match(/<li><strong>Christmas:<\/strong> ([^<]+)<\/li>/)[1];
  const alt = html.match(/alt="The plane in its Christmas livery: ([^"]+)"/)[1];
  const caption = html.match(/<figcaption>Christmas, [^<]*<\/figcaption>/)[0];
  for (const words of [list, alt, caption]) for (const c of ['pine green', 'gold', 'red']) assert.ok(words.includes(c), `${c} in: ${words}`);
});
