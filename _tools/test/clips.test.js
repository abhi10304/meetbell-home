// The flight clips (WEB-10). What these pin, and why:
// - the product is motion: one real flight (and never-miss mode with 1.2.0), recorded in the app's snap mode, self-hosted
//   as WebM and MP4, each under 1.2 MB, with a poster picture;
// - nothing but the poster loads before a visitor gets to it (preload="none"), it is muted, loops, plays inline, and has
//   the browser's own controls (a play button, and a pause for a loop longer than five seconds);
// - the home plays it while it is in view, never with reduced motion, and never against the visitor's own pause;
// - each page that shows a clip describes it in a VideoObject that points at the real files.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const B = require('../build-site.js');
const Home = require('../../_src/js/home.js');

const ROOT = B.ROOT;
const CONFIG = B.readConfig();
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');

test('every clip\'s files are here, each video under 1.2 MB, its poster a small picture', () => {
  assert.ok(Object.keys(CONFIG.clips).includes('flight'));
  for (const [id, c] of Object.entries(CONFIG.clips)) {
    for (const f of [c.webm, c.mp4]) {
      const size = fs.statSync(path.join(ROOT, f)).size;
      assert.ok(size > 10000 && size < 1200000, `${id}: ${f} is ${size} bytes`);
    }
    assert.ok(fs.statSync(path.join(ROOT, c.poster)).size < 60000, `${id}: the poster stays small`);
  }
});

test('a clip\'s figure: muted, looping, inline, nothing loaded before it is played, the browser\'s controls, WebM first', () => {
  const html = B.clipFigure(CONFIG.clips.flight);
  const video = html.match(/<video([^>]*)>/)[1];
  for (const a of [' controls', ' muted', ' loop', ' playsinline', ' preload="none"', ' width="1280"', ' height="720"', ' aria-label="']) assert.ok(video.includes(a), a);
  // SL-1: a picture stacked under the video never showed: a player with controls paints its own grey "0:00" box until played
  assert.ok(video.includes(' poster="img/clip-flight.webp"'), 'the plane shows before Play');
  assert.doesNotMatch(html, /clip-poster|<img/, 'no hidden picture under it');
  assert.doesNotMatch(video, /autoplay/, 'the home starts it from script, only in view');
  assert.ok(html.indexOf('type="video/webm"') < html.indexOf('type="video/mp4"'));
  assert.match(html, /<figcaption>[^<]+<\/figcaption><\/figure>$/);
});

test('the home, Features and the Windows page show the flight, each with its VideoObject', () => {
  // (the home shows the new 3D plane's flight, 25 Dec 2026; the inner pages the one people have today: the 3D one, and
  // Features never-miss mode's clip too, once the Microsoft Store has 1.2.0)
  const live = Boolean(CONFIG.winNext && CONFIG.winNext.live);
  const today = live ? 'flight-3d' : 'flight';
  for (const [p, id, more] of [['index.html', 'flight-3d'], ['features.html', today, live ? ['nevermiss'] : []], ['meeting-reminder-app-windows.html', today]]) {
    const html = read(p);
    assert.ok(html.includes('<video class="flight-clip"'), `${p}: the clip`);
    const objects = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])).filter((o) => o['@type'] === 'VideoObject');
    assert.deepEqual(objects.map((o) => o.contentUrl).sort(), [id, ...(more || [])].map((c) => CONFIG.siteUrl + CONFIG.clips[c].mp4).sort(), `${p}: one VideoObject a clip`);
    const v = objects.find((o) => o.contentUrl === CONFIG.siteUrl + CONFIG.clips[id].mp4);
    assert.equal(v.contentUrl, CONFIG.siteUrl + CONFIG.clips[id].mp4);
    assert.deepEqual(v.thumbnailUrl, [CONFIG.siteUrl + CONFIG.clips[id].poster]);
    assert.match(v.duration, /^PT\d+S$/);
    assert.match(v.uploadDate, /^\d{4}-\d{2}-\d{2}$/);
  }
  assert.ok(!read('index.html').includes('img/2-call.webp" srcset="img/2-call-800.webp 800w, img/2-call.webp 1600w" sizes="(max-width: 759px) calc(100vw - 64px), 600px"'), 'the clip takes the still\'s place in See it fly');
});

