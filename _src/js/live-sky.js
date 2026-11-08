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

  // Dark ink when it reads on the darkest pixel; else white, with the least navy scrim the brightest pixel needs.
  function chooseInk(pixels) {
    let lo = null;
    let hi = null;
    for (const p of pixels) {
      if (!lo || lum(p) < lum(lo)) lo = p;
      if (!hi || lum(p) > lum(hi)) hi = p;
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
    for (const p of pixels) if (lum(p) > lum(hi)) hi = p;
    for (let a = NAV_SCRIM; a <= 0.9001; a += 0.04) if (contrast(WHITE, mix(hi, NAVY, a)) >= NEED) return Math.round(a * 100) / 100;
    return 0.9;
  }

  const css = (c) => `rgb(${c.map(Math.round).join(', ')})`;

  function run() {
    const doc = root.document;
    const hero = doc.querySelector('[data-live-sky]');
    const { SkyLook, SkyScene, Astro } = root;
    if (!hero || !SkyLook || !SkyScene || !Astro) return;
    if (root.performance && root.performance.now() > SLOW_MS) return; // a slow load keeps the painted picture
    const q = new URLSearchParams(root.location.search);
    if (q.get('at') === 'golden') return;

    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    const [lat, lon] = placeFor(tz, -new Date(Date.UTC(2026, 0, 15)).getTimezoneOffset());
    const now = q.get('t') && !Number.isNaN(Date.parse(q.get('t'))) ? Date.parse(q.get('t')) : Date.now();
    const { alt, az } = Astro.sunPosition(now, lat, lon);
    const phase = phaseOf(alt);
    const look = SkyLook.look({ alt, az, lat, condition: 'clear', aqi: 55 });

    // the sky at a quarter of the painter's 680 x 322 with its dither, scaled up (a smooth gradient)
    const { W, WATER, skyAt, enc, rng } = SkyScene;
    const w = W / 4;
    const h = Math.ceil(WATER / 4);
    const small = doc.createElement('canvas');
    small.width = w;
    small.height = h;
    const sctx = small.getContext('2d');
    const img = sctx.createImageData(w, h);
    const dither = rng(7);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const c = skyAt(look, 4 * x + 2, 4 * y + 2);
        const i = (y * w + x) * 4;
        const n = dither() - 0.5;
        img.data[i] = enc(c[0], n);
        img.data[i + 1] = enc(c[1], n);
        img.data[i + 2] = enc(c[2], n);
        img.data[i + 3] = 255;
      }
    }
    sctx.putImageData(img, 0, 0);

    const canvas = doc.createElement('canvas');
    canvas.className = 'live-sky';
    canvas.setAttribute('aria-hidden', 'true');
    const paint = () => {
      const dpr = Math.min(1.5, root.devicePixelRatio || 1);
      canvas.width = Math.round(hero.clientWidth * dpr);
      canvas.height = Math.round(hero.clientHeight * dpr);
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
    hero.prepend(canvas);
    root.addEventListener('resize', paint);

    const pick = chooseInk(samplePixels(SkyScene, look, BAND[0], BAND[1]));
    hero.dataset.phase = phase;
    hero.dataset.sun = az < 180 ? 'east' : 'west';
    hero.dataset.ink = pick.ink;
    hero.style.setProperty('--scrim', String(pick.scrim));
    hero.style.setProperty('--nav-scrim', String(navScrim(samplePixels(SkyScene, look, TOP[0], TOP[1]))));
    hero.style.backgroundColor = css(pick.backdrop); // the colour behind the words where they read worst

    // after dark the plane has its cabin lights on; the cloud is the one for this light, mirrored when the Sun is east
    const night = phase === 'night' || phase === 'twilight';
    if (night) {
      doc.querySelectorAll('[data-night-srcset]').forEach((el) => {
        el.srcset = el.dataset.nightSrcset;
      });
    }
    const cloud = { night: 'night-moon', twilight: 'dusk', golden: 'golden', day: 'day' }[phase];
    doc.querySelectorAll('[data-cloud]').forEach((el) => {
      el.src = `img/sky/${cloud}-${el.dataset.cloud}.webp`;
    });
    doc.querySelectorAll('.flight').forEach((el) => el.classList.toggle('golden', phase === 'golden'));

    // the card's meeting starts five minutes from now, on the visitor's own clock
    const when = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(Math.floor((now + 5 * 60000) / 60000) * 60000));
    doc.querySelectorAll('[data-live-time]').forEach((el) => {
      el.textContent = el.dataset.liveTime.replace('{time}', when);
    });
  }

  function start() {
    const go = () => {
      try {
        run();
      } catch (e) {
        // the painted golden-hour picture stays
      }
    };
    const later = () => (root.requestIdleCallback ? root.requestIdleCallback(go, { timeout: 1500 }) : root.setTimeout(go, 100));
    if (root.document.readyState === 'complete') later();
    else root.addEventListener('load', later, { once: true });
  }

  return { NAVY, INK, BAND, TOP, NAV_SCRIM, placeFor, phaseOf, contrast, mix, samplePixels, chooseInk, navScrim, start };
});
