// The home page's sky, painted for the visitor's own moment with the app's own painter: src/widget/sky.js look(),
// src/widget/scene.js skyAt() and src/ui/astro.js sunPosition(), copied beside this file and joined with it into
// js/live-sky.js by the build. A progressive enhancement: the page shows its painted golden-hour picture first (the
// LCP picture), and this runs only after the page has loaded, in an idle moment, and not at all on a load that took
// more than 8 s. The place is guessed from the time zone, as the app does without a weather city; nothing is asked
// for, stored or sent. No animation: the sky is painted once (and again on a resize).
// The words take dark ink or white, whichever reads at 4.5:1 or better on this sky where they stand, with a navy
// scrim behind white when it needs one (_tools/test/live-sky.test.js checks every sky the painter can make).
// For checks: ?at=golden keeps the painted picture, ?t=<ISO time> paints another moment.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.MeetbellSky = api;
    api.start();
  }
})(this, function (root) {
  const NAVY = [11, 16, 48]; // the page's own night blue (--ink in style.css), the scrim's colour
  const INK = [18, 22, 58]; // the dark ink of the words (#12163a)
  const WHITE = [255, 255, 255];
  const BAND = [0.4, 1]; // where the words can stand, as fractions of the hero's height (phones: below the card)
  const TOP = [0, 0.16]; // under the navigation
  const NAV_SCRIM = 0.42; // the painted scrim under the navigation (style.css .sky-hero::before)
  const NEED = 4.6; // a little over WCAG's 4.5, for the dither
  const SLOW_MS = 8000;

  const ZONES = {
    'Asia/Kolkata': [28.6, 77.2],
    'Asia/Calcutta': [28.6, 77.2],
    'Europe/London': [51.5, -0.1],
    'Europe/Berlin': [52.5, 13.4],
    'Europe/Paris': [48.9, 2.35],
    'America/New_York': [40.7, -74],
    'America/Chicago': [41.9, -87.6],
    'America/Los_Angeles': [34.05, -118.2],
    'Asia/Tokyo': [35.7, 139.7],
    'Asia/Singapore': [1.35, 103.8],
    'Asia/Dubai': [25.2, 55.3],
    'Australia/Sydney': [-33.9, 151.2]
  };
  // A known zone's main city; else 30 degrees north (south in Australia and Antarctica) at the zone's standard offset.
  function placeFor(tz, stdOffsetMinutes) {
    if (ZONES[tz]) return ZONES[tz];
    return [/^(Australia|Antarctica)\//.test(tz || '') ? -30 : 30, stdOffsetMinutes / 4];
  }
  // The same guess from the clock alone: the offsets in January and July (minutes east of UTC), so no Intl has to
  // start up. A known pair names its main city; else 30 degrees north (south when summer time is in January) at the
  // standard offset as longitude.
  const OFFSETS = {
    '330,330': [28.6, 77.2],
    '0,60': [51.5, -0.1],
    '60,120': [52.5, 13.4],
    '-300,-240': [40.7, -74],
    '-360,-300': [41.9, -87.6],
    '-480,-420': [34.05, -118.2],
    '540,540': [35.7, 139.7],
    '480,480': [1.35, 103.8],
    '240,240': [25.2, 55.3],
    '660,600': [-33.9, 151.2]
  };
  function placeFromOffsets(jan, jul) {
    if (OFFSETS[`${jan},${jul}`]) return OFFSETS[`${jan},${jul}`];
    return [jan > jul ? -30 : 30, Math.min(jan, jul) / 4];
  }
  // "4:35 PM": the card's time, as the English page writes it.
  function timeText(d) {
    const h = d.getHours();
    return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  }
  const phaseOf = (alt) => (alt < -6 ? 'night' : alt < 0 ? 'twilight' : alt < 8 ? 'golden' : 'day');

  const lin = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  function contrast(a, b) {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  }
  // `over` laid on `c` at `alpha`, as the browser composites (in sRGB).
  const mix = (c, over, alpha) => c.map((v, i) => v + (over[i] - v) * alpha);

  // The sky's colours between two heights (fractions), at a quarter of the painter's resolution.
  function samplePixels(SkyScene, look, from, to) {
    const { W, WATER, skyAt, enc } = SkyScene;
    const w = W / 4;
    const h = Math.ceil(WATER / 4);
    const out = [];
    for (let y = Math.floor(h * from); y < Math.min(h, Math.ceil(h * to)); y++) {
      for (let x = 0; x < w; x++) {
        const c = skyAt(look, 4 * x + 2, 4 * y + 2);
        out.push([enc(c[0], 0), enc(c[1], 0), enc(c[2], 0)]);
      }
    }
    return out;
  }

  // The same colours, worked out a few rows at a time (each slice a short task on a slow phone) into one grid.
  function newGrid(SkyScene) {
    const w = SkyScene.W / 4;
    const h = Math.ceil(SkyScene.WATER / 4);
    return { w, h, enc: SkyScene.enc, rgb: new Float64Array(w * h * 3) };
  }
  function fillRows(SkyScene, look, grid, y0, y1) {
    for (let y = y0; y < y1; y++) {
      for (let x = 0; x < grid.w; x++) {
        const c = SkyScene.skyAt(look, 4 * x + 2, 4 * y + 2);
        const i = (y * grid.w + x) * 3;
        grid.rgb[i] = c[0];
        grid.rgb[i + 1] = c[1];
        grid.rgb[i + 2] = c[2];
      }
    }
  }
  function gridPixels(grid, from, to) {
    const enc = grid.enc;
    const out = [];
    for (let y = Math.floor(grid.h * from); y < Math.min(grid.h, Math.ceil(grid.h * to)); y++) {
      for (let x = 0; x < grid.w; x++) {
        const i = (y * grid.w + x) * 3;
        out.push([enc(grid.rgb[i], 0), enc(grid.rgb[i + 1], 0), enc(grid.rgb[i + 2], 0)]);
      }
    }
    return out;
  }

  // Dark ink when it reads on the darkest pixel; else white, with the least navy scrim the brightest pixel needs.
  function chooseInk(pixels) {
    let lo = null;
    let hi = null;
    let loL = Infinity;
    let hiL = -1;
    for (const p of pixels) {
      const l = lum(p);
      if (l < loL) [lo, loL] = [p, l];
      if (l > hiL) [hi, hiL] = [p, l];
    }
    if (contrast(INK, lo) >= NEED) return { ink: 'dark', scrim: 0, backdrop: lo };
    for (let a = 0; a <= 0.9001; a += 0.05) {
      const b = mix(hi, NAVY, a);
      if (contrast(WHITE, b) >= NEED) return { ink: 'light', scrim: Math.round(a * 100) / 100, backdrop: b };
    }
    return { ink: 'light', scrim: 0.9, backdrop: mix(hi, NAVY, 0.9) };
  }

  // The navigation is white on a scrim: at least the painted one, more if this sky's top is bright.
  function navScrim(pixels) {
    let hi = pixels[0];
    let hiL = lum(hi);
    for (const p of pixels) {
      const l = lum(p);
      if (l > hiL) [hi, hiL] = [p, l];
    }
    for (let a = NAV_SCRIM; a <= 0.9001; a += 0.04) if (contrast(WHITE, mix(hi, NAVY, a)) >= NEED) return Math.round(a * 100) / 100;
    return 0.9;
  }

  const css = (c) => `rgb(${c.map(Math.round).join(', ')})`;

  // Where the words' band starts, as a fraction of the hero: just above their top, never above the floor (BAND[0],
  // where the scrim is at full strength; a short laptop's page gives a higher one, --band-floor, as its words stand
  // beside the plane) and never below 0.9.
  function bandStart(wordsTop, heroHeight, floor = BAND[0]) {
    const top = Number.isFinite(floor) ? floor : BAND[0];
    if (!(heroHeight > 0)) return top;
    return Math.min(0.9, Math.max(top, Math.round((wordsTop / heroHeight - 0.02) * 100) / 100));
  }

  // The plane's pictures for this light: the golden ones the page starts with, the day ones, or after dark (twilight
  // too) the ones with the cabin lights on. A picture with no variant for this light keeps its own; one that has no
  // source yet gets it in data-srcset, which the page's script (js/home.js) turns into its source after load.
  // At Christmas (html.xmas) home.css dresses every picture that has a source, so those are left alone, and one that gets
  // its first source here gets the Christmas file it will show: the everyday ones were fetched and never seen (53 KB).
  function lightPlanes(pictures, phase, xmas = false) {
    const kind = phase === 'golden' ? null : phase === 'day' ? 'daySrcset' : 'nightSrcset';
    if (!kind) return;
    for (const el of pictures) {
      const set = el.dataset[kind];
      if (!set) continue;
      if (el.dataset.srcset) el.dataset.srcset = set;
      else if (!xmas) el.srcset = set;
      else if (!el.srcset) el.srcset = set.replace(/plane-(?:night|dusk)-gearup-/g, 'plane-christmas-night-gearup-').replace(/plane-(?:day|golden)-gearup-/g, 'plane-christmas-gearup-');
    }
  }

  // Where painting is worth it: not on a phone (a coarse pointer on a screen under 1024 px) and not on 4 cores or
  // fewer (or unknown); there the painted golden-hour picture stays. js/boot.js applies the same rule before it
  // fetches this file at all.
  function shouldPaint({ coarse, width, cores }) {
    if (coarse && width < 1024) return false;
    return Number(cores) > 4;
  }

  // Work done in slices of at most `budget` ms (measured with `now`), waiting (`wait`) between slices.
  async function runInSlices(units, { now, wait, budget = 12 }) {
    let start = now();
    for (const unit of units) {
      if (now() - start >= budget) {
        await wait();
        start = now();
      }
      unit();
    }
  }
  // The pause between slices: the browser's next idle moment (at most 3 s away), else the next task.
  const yieldNow = () => new Promise((resolve) => (root.requestIdleCallback ? root.requestIdleCallback(() => resolve(), { timeout: 3000 }) : root.setTimeout(resolve, 0)));
  const clock = () => (root.performance ? root.performance.now() : Date.now());

  async function run() {
    const doc = root.document;
    const hero = doc.querySelector('[data-live-sky]');
    const { SkyLook, SkyScene, Astro } = root;
    if (!hero || !SkyLook || !SkyScene || !Astro) return;
    if (root.performance && root.performance.now() > SLOW_MS) return; // a slow load keeps the painted picture
    const q = new URLSearchParams(root.location.search);
    if (q.get('at') === 'golden') return;

    const year = new Date().getFullYear();
    const [lat, lon] = placeFromOffsets(-new Date(year, 0, 15).getTimezoneOffset(), -new Date(year, 6, 15).getTimezoneOffset());
    const now = q.get('t') && !Number.isNaN(Date.parse(q.get('t'))) ? Date.parse(q.get('t')) : Date.now();
    const { alt, az } = Astro.sunPosition(now, lat, lon);
    await yieldNow();
    const phase = phaseOf(alt);
    const look = SkyLook.look({ alt, az, lat, condition: 'clear', aqi: 55 });
    await yieldNow();

    // the sky at a quarter of the painter's 680 x 322 with its dither, scaled up (a smooth gradient)
    const { enc, rng } = SkyScene;
    const grid = newGrid(SkyScene);
    const { w, h } = grid;
    await runInSlices(
      Array.from({ length: h }, (_, y) => () => fillRows(SkyScene, look, grid, y, y + 1)),
      { now: clock, wait: yieldNow }
    );
    await yieldNow();
    const small = doc.createElement('canvas');
    small.width = w;
    small.height = h;
    const sctx = small.getContext('2d');
    const img = sctx.createImageData(w, h);
    const dither = rng(7);
    await runInSlices(
      Array.from({ length: h }, (_, y) => () => {
        for (let p = y * w; p < (y + 1) * w; p++) {
          const n = dither() - 0.5;
          img.data[p * 4] = enc(grid.rgb[p * 3], n);
          img.data[p * 4 + 1] = enc(grid.rgb[p * 3 + 1], n);
          img.data[p * 4 + 2] = enc(grid.rgb[p * 3 + 2], n);
          img.data[p * 4 + 3] = 255;
        }
      }),
      { now: clock, wait: yieldNow }
    );
    sctx.putImageData(img, 0, 0);
    await yieldNow();

    const canvas = doc.createElement('canvas');
    canvas.className = 'live-sky';
    canvas.setAttribute('aria-hidden', 'true');
    // the home's sky is fixed behind the page (data-live-sky-host, in its world); where that is not drawn (reduced
    // motion), the hero carries it, as it did before
    const world = doc.querySelector('[data-live-sky-host]');
    // js/home.js lays that world out (html.ready) and may arrive after this script: painted before it, the sky would sit
    // under the golden picture with the words already white. Never laid out (3 s): the golden picture and its dark words stay
    const laidOut = () => !world || doc.documentElement.classList.contains('ready');
    for (let n = 0; n < 30 && !laidOut(); n++) await new Promise((resolve) => root.setTimeout(resolve, 100));
    if (!laidOut()) return;
    const host = world && world.getClientRects().length ? world : hero;
    const paint = () => {
      const dpr = Math.min(1.5, root.devicePixelRatio || 1);
      canvas.width = Math.round(host.clientWidth * dpr);
      canvas.height = Math.round(host.clientHeight * dpr);
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(small, 0, 0, canvas.width, canvas.height);
      if (look.stars > 0.01) {
        const r = rng(1987);
        const count = Math.round(((canvas.width * canvas.height) / (680 * 322)) * 120 * look.stars);
        for (let k = 0; k < count; k++) {
          const x = r() * canvas.width;
          const y = r() ** 1.2 * canvas.height * BAND[0] * 0.95; // stars stay above the words
          const m = r();
          ctx.globalAlpha = Math.min(1, (0.25 + 0.75 * m ** 2) * Math.min(1, look.stars * 1.6)) * (1 - y / canvas.height) ** 0.6;
          ctx.fillStyle = m > 0.92 ? '#fff4e2' : m < 0.15 ? '#dce6ff' : '#ffffff';
          ctx.beginPath();
          ctx.arc(x, y, (0.45 + 0.9 * m ** 3) * dpr, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    };
    paint();
    // a sky that was not drawn (a lost or blank canvas) must never switch the words to white: the golden picture stays
    if (!canvas.width || !canvas.height) throw new Error('no sky');
    host.prepend(canvas);
    root.addEventListener('resize', paint);
    // a 2D canvas the GPU took back (sleep / wake, a driver reset) is drawn again from the pixels kept here
    const again = () => {
      sctx.putImageData(img, 0, 0);
      paint();
    };
    canvas.addEventListener('contextrestored', again);
    small.addEventListener('contextrestored', again);
    await yieldNow();

    const words = hero.querySelector('.say');
    const band = bandStart(words ? words.offsetTop : 0, hero.clientHeight, parseFloat(root.getComputedStyle(hero).getPropertyValue('--band-floor')));
    const pick = chooseInk(gridPixels(grid, band, BAND[1]));
    // the scrim (home.css .sky-hero[data-ink]::after) is full from here on: 40 % as it always was, higher on a short laptop
    hero.style.setProperty('--band', `${Math.round(Math.min(BAND[0], band) * 100)}%`);
    hero.dataset.phase = phase;
    hero.dataset.sun = az < 180 ? 'east' : 'west';
    // the world's clouds (outside the hero) take the light from the page itself
    doc.documentElement.dataset.phase = phase;
    doc.documentElement.dataset.sun = hero.dataset.sun;
    doc.documentElement.dataset.ink = pick.ink;
    hero.dataset.ink = pick.ink;
    hero.style.setProperty('--scrim', String(pick.scrim));
    hero.style.setProperty('--nav-scrim', String(navScrim(gridPixels(grid, TOP[0], TOP[1]))));
    hero.style.backgroundColor = css(pick.backdrop); // the colour behind the words where they read worst
    // the same dark under the fixed sky itself, so a canvas that shows nothing leaves a plain dark sky, never gold
    if (host !== hero) host.style.backgroundColor = pick.ink === 'light' ? css(pick.backdrop) : '';
    await yieldNow();

    // the plane for this light: the golden picture the page starts with, the day one, or after dark its cabin lights on
    lightPlanes(doc.querySelectorAll('[data-day-srcset], [data-night-srcset]'), phase, doc.documentElement.classList.contains('xmas'));
    // the cloud for this light comes from the stylesheet (data-phase), mirrored when the Sun is east (data-sun)

    await yieldNow();
    // the card's meeting starts five minutes from now, on the visitor's own clock
    const when = timeText(new Date(Math.floor((now + 5 * 60000) / 60000) * 60000));
    doc.querySelectorAll('[data-live-time]').forEach((el) => {
      el.textContent = el.dataset.liveTime.replace('{time}', when);
    });
  }

  function start() {
    // whatever fails, the painted golden-hour picture stays
    const go = () => run().catch(() => {});
    const later = () => (root.requestIdleCallback ? root.requestIdleCallback(go, { timeout: 1500 }) : root.setTimeout(go, 100));
    if (root.document.readyState === 'complete') later();
    else root.addEventListener('load', later, { once: true });
  }

  return { NAVY, INK, BAND, TOP, NAV_SCRIM, placeFor, phaseOf, contrast, mix, samplePixels, chooseInk, navScrim, bandStart, placeFromOffsets, timeText, lightPlanes, shouldPaint, runInSlices, newGrid, fillRows, gridPixels, start };
});