// The Mac recording was cut again (its frames had wrapped); the Mac page shows its own flight, not the Windows one.
test('the Mac page shows the Mac flight, with its own VideoObject', () => {
  const html = read('meeting-reminder-app-mac.html');
  assert.ok(html.includes('<source src="video/flight-mac.webm" type="video/webm" />'), 'the Mac clip');
  assert.ok(!html.includes('video/flight.webm'), 'not the Windows clip');
  const objects = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])).filter((o) => o['@type'] === 'VideoObject');
  assert.equal(objects.length, 1);
  assert.equal(objects[0].contentUrl, CONFIG.siteUrl + 'video/flight-mac.mp4');
  assert.deepEqual(objects[0].thumbnailUrl, [CONFIG.siteUrl + 'img/clip-flight-mac.webp']);
  // SW2-3: it was recorded on Windows in snap mode, the app in its Mac look over a drawn desk: it says so
  assert.match(objects[0].description, /in its Mac look, recorded from the app on a drawn Mac desktop/);
  assert.doesNotMatch(html, /real (?:flight|reminder|Meetbell reminder) on a Mac|on a real Mac/i);
});

// SW2-3: the Mac page called a clip recorded on Windows "A real flight on a Mac", and search engines and AI answers read
// a VideoObject's words as fact. A clip's words name a platform only where it was recorded (recordedOn).
const SAYS = { mac: /\bon (?:a|the) Mac\b|\bon macOS\b|\breal Mac\b/i, windows: /\bon Windows\b/i };
function claims(text) {
  return Object.keys(SAYS).filter((k) => SAYS[k].test(text));
}
test('a clip\'s words say "on a Mac" or "on Windows" only where it was recorded', () => {
  for (const [id, c] of Object.entries(CONFIG.clips)) {
    assert.ok(['windows', 'mac'].includes(c.recordedOn), `${id}: recordedOn`);
    for (const k of ['name', 'label', 'caption']) {
      for (const said of claims(c[k])) assert.equal(said, c.recordedOn, `${id}.${k} says it was recorded on ${said}: "${c[k]}"`);
    }
  }
  // the press kit's download links name each clip the same way
  for (const m of read('press.html').matchAll(/<a href="(video\/[\w-]+\.mp4)" download>([^<]*)<\/a>/g)) {
    const c = Object.values(CONFIG.clips).find((x) => x.mp4 === m[1]);
    assert.ok(c, `${m[1]} is a clip`);
    for (const said of claims(m[2])) assert.equal(said, c.recordedOn, `press.html: "${m[2]}"`);
  }
  assert.throws(() => B.checkConfig({ ...CONFIG, clips: { x: { ...CONFIG.clips.flight, recordedOn: undefined } } }), /recordedOn/);
});

// a stand-in IntersectionObserver and video
function fakes() {
  const watchers = [];
  class IO {
    constructor(cb) { this.cb = cb; this.els = []; watchers.push(this); }
    observe(el) { this.els.push(el); }
  }
  const video = () => {
    const on = {};
    const v = { paused: true, dataset: {}, played: 0, addEventListener: (t, f) => (on[t] = f) };
    v.play = () => { v.paused = false; v.played++; on.play && on.play(); return Promise.resolve(); };
    v.pause = () => { v.paused = true; on.pause && on.pause(); };
    v.userPause = () => { v.paused = true; on.pause(); };
    return v;
  };
  const see = (v, ratio) => watchers.forEach((w) => w.cb([{ target: v, isIntersecting: ratio > 0, intersectionRatio: ratio }]));
  return { IO, video, see };
}

test('watchClips: plays while half in view, pauses when it leaves, keeps the visitor\'s own pause, nothing with reduced motion', () => {
  const { IO, video, see } = fakes();
  const v = video();
  assert.ok(Home.watchClips([v], IO, false));
  see(v, 0.2);
  assert.equal(v.played, 0, 'not yet');
  see(v, 0.6);
  assert.ok(!v.paused && v.played === 1, 'in view: plays');
  see(v, 0);
  assert.ok(v.paused, 'out of view: paused');
  see(v, 0.8);
  assert.equal(v.played, 2, 'back in view: plays again');
  v.userPause();
  see(v, 0);
  see(v, 0.9);
  assert.equal(v.played, 2, 'the visitor paused it: it stays paused');
  const r = fakes();
  const w = r.video();
  assert.equal(Home.watchClips([w], r.IO, true), null, 'reduced motion: its play button only');
  assert.equal(Home.watchClips([w], undefined, false), null, 'no observer: its play button only');
});

