// The widget's sky: the city scene lit for where the Sun really is for the chosen city (src/ui/astro.js), the Moon in
// tonight's phase where it stands, and a few seconds of rain or snow when the weather turns. Nothing here runs on its
// own: the page calls look() when it renders and paint() only when the light or the weather has changed (a new
// picture, cross-faded in), and precip.play() when the weather turns; the rain stops by itself after a few seconds.
//   SkyLook.look({ alt, az, lat, condition, aqi, hour, moon }) -> how the sky, the city and the water look (pure,
//                                                               tested in test/sky.test.js)
//   SkyLook.moonInSky(moon, lat)        -> where the Moon shows in the scene, or null (pure, tested)
//   SkyLook.loadCity(base)              -> the city's data (assets/weather/city), once
//   SkyLook.paint(canvas, city, look, { moon, face })   the whole picture, 680 x 460 (src/widget/scene.js does the pixels)
//   SkyLook.drawMoon(ctx, face, moon, { cx, cy, r, day, night, scale })
//   SkyLook.precip(canvas).play(kind)   'rain' | 'drizzle' | 'storm' | 'snow', for ~4 s
(function (root) {
  /* ---------- the look, from the Sun's altitude and the weather ---------- */

  /** The part of the day the Sun's altitude makes (degrees; sunrise and sunset are at -0.833°). */
  function phaseOf(alt) {
    if (alt < -18) return 'night';
    if (alt < -12) return 'astronomical';
    if (alt < -6) return 'nautical';
    if (alt < -0.833) return 'civil';
    if (alt < 6) return 'golden';
    return 'day';
  }

  const lin = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
  };
  const srgb = (c) =>
    c.map((l) => {
      const v = Math.max(0, Math.min(1, l));
      return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
    });
  const css = (c) => `rgb(${srgb(c).join(' ')})`;
  const mix = (a, b, t) => (Array.isArray(a) ? a.map((x, i) => mix(x, b[i], t)) : a + (b - a) * t);
  const smooth = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  // The clear sky at a few altitudes of the Sun, as photographs of it look (in between, every colour is blended in
  // linear light, so the light changes smoothly as the Sun moves): zenith, the middle of the sky, the horizon away
  // from the Sun, the horizon under the Sun (glow: how much of it, spread: how wide across the picture, rise: how high
  // it climbs), the pink belt opposite the Sun in twilight, how many stars the darkness allows, the sky's light on the
  // city (amb) and the Sun's (dir).
  const CLEAR = [
    { alt: -90, zen: '#020409', mid: '#040814', hor: '#0a1124', sun: '#0a1124', glow: 0, spread: 0.55, rise: 0.22, belt: 0, stars: 1, amb: '#0b0e1a', dir: '#000000' },
    { alt: -18, zen: '#020409', mid: '#040814', hor: '#0a1124', sun: '#0a1124', glow: 0, spread: 0.55, rise: 0.22, belt: 0, stars: 1, amb: '#0b0e1a', dir: '#000000' },
    { alt: -14, zen: '#030817', mid: '#081230', hor: '#13204a', sun: '#1f2a5c', glow: 0.6, spread: 0.55, rise: 0.22, belt: 0, stars: 0.8, amb: '#0d1222', dir: '#000000' },
    { alt: -10, zen: '#061336', mid: '#0d2155', hor: '#22367a', sun: '#4b4a8f', glow: 0.75, spread: 0.55, rise: 0.2, belt: 0, stars: 0.35, amb: '#141c34', dir: '#000000' },
    { alt: -7, zen: '#0a1d52', mid: '#163279', hor: '#3a4f98', sun: '#8a6aa0', glow: 0.85, spread: 0.5, rise: 0.2, belt: 0.1, stars: 0.1, amb: '#1e2846', dir: '#000000' },
    { alt: -4.5, zen: '#0f2a78', mid: '#1f4cab', hor: '#5a78c0', sun: '#f0988a', glow: 0.95, spread: 0.55, rise: 0.24, belt: 0.25, stars: 0, amb: '#2a3a66', dir: '#000000' },
    { alt: -2, zen: '#14358a', mid: '#2e5cbc', hor: '#8296cc', sun: '#ffa070', glow: 1, spread: 0.58, rise: 0.3, belt: 0.3, stars: 0, amb: '#3a4874', dir: '#000000' },
    { alt: -0.6, zen: '#22458c', mid: '#5470b4', hor: '#b99fb6', sun: '#ffa862', glow: 1, spread: 0.62, rise: 0.48, belt: 0.3, stars: 0, amb: '#5a5470', dir: '#ff5a1e' },
    { alt: 1.5, zen: '#3a5592', mid: '#b298a8', hor: '#f2b682', sun: '#ffac4c', glow: 1, spread: 0.7, rise: 0.6, belt: 0.1, stars: 0, amb: '#8c7268', dir: '#ff8c38' },
    { alt: 4, zen: '#3c62a2', mid: '#b4aab8', hor: '#f2c48c', sun: '#ffbc5e', glow: 1, spread: 0.66, rise: 0.56, belt: 0, stars: 0, amb: '#9c887c', dir: '#ffa24c' },
    { alt: 7, zen: '#3470bd', mid: '#8aaad4', hor: '#dcd2c2', sun: '#fde0b0', glow: 0.6, spread: 0.52, rise: 0.42, belt: 0, stars: 0, amb: '#94a0b2', dir: '#ffcc94' },
    { alt: 12, zen: '#2f6ec8', mid: '#6fa0de', hor: '#bad3ec', sun: '#e6eef5', glow: 0.3, spread: 0.5, rise: 0.4, belt: 0, stars: 0, amb: '#98a8c2', dir: '#ffe4c4' },
    { alt: 25, zen: '#2867cc', mid: '#5f97e0', hor: '#b4d2f0', sun: '#d4e4f4', glow: 0.18, spread: 0.55, rise: 0.45, belt: 0, stars: 0, amb: '#a0b2cc', dir: '#fff0dc' },
    { alt: 90, zen: '#2260c9', mid: '#5a93e0', hor: '#b0d0f0', sun: '#cfe2f4', glow: 0.1, spread: 0.6, rise: 0.5, belt: 0, stars: 0, amb: '#a4b6d0', dir: '#fff4e6' },
  ];
  // cumulus: their lit tops, shaded bases and the glowing edges toward the Sun (pink after sunset, gold before it)
  const CUMULUS = [
    { alt: -90, top: '#11141c', base: '#0a0c12', rim: '#000000', rimK: 0 },
    { alt: -10, top: '#1a2138', base: '#10152a', rim: '#2a3060', rimK: 0.2 },
    { alt: -6, top: '#4a3e64', base: '#20253e', rim: '#a07090', rimK: 0.5 },
    { alt: -3, top: '#c07888', base: '#3a3858', rim: '#ff9a80', rimK: 0.8 },
    { alt: -0.5, top: '#f4a07c', base: '#5a4866', rim: '#ffb070', rimK: 1 },
    { alt: 2, top: '#ffcf9c', base: '#8a7282', rim: '#ffd8a0', rimK: 1 },
    { alt: 6, top: '#fff0d8', base: '#a8a4b0', rim: '#fff4e0', rimK: 0.7 },
    { alt: 12, top: '#ffffff', base: '#b2bacb', rim: '#ffffff', rimK: 0.4 },
    { alt: 90, top: '#ffffff', base: '#bcc4d2', rim: '#ffffff', rimK: 0.25 },
  ];
  // an overcast deck: its colour overhead and toward the horizon (at night the city's sodium and LED light on it)
  const DECK = [
    { alt: -90, top: '#1c1719', hor: '#523a2c' },
    { alt: -12, top: '#1e1a1e', hor: '#503a2e' },
    { alt: -6, top: '#2a2b38', hor: '#4a4450' },
    { alt: -2, top: '#3e4456', hor: '#5c5862' },
    { alt: 2, top: '#5c6170', hor: '#7e7a7a' },
    { alt: 8, top: '#8b919c', hor: '#a2a5aa' },
    { alt: 20, top: '#a6acb6', hor: '#bcc0c6' },
    { alt: 90, top: '#b2b8c2', hor: '#c6cad0' },
  ];
  // the glass below the picture (the tiles and the meetings sit on it): the sky's own colour, deep enough that white
  // text stays above 7:1 on it with the tiles' frosting
  const BASE = [
    { alt: -90, hi: '#070a18', lo: '#04060f' },
    { alt: -12, hi: '#0a1230', lo: '#060a1c' },
    { alt: -6, hi: '#13205a', lo: '#0b1438' },
    { alt: -2, hi: '#1f2864', lo: '#121a40' },
    { alt: 1, hi: '#3e2a52', lo: '#1f1836' },
    { alt: 5, hi: '#3c2f5a', lo: '#1e1a3e' },
    { alt: 9, hi: '#2b3c78', lo: '#18245a' },
    { alt: 14, hi: '#21478e', lo: '#152f66' },
    { alt: 90, hi: '#1e4a94', lo: '#13306c' },
  ];
  const BASE_GREY = [
    { alt: -90, hi: '#0e0f14', lo: '#08090c' },
    { alt: -6, hi: '#1c2130', lo: '#11141e' },
    { alt: 2, hi: '#373b49', lo: '#20232c' },
    { alt: 10, hi: '#3b4556', lo: '#252c3a' },
    { alt: 90, hi: '#3e4859', lo: '#272e3c' },
  ];

  /** Every value of a keyframe table at this altitude, colours in linear light. */
  function at(table, alt) {
    let i = table.findIndex((k) => k.alt >= alt);
    if (i <= 0) i = i === 0 ? 1 : table.length - 1;
    const k0 = table[i - 1];
    const k1 = table[i];
    const t = Math.max(0, Math.min(1, (alt - k0.alt) / (k1.alt - k0.alt || 1)));
    const out = {};
    for (const key of Object.keys(k0)) {
      const a = k0[key];
      const b = k1[key];
      out[key] = typeof a === 'string' ? mix(lin(a), lin(b), t) : mix(a, b, t);
    }
    return out;
  }
  /** A piecewise-linear curve [[x, y], ...] at x. */
  function curve(points, x) {
    if (x <= points[0][0]) return points[0][1];
    for (let i = 1; i < points.length; i++) {
      const [x1, y1] = points[i];
      if (x <= x1) {
        const [x0, y0] = points[i - 1];
        return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
      }
    }
    return points[points.length - 1][1];
  }

  // the weather: how much of the sky a deck covers, how many cumulus show, fog, wet streets, snow on the roofs
  const WEATHER = {
    clear: { cumulus: 0 },
    mostlyClear: { cumulus: 0.32 },
    partlyCloudy: { cumulus: 0.62 },
    cloudy: { deck: 1, dark: 1 },
    fog: { deck: 1, dark: 1.05, fog: 0.55 },
    drizzle: { deck: 1, dark: 0.78, wet: true, shafts: 0.2, precip: 'rain' },
    rain: { deck: 1, dark: 0.6, wet: true, shafts: 0.4, precip: 'rain' },
    storm: { deck: 1, dark: 0.45, wet: true, shafts: 0.55, precip: 'rain' },
    snow: { deck: 1, dark: 1.26, snow: true, precip: 'snow' },
  };

  /**
   * How the scene looks for the Sun at `alt` / `az` (degrees) over a city at latitude `lat`, in `condition`, with
   * the air quality index `aqi` (null when unknown), at local hour `hour` (for the late-night windows) and the Moon
   * ({ alt, lit } or null). Colours are linear RGB (0..1) for src/widget/scene.js; `base` and `hush` are for the page.
   */
  function look({ alt, az = 180, lat = 0, condition = 'clear', aqi = null, hour = null, moon = null }) {
    const a = Math.max(-90, Math.min(90, alt));
    const w = WEATHER[condition] || WEATHER.clear;
    const overcast = w.deck || 0;
    const k = at(CLEAR, a);
    // where the Sun is, looking toward the equator (south, or north below it): left of centre in the morning
    const rel = lat >= 0 ? (((az - 180 + 540) % 360) - 180) : (((az + 180) % 360) + 360) % 360 - 180;
    const sunX = Math.max(-0.3, Math.min(1.3, 0.5 + rel / 180));
    const morning = ((az % 360) + 360) % 360 < 180;
    // dawn is cooler and rosier than dusk (cleaner air after the night)
    let sun = k.sun;
    if (morning && a > -9 && a < 4) sun = mix(sun, lin('#ff9aa8'), 0.28 * smooth(-9, -4, a) * (1 - smooth(1, 4, a)));
    const haze = Math.max(0, Math.min(0.75, ((aqi == null ? 70 : aqi) - 50) / 250)) * (1 - 0.7 * overcast);
    const night = smooth(-4, -10, a);

    const sky = {
      zen: k.zen,
      mid: k.mid,
      hor: k.hor,
      sun,
      glow: k.glow,
      spread: k.spread,
      rise: k.rise,
      halo: 0.35 * smooth(-2, 2, a) * (1 - 0.6 * smooth(10, 40, a)),
      belt: k.belt,
      beltRgb: lin('#c08aa8'),
    };
    const hazeRgb = mix(mix(lin('#1c1612'), lin('#5a4c66'), smooth(-10, -3, a)), mix(lin('#e0b088'), lin('#c9c2b4'), smooth(3, 10, a)), smooth(-3, 1, a));

    // the light on the city: the sky's, and the Sun's once its disc is up
    const sunUp = smooth(-1.2, 2.2, a); // the disc clears the horizon's haze over a quarter of an hour
    // the Sun's light keeps its side and its height; the faces turned to us take some of it too (as if it shone from
    // over our shoulder), or a noon city looking toward the Sun would be all in its own shade
    const L = {
      x: Math.sin((rel * Math.PI) / 180) * Math.cos((a * Math.PI) / 180),
      z: 0.7 * Math.abs(Math.cos((rel * Math.PI) / 180)) * Math.cos((a * Math.PI) / 180),
      amb: k.amb,
      dir: k.dir,
      amount: sunUp * (1 - 0.92 * overcast),
      shadow: 150 * Math.max(0, 1 - a / 15) ** 1.6,
      side: 0.35 * smooth(-8, -1, a) * (1 - smooth(8, 20, a)) + 0.15 * smooth(8, 20, a),
      glint: 1.2 * smooth(0, 1.5, a) * (1 - smooth(5, 9, a)) * (1 - overcast),
      // the edges and roofs turned to a low Sun catch a line of light
      rim: (1.4 * (1 - smooth(6, 14, a)) + 0.25 * smooth(6, 14, a)) * sunUp * (1 - 0.9 * overcast),
      wall: 1,
    };
    // a bright Moon lights the night a little (and drowns the faint stars)
    const moonLight = moon && moon.alt > 0 ? Math.max(0, Math.min(1, moon.lit)) * smooth(0, 15, moon.alt) * night : 0;
    L.amb = mix(L.amb, lin('#1a2238'), 0.5 * moonLight);

    let clouds = { cumulus: (w.cumulus || 0) * (1 - overcast), deck: overcast, shafts: w.shafts || 0 };
    const cu = at(CUMULUS, a);
    clouds = { ...clouds, top: cu.top, base: cu.base, rimRgb: cu.rim, rim: cu.rimK };
    // at night the city's light reaches the clouds' bellies
    clouds.base = mix(clouds.base, lin('#5a4032'), 0.6 * night * (0.6 + haze));
    clouds.top = mix(clouds.top, lin('#2c2832'), 0.5 * night);
    if (overcast) {
      const d = at(DECK, a);
      let top = d.top.map((v) => v * w.dark);
      let hor = d.hor.map((v) => v * w.dark);
      if (w.snow) {
        // snow clouds are lit pink-orange by the city at night
        top = mix(top, lin('#3c3036'), night * 0.7);
        hor = mix(hor, lin('#86625a'), night * 0.8);
      }
      if (w.fog) hor = mix(hor, lin('#c8ccd0'), 0.5 * smooth(-2, 6, a));
      if (w.wet) top = mix(top, top.map((v, i) => v * [0.92, 0.97, 1.08][i]), 1);
      clouds.deckTop = top;
      clouds.deckHor = hor;
      // under a deck, the sky's colours are the deck's: the glass mirrors it, the far buildings fade into it
      sky.hor = hor;
      sky.mid = mix(top, hor, 0.5);
      sky.zen = top;
      sky.sun = mix(hor, sun, 0.25);
      sky.glow *= 0.15;
      sky.halo = 0;
      sky.belt = 0;
      L.amb = mix(top, hor, 0.5).map((v) => v * (w.snow ? 1.35 : 1.15));
      // under a deck a wall sees half the sky a roof (or the snow on it) does
      L.wall = 0.62;
    }

    const stars = (at(CLEAR, a).stars || 0) * (1 - 0.82 * haze) * (1 - overcast) * (1 - 0.35 * (w.cumulus || 0)) * 0.62 * (1 - 0.5 * moonLight);
    // the city's windows: homes come on through the evening and go off late; office floors are lit through the day
    // and dusk, and most are dark by night
    let windows = a < -12 ? 0.42 : curve([[-12, 0.42], [-8, 0.4], [-5, 0.34], [-2, 0.24], [0, 0.14], [3, 0.08], [8, 0.04], [90, 0.04]], a);
    let offices = curve([[-12, 0.5], [-4, 0.62], [0, 0.6], [8, 0.5], [90, 0.5]], a);
    if (hour != null) {
      windows *= curve([[0, 0.7], [1, 0.45], [4.5, 0.45], [6, 0.6], [7, 1], [22, 1], [23, 0.85], [24, 0.7]], hour);
      offices *= curve([[0, 0.14], [1, 0.1], [5, 0.1], [6.5, 0.3], [8, 1], [18, 1], [19, 0.75], [20, 0.5], [21, 0.32], [22, 0.2], [24, 0.14]], hour);
    }
    if (morning && a > -14) windows *= 0.8;
    if (overcast && a > 0) windows = Math.min(0.4, windows * 1.4);
    const emit = curve([[-6, 1], [-3, 0.9], [0, 0.7], [3, 0.4], [8, 0.12], [20, 0.06], [90, 0.06]], a) * (overcast && a > 0 ? 1.4 : 1);

    // golden hour's warm haze softens the far city more
    const golden = smooth(-1, 1, a) * (1 - smooth(6, 10, a)) * (1 - overcast);
    const aerial = (w.fog ? [0.85, 0.7, 0.45, 0.2] : w.wet ? [0.6, 0.42, 0.2, 0.05] : w.snow ? [0.55, 0.38, 0.18, 0.04] : [0.32, 0.16, 0.05, 0.01]).map(
      (f) => Math.min(0.95, f * (1 + 1.1 * haze) * (1 + 0.5 * golden)),
    );
    const base = at(overcast ? BASE_GREY : BASE, a);
    const baseHi = w.wet ? base.hi.map((v) => v * 0.8) : w.snow ? mix(base.hi, lin('#3c4a66'), 0.5 * smooth(0, 10, a)) : base.hi;
    const baseLo = w.wet ? base.lo.map((v) => v * 0.8) : base.lo;
    const water = mix(sky.hor.map((v) => v * 0.22), lin('#06101c'), 0.55);

    return {
      phase: phaseOf(a),
      alt: a,
      rel,
      morning,
      sunX,
      sunY: 322 - Math.max(-6, a) * 3.9,
      sky,
      light: L,
      stars,
      windows,
      offices,
      emit,
      lamps: smooth(3, -1, a),
      beacons: smooth(5, -2, a),
      haze,
      hazeRgb,
      lp: night * (0.14 + 0.3 * haze) * (1 - 0.5 * overcast),
      lpRgb: lin('#5a3a24'),
      cityGlow: night * (w.snow ? 1 : 0.6),
      glowRgb: lin('#3a2a1c'),
      refl: mix(sky.mid, sky.zen, 0.35),
      clouds,
      fog: w.fog || 0,
      fogRgb: sky.hor,
      wet: Boolean(w.wet),
      snow: w.snow ? 1 : 0,
      precip: w.precip || null,
      aerial,
      bloom: 0.2 + 0.4 * smooth(2, -6, a),
      water: { rgb: water, ripple: w.wet ? 2.4 : 1.3, blur: w.wet ? 1.6 : 0.9, streaks: w.wet ? 0.9 : 0.55, near: w.wet ? 0.5 : 0.3, far: w.wet ? 0.2 : 0.08 },
      base: { hi: css(baseHi), lo: css(baseLo) },
      // how much the shade behind the weather's words darkens the picture (more on a bright sky)
      hush: 0.3 + 0.34 * smooth(-6, 4, a) + 0.08 * overcast * smooth(-2, 6, a),
    };
  }

  /* ---------- the Moon (its place is pure; drawing it is for pages) ---------- */

  /**
   * Where the Moon shows in the scene, looking toward the equator as the glow does: { x, y } in % of the scene
   * (680 x 460, the river's edge at y 70 %), or null when it isn't up or is too thin to see.
   */
  function moonInSky({ alt, az, lit }, lat = 0) {
    if (!(alt > 1) || !(lit >= 0.03)) return null;
    const from = lat >= 0 ? az - 180 : ((az + 180) % 360) - 180;
    const x = Math.max(6, Math.min(94, 50 + (from * 50) / 90));
    // a gentle fisheye: the sky from the horizon to the zenith fills the picture above the river (a low Moon can
    // stand behind the towers, as a real one does)
    const y = Math.max(4, ((322 - 300 * Math.min(1, alt / 80) ** 0.6) / 460) * 100);
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
  }

  /** Draws the Moon in its phase: src/ui/moon.js (UIMoon.draw), shared with the overlay's night cloud. */
  const drawMoon = (...args) => window.UIMoon.draw(...args);

  /* ---------- the picture (pages only) ---------- */

  let cityLoad = null;
  /** The city's data from assets/weather/city, read once: its pixels exactly as stored (no colour conversion). */
  function loadCity(base = '../../assets/weather/city/') {
    if (cityLoad) return cityLoad;
    const read = async (name) => {
      const img = new Image();
      img.src = `${base}${name}.png`;
      await img.decode();
      const bmp = await createImageBitmap(img, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      const c = document.createElement('canvas');
      c.width = bmp.width;
      c.height = bmp.height;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(bmp, 0, 0);
      return ctx.getImageData(0, 0, c.width, c.height).data;
    };
    cityLoad = Promise.all(['albedo', 'shape', 'lights', 'clouds'].map(read)).then(([albedo, shape, lights, clouds]) => ({ albedo, shape, lights, clouds }));
    cityLoad.catch(() => (cityLoad = null));
    return cityLoad;
  }

  const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

  /**
   * The whole scene into `canvas` (680 x 460): the sky, the Moon, clouds and the city (src/widget/scene.js), the
   * glow of its lights, the river mirroring it all (rippled, the lights drawn into long streaks, wetter in rain),
   * and a moment of rain or snow frozen in the air. Drawn once per change; nothing here moves.
   */
  function paint(canvas, city, lk, { moon = null, face = null } = {}) {
    const { W, H, CITY_H, WATER } = root.SkyScene;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const img = ctx.createImageData(W, H);
    root.SkyScene.paintSky(img.data, lk);
    ctx.putImageData(img, 0, 0);
    if (moon && face?.naturalWidth) {
      const cx = (moon.at.x / 100) * W;
      const cy = (moon.at.y / 100) * H;
      const i = (Math.max(0, Math.min(WATER - 1, Math.round(cy))) * W + Math.max(0, Math.min(W - 1, Math.round(cx)))) * 4;
      const night = `rgb(${img.data[i]} ${img.data[i + 1]} ${img.data[i + 2]})`;
      drawMoon(ctx, face, moon, { cx, cy, r: 17, day: lk.alt > -0.833, night });
    }
    const top = ctx.getImageData(0, 0, W, CITY_H);
    const emit = new Uint8ClampedArray(W * CITY_H * 4);
    root.SkyScene.paintCity(top.data, emit, city, lk);
    ctx.putImageData(top, 0, 0);

    // the glow round every light (bloom): the lights alone, blurred small, added back
    const em = canvasOf(W, CITY_H);
    em.getContext('2d').putImageData(new ImageData(emit, W, CITY_H), 0, 0);
    if (lk.bloom > 0.05) {
      for (const [div, blur, k] of [[4, 2, 1], [2, 1, 0.55]]) {
        const small = canvasOf(W / div, Math.round(CITY_H / div));
        const sc = small.getContext('2d');
        sc.filter = `blur(${blur}px)`;
        sc.drawImage(em, 0, 0, small.width, small.height);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.min(1, lk.bloom * k);
        ctx.drawImage(small, 0, 0, W, CITY_H);
        ctx.restore();
      }
    }

    // the river: the scene mirrored about the quay, broken by ripples, a touch soft; then its own colour, deeper
    // toward us; then the lights' reflections drawn down into long streaks
    const depth = H - WATER;
    const refl = canvasOf(W, depth);
    const rc = refl.getContext('2d');
    for (let r = 0; r < depth; r++) {
      const sy = WATER - 1 - r;
      if (sy < 0) break;
      const amp = lk.water.ripple * (0.5 + r / 45);
      const dx = Math.sin(r * 0.83 + Math.sin(r * 0.21) * 2.2) * amp;
      rc.drawImage(canvas, 0, sy, W, 1, dx, r, W, 1);
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, WATER, W, depth);
    ctx.clip();
    ctx.filter = `blur(${lk.water.blur}px)`;
    ctx.drawImage(refl, 0, WATER);
    ctx.filter = 'none';
    const [wr, wg, wb] = srgb(lk.water.rgb);
    const g = ctx.createLinearGradient(0, WATER, 0, H);
    g.addColorStop(0, `rgba(${wr}, ${wg}, ${wb}, ${lk.water.far + 0.12})`);
    g.addColorStop(0.5, `rgba(${wr}, ${wg}, ${wb}, ${lk.water.near + 0.25})`);
    g.addColorStop(1, `rgba(${wr}, ${wg}, ${wb}, 0.85)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, WATER, W, depth);
    // streaks: the lights above the water, mirrored, squeezed and stretched down (a lamp becomes a long shimmer)
    const squeeze = lk.wet ? 7 : 12;
    const st = canvasOf(W, squeeze);
    const sc = st.getContext('2d');
    sc.save();
    sc.translate(0, squeeze);
    sc.scale(1, -1);
    sc.drawImage(em, 0, WATER - depth, W, depth, 0, 0, W, squeeze);
    sc.restore();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = lk.water.streaks;
    ctx.filter = 'blur(0.6px)';
    ctx.drawImage(st, 0, WATER, W, depth);
    ctx.restore();

    // a moment of rain or snow, frozen: fine slanted streaks, or flakes (the near ones big and soft)
    const r = root.SkyScene.rng(lk.precip === 'snow' ? 61 : 91);
    if (lk.precip === 'rain') {
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 0; i < 230; i++) {
        const x = r() * (W + 40) - 20;
        const y = r() * H;
        const len = 10 + r() * 16;
        ctx.strokeStyle = `rgba(214, 226, 244, ${0.08 + r() * 0.18})`;
        ctx.lineWidth = 0.7 + r() * 0.7;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - len * 0.22, y + len);
        ctx.stroke();
      }
      ctx.restore();
    } else if (lk.precip === 'snow') {
      ctx.save();
      for (let i = 0; i < 230; i++) {
        const near = r();
        const x = r() * W;
        const y = r() * H;
        const rad2 = 0.7 + near ** 2 * 3;
        ctx.filter = rad2 > 2 ? 'blur(1px)' : 'none';
        ctx.fillStyle = `rgba(255, 255, 255, ${0.55 + 0.45 * r()})`;
        ctx.beginPath();
        ctx.arc(x, y, rad2, 0, 6.283);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /* ---------- rain and snow for a few seconds (pages only) ---------- */

  const KINDS = {
    rain: { count: 70, len: [9, 16], speed: [520, 700], slant: 0.26, alpha: [0.22, 0.45], width: 1 },
    storm: { count: 90, len: [11, 18], speed: [640, 820], slant: 0.32, alpha: [0.25, 0.5], width: 1.1, flash: true },
    drizzle: { count: 40, len: [5, 9], speed: [300, 420], slant: 0.18, alpha: [0.2, 0.36], width: 0.9 },
    snow: { count: 56, size: [0.8, 2.2], speed: [22, 54], alpha: [0.55, 0.95], sway: [5, 12] },
  };
  const SECONDS = 4.2;

  function precip(canvas) {
    let frame = 0;
    function stop() {
      cancelAnimationFrame(frame);
      frame = 0;
      const ctx = canvas.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas.dispatchEvent(new Event('rest'));
    }
    function play(kind) {
      const k = KINDS[kind];
      if (!k || matchMedia('(prefers-reduced-motion: reduce)').matches) return stop();
      cancelAnimationFrame(frame);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const dpr = Math.min(1.5, devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const ctx = canvas.getContext('2d');
      const rnd = (a) => a[0] + Math.random() * (a[1] - a[0]);
      const drops = Array.from({ length: k.count }, () => ({
        x: Math.random() * (w + 40) - 20,
        y: Math.random() * h,
        len: k.len ? rnd(k.len) : 0,
        size: k.size ? rnd(k.size) : 0,
        v: rnd(k.speed),
        a: rnd(k.alpha),
        sway: k.sway ? rnd(k.sway) : 0,
        phase: Math.random() * 6.28,
      }));
      const t0 = performance.now();
      let last = t0;
      const step = (now) => {
        const t = (now - t0) / 1000;
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        if (t > SECONDS) return stop();
        // in over a third of a second, out over the last second and a bit
        const env = Math.min(1, t / 0.35, (SECONDS - t) / 1.2);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        if (k.flash && t > 1.1 && t < 1.32) {
          ctx.fillStyle = `rgba(220, 230, 255, ${0.22 * (1 - Math.abs(t - 1.2) / 0.12)})`;
          ctx.fillRect(0, 0, w, h);
        }
        if (k.len) {
          ctx.lineWidth = k.width;
          ctx.lineCap = 'round';
          for (const p of drops) {
            p.y += p.v * dt;
            p.x -= p.v * k.slant * dt;
            if (p.y - p.len > h) {
              p.y = -p.len;
              p.x = Math.random() * (w + 40) - 20 + h * k.slant;
            }
            ctx.strokeStyle = `rgba(214, 228, 255, ${p.a * env})`;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x + p.len * k.slant, p.y - p.len);
            ctx.stroke();
          }
        } else {
          for (const p of drops) {
            p.y += p.v * dt;
            if (p.y - p.size > h) p.y = -p.size;
            const x = p.x + Math.sin(t * 1.4 + p.phase) * p.sway;
            ctx.fillStyle = `rgba(255, 255, 255, ${p.a * env})`;
            ctx.beginPath();
            ctx.arc(x, p.y, p.size, 0, 6.283);
            ctx.fill();
          }
        }
        frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    }
    return { play, stop, get playing() {
      return Boolean(frame);
    } };
  }

  const api = { phaseOf, look, moonInSky, drawMoon, loadCity, paint, precip, lin, srgb };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SkyLook = api;
})(this);