// The audit found the video a focus stop with no ring: its box clips round its corners, so a ring outside it was cut off.
test('a focused clip shows a ring inside its own edge, on the home and the inner pages', () => {
  // Tab goes from the video on to its own controls, where :focus-visible doesn't reach (the audit and a probe at 1440 px
  // saw the host match only :focus-within then); a mouse click on the picture matches :focus and gets no ring
  assert.match(read('home.css'), /\.gallery video:is\(:focus-visible, :focus-within:not\(:focus\)\) \{ outline: 3px solid #ffd34d; outline-offset: -3px; \}/);
  assert.match(read('style.css'), /\.clip video:focus-visible,\s*\.clip video:focus-within:not\(:focus\) \{\s*outline: 3px solid #ffd34d;\s*outline-offset: -3px;/);
});

// SL-5: the press kit had no flight clip, though juries and directories want the moving plane most.
test('the press kit shows the flight, with its VideoObject, and both clips to download at their real sizes', () => {
  const html = read('press.html');
  assert.ok(html.includes('<video class="flight-clip"'), 'the clip');
  const objects = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])).filter((o) => o['@type'] === 'VideoObject');
  assert.equal(objects.length, 1);
  for (const [file, kb] of [...html.matchAll(/<a href="(video\/[\w-]+\.mp4)" download>[^<]*\(MP4, (\d+) KB\)<\/a>/g)].map((m) => [m[1], Number(m[2])])) {
    assert.equal(kb, Math.round(fs.statSync(path.join(ROOT, file)).size / 1024), `${file}: the size it says`);
  }
  assert.match(html, /href="video\/flight\.mp4" download/);
  assert.match(html, /href="video\/flight-mac\.mp4" download/);
});

// SL-14: the reduced-motion check was read once, so turning it on mid-visit left the clip playing.
test('watchClips follows reduced motion turned on or off mid-visit, and never takes that pause for the visitor\'s', () => {
  const { IO, video, see } = fakes();
  const on = {};
  const q = { matches: true, addEventListener: (t, f) => (on[t] = f) };
  const v = video();
  assert.ok(Home.watchClips([v], IO, q), 'watched, for the day it is turned off');
  see(v, 0.9);
  assert.equal(v.played, 0, 'reduced motion: not played');
  q.matches = false;
  on.change();
  assert.ok(!v.paused && v.played === 1, 'turned off: the clip in view plays');
  q.matches = true;
  on.change();
  assert.ok(v.paused, 'turned on: paused at once');
  q.matches = false;
  on.change();
  assert.equal(v.played, 2, 'that pause was the page\'s, not the visitor\'s: it plays again');
  see(v, 0);
  q.matches = true;
  on.change();
  q.matches = false;
  on.change();
  assert.ok(v.paused, 'out of view: stays paused');
  assert.equal(Home.watchClips([video()], IO, { matches: true }), null, 'a query it can\'t follow: its play button only');
});

// The home's poster (SL-1's attribute) was fetched with the page and took the home to 409 KB of its 400 KB budget.
test('the home clip\'s poster waits in data-poster until the clip is a screen away; other pages keep poster=', () => {
  const home = read('index.html').match(/<video class="flight-clip"[^>]*>/)[0];
  assert.match(home, / data-poster="img\/clip-flight-3d\.webp"/);
  assert.doesNotMatch(home, / poster=/);
  const today = CONFIG.winNext && CONFIG.winNext.live ? CONFIG.clips['flight-3d'].poster : CONFIG.clips.flight.poster;
  for (const p of ['features.html', 'meeting-reminder-app-windows.html', 'press.html']) {
    const clips = read(p).match(/<video class="flight-clip"[^>]*>/g);
    assert.ok(clips.every((c) => / poster="/.test(c) && !/data-poster/.test(c)), `${p}: every clip keeps its poster`);
    assert.ok(clips.some((c) => c.includes(` poster="${today}"`)), `${p}: ${today}`);
  }
  const watchers = [];
  class IO {
    constructor(cb, opts) { this.cb = cb; this.opts = opts; this.els = []; this.gone = []; watchers.push(this); }
    observe(el) { this.els.push(el); }
    unobserve(el) { this.gone.push(el); }
  }
  const v = { dataset: { poster: 'img/clip-flight.webp' }, poster: '' };
  const plain = { dataset: {}, poster: 'x.webp' };
  assert.equal(Home.posterNear([v, plain], IO), 1);
  assert.equal(watchers[0].opts.rootMargin, '100% 0px', 'a screen ahead');
  assert.equal(v.poster, '', 'not yet');
  watchers[0].cb([{ target: v, isIntersecting: true }]);
  assert.equal(v.poster, 'img/clip-flight.webp');
  assert.deepEqual(watchers[0].gone, [v]);
  const w = { dataset: { poster: 'p.webp' }, poster: '' };
  assert.equal(Home.posterNear([w], undefined), 0);
  assert.equal(w.poster, 'p.webp', 'no observer: at once');
});
