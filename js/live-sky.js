// Built by _tools/build-site.js from js/astro.js, js/scene.js, js/sky.js, js/live-sky.js, js/try-card.js: edit those, not this file.
// Just enough astronomy to find festival days in any year, without date tables:
// the Sun's and the Moon's ecliptic longitudes (J. Meeus, "Astronomical Algorithms", ch. 25 and 47), and from
// them the Hindu calendar's tithi (lunar day), nakshatra and sidereal (Lahiri) sun sign.
// Accuracy is a few arc-seconds for the Sun and ~10" for the Moon: tithi boundaries within about a minute,
// far finer than the one-day resolution festivals need. No Electron here so it can be unit tested.
// It lives in src/ui so pages may load it (app:// serves src/ui to them); src/astro.js re-exports it for the main
// process and the tests. The same file gives the widget its real sky: where the Sun and the Moon stand for a city (altitude, azimuth), the
// Moon's phase and which way its bright side faces (ch. 12, 13, 14, 47, 48). It loads in Node (require) and, as a
// plain script, in the widget page (window.Astro), which can't require anything.
(function (root) {

const DEG = Math.PI / 180;
const norm = (x) => ((x % 360) + 360) % 360;
const sin = (d) => Math.sin(d * DEG);

/** Julian centuries of Terrestrial Time since J2000.0 for a JS timestamp (ΔT ≈ 69 s + 0.3 s per year after 2024). */
function centuries(ms) {
  const year = 1970 + ms / 31557600000;
  const deltaT = 69 + Math.max(0, year - 2024) * 0.3;
  return (ms / 86400000 + 2440587.5 + deltaT / 86400 - 2451545) / 36525;
}

/** The Sun's true geometric longitude, degrees (Meeus 25, low precision). */
function sunLongitude(ms) {
  const T = centuries(ms);
  const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
  const M = 357.52911 + 35999.05029 * T - 0.0001537 * T * T;
  const C =
    (1.914602 - 0.004817 * T - 0.000014 * T * T) * sin(M) + (0.019993 - 0.000101 * T) * sin(2 * M) + 0.000289 * sin(3 * M);
  return norm(L0 + C - 0.00569); // with aberration, as seen
}

// Meeus table 47.A: periodic terms for the Moon's longitude [D, M, M', F, coefficient in 1e-6 degrees]
const MOON = [
  [0, 0, 1, 0, 6288774], [2, 0, -1, 0, 1274027], [2, 0, 0, 0, 658314], [0, 0, 2, 0, 213618], [0, 1, 0, 0, -185116],
  [0, 0, 0, 2, -114332], [2, 0, -2, 0, 58793], [2, -1, -1, 0, 57066], [2, 0, 1, 0, 53322], [2, -1, 0, 0, 45758],
  [0, 1, -1, 0, -40923], [1, 0, 0, 0, -34720], [0, 1, 1, 0, -30383], [2, 0, 0, -2, 15327], [0, 0, 1, 2, -12528],
  [0, 0, 1, -2, 10980], [4, 0, -1, 0, 10675], [0, 0, 3, 0, 10034], [4, 0, -2, 0, 8548], [2, 1, -1, 0, -7888],
  [2, 1, 0, 0, -6766], [1, 0, -1, 0, -5163], [1, 1, 0, 0, 4987], [2, -1, 1, 0, 4036], [2, 0, 2, 0, 3994],
  [4, 0, 0, 0, 3861], [2, 0, -3, 0, 3665], [0, 1, -2, 0, -2689], [2, 0, -1, 2, -2602], [2, -1, -2, 0, 2390],
  [1, 0, 1, 0, -2348], [2, -2, 0, 0, 2236], [0, 1, 2, 0, -2120], [0, 2, 0, 0, -2069], [2, -2, -1, 0, 2048],
  [2, 0, 1, -2, -1773], [2, 0, 0, 2, -1595], [4, -1, -1, 0, 1215], [0, 0, 2, 2, -1110], [3, 0, -1, 0, -892],
  [2, 1, 1, 0, -810], [4, -1, -2, 0, 759], [0, 2, -1, 0, -713], [2, 2, -1, 0, -700], [2, 1, -2, 0, 691],
  [2, -1, 0, -2, 596], [4, 0, 1, 0, 549], [0, 0, 4, 0, 537], [4, -1, 0, 0, 520], [1, 0, -2, 0, -487],
  [2, 1, 0, -2, -399], [0, 0, 2, -2, -381], [1, 1, 1, 0, 351], [3, 0, -2, 0, -340], [4, 0, -3, 0, 330],
  [2, -1, 2, 0, 327], [0, 2, 1, 0, -323], [1, 1, -1, 0, 299], [2, 0, 3, 0, 294],
];

/** The Moon's geometric longitude, degrees (Meeus 47). */
function moonLongitude(ms) {
  const T = centuries(ms);
  const T2 = T * T;
  const T3 = T2 * T;
  const T4 = T3 * T;
  const Lp = 218.3164477 + 481267.88123421 * T - 0.0015786 * T2 + T3 / 538841 - T4 / 65194000;
  const D = 297.8501921 + 445267.1114034 * T - 0.0018819 * T2 + T3 / 545868 - T4 / 113065000;
  const M = 357.5291092 + 35999.0502909 * T - 0.0001536 * T2 + T3 / 24490000;
  const Mp = 134.9633964 + 477198.8675055 * T + 0.0087414 * T2 + T3 / 69699 - T4 / 14712000;
  const F = 93.272095 + 483202.0175233 * T - 0.0036539 * T2 - T3 / 3526000 + T4 / 863310000;
  const E = 1 - 0.002516 * T - 0.0000074 * T2;
  let sum = 0;
  for (const [d, m, mp, f, c] of MOON) {
    const e = Math.abs(m) === 1 ? E : Math.abs(m) === 2 ? E * E : 1;
    sum += c * e * sin(d * D + m * M + mp * Mp + f * F);
  }
  const A1 = 119.75 + 131.849 * T;
  const A2 = 53.09 + 479264.29 * T;
  sum += 3958 * sin(A1) + 1962 * sin(Lp - F) + 318 * sin(A2);
  return norm(Lp + sum / 1e6);
}

/** Lahiri ayanamsa (degrees): tropical minus sidereal longitude. */
function ayanamsa(ms) {
  const years = (ms - Date.UTC(2000, 0, 1, 12)) / 31557600000;
  return 23.853 + (50.29 / 3600) * years;
}

const elongation = (ms) => norm(moonLongitude(ms) - sunLongitude(ms));
/** Tithi 1–30 (1–15 bright half ending at the full moon, 16–30 dark half ending at the new moon). */
const tithi = (ms) => Math.floor(elongation(ms) / 12) + 1;
/** Sidereal sign 0–11 (0 = Mesha / Aries … 11 = Meena / Pisces). */
const sunSign = (ms) => Math.floor(norm(sunLongitude(ms) - ayanamsa(ms)) / 30);
/** Nakshatra 1–27 (13 = Hasta, 22 = Shravana / Thiruvonam). */
const nakshatra = (ms) => Math.floor(norm(moonLongitude(ms) - ayanamsa(ms)) / (360 / 27)) + 1;

/** The moment of the next new moon after `ms` (elongation crossing 0°), to about a minute. */
function nextNewMoon(ms) {
  let t = ms;
  // step forward until the elongation wraps from ~360° to ~0°
  let prev = elongation(t);
  for (;;) {
    const next = elongation(t + 86400000);
    if (next < prev) break;
    prev = next;
    t += 86400000;
  }
  let lo = t;
  let hi = t + 86400000;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (elongation(mid) > 180) lo = mid;
    else hi = mid;
  }
  return hi;
}

/* ---------- the sky over a city: for the widget's scene ---------- */

const cos = (d) => Math.cos(d * DEG);
const tan = (d) => Math.tan(d * DEG);
const asin = (x) => Math.asin(Math.max(-1, Math.min(1, x))) / DEG;
const atan2 = (y, x) => Math.atan2(y, x) / DEG;

// Meeus table 47.B, the larger terms for the Moon's latitude [D, M, M', F, coefficient in 1e-6 degrees]
const MOON_LAT = [
  [0, 0, 0, 1, 5128122], [0, 0, 1, 1, 280602], [0, 0, 1, -1, 277693], [2, 0, 0, -1, 173237], [2, 0, -1, 1, 55413],
  [2, 0, -1, -1, 46271], [2, 0, 0, 1, 32573], [0, 0, 2, 1, 17198], [2, 0, 1, -1, 9266], [0, 0, 2, -1, 8822],
  [2, -1, 0, -1, 8216], [2, 0, -2, -1, 4324], [2, 0, 1, 1, 4200], [2, 1, 0, -1, -3359], [2, -1, -1, 1, 2463],
  [2, -1, 0, 1, 2211], [2, -1, -1, -1, 2065], [0, 1, -1, -1, -1870], [4, 0, -1, -1, 1828], [0, 1, 0, 1, -1794],
  [0, 0, 0, 3, -1749], [0, 1, -1, 1, -1565], [1, 0, 0, 1, -1491], [0, 1, 1, 1, -1475], [0, 1, 1, -1, -1410],
  [0, 1, 0, -1, -1344], [1, 0, 0, -1, -1335], [0, 0, 3, 1, 1107], [4, 0, 0, -1, 1021], [4, 0, -1, 1, 833],
];
// the larger terms for its distance [D, M, M', F, coefficient in metres]
const MOON_DIST = [[0, 0, 1, 0, -20905355], [2, 0, -1, 0, -3699111], [2, 0, 0, 0, -2955968], [0, 0, 2, 0, -569925], [0, 1, 0, 0, 48888], [2, 0, -2, 0, 246158]];

/** The Moon's ecliptic latitude (degrees) and distance (km), Meeus 47 (the larger terms: ~0.01° and ~50 km). */
function moonLatDist(ms) {
  const T = centuries(ms);
  const Lp = 218.3164477 + 481267.88123421 * T;
  const D = 297.8501921 + 445267.1114034 * T;
  const M = 357.5291092 + 35999.0502909 * T;
  const Mp = 134.9633964 + 477198.8675055 * T;
  const F = 93.272095 + 483202.0175233 * T;
  const E = 1 - 0.002516 * T - 0.0000074 * T * T;
  const e = (m) => (Math.abs(m) === 1 ? E : Math.abs(m) === 2 ? E * E : 1);
  let b = 0;
  for (const [d, m, mp, f, c] of MOON_LAT) b += c * e(m) * sin(d * D + m * M + mp * Mp + f * F);
  const A1 = 119.75 + 131.849 * T;
  const A3 = 313.45 + 481266.484 * T;
  b += -2235 * sin(Lp) + 382 * sin(A3) + 175 * sin(A1 - F) + 175 * sin(A1 + F) + 127 * sin(Lp - Mp) - 115 * sin(Lp + Mp);
  let r = 0;
  for (const [d, m, mp, f, c] of MOON_DIST) r += c * e(m) * cos(d * D + m * M + mp * Mp + f * F);
  return { lat: b / 1e6, km: 385000.56 + r / 1000 };
}

/** Ecliptic (longitude, latitude) -> equatorial right ascension and declination, degrees (Meeus 13.3, 13.4). */
function equatorial(lon, lat, ms) {
  const eps = 23.439291 - 0.0130042 * centuries(ms);
  return {
    ra: norm(atan2(sin(lon) * cos(eps) - tan(lat) * sin(eps), cos(lon))),
    dec: asin(sin(lat) * cos(eps) + cos(lat) * sin(eps) * sin(lon)),
  };
}

/** Greenwich mean sidereal time, degrees (Meeus 12.4). */
function sidereal(ms) {
  const d = ms / 86400000 + 2440587.5 - 2451545;
  const T = d / 36525;
  return norm(280.46061837 + 360.98564736629 * d + 0.000387933 * T * T);
}

/** Where a body at (ra, dec) stands for an observer: altitude, azimuth (from north, through east), hour angle. */
function horizontal({ ra, dec }, ms, lat, lon) {
  const H = norm(sidereal(ms) + lon - ra);
  const alt = asin(sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(H));
  const az = norm(atan2(sin(H), cos(H) * sin(lat) - tan(dec) * cos(lat)) + 180);
  return { alt, az, H };
}

/** The Sun for a city: { alt, az } in degrees (geometric: it rises and sets at -0.833°, refraction included). */
function sunPosition(ms, lat, lon) {
  const { alt, az } = horizontal(equatorial(sunLongitude(ms), 0, ms), ms, lat, lon);
  return { alt, az };
}

/**
 * The Moon for a city: { alt, az } (seen from the ground), `lit` (0–1, the share of the disc lit), `waxing`, and two
 * angles measured from straight up (the zenith) turning toward the left (east on the sky), so that on a screen the
 * direction is (-sin a, -cos a): `limb`, where its bright side faces, and `north`, where the sky's north is (to turn
 * its face). Meeus 48.4, 48.5 and 14.1.
 */
function moonPosition(ms, lat, lon) {
  const { lat: beta, km } = moonLatDist(ms);
  const lambda = moonLongitude(ms);
  const moon = equatorial(lambda, beta, ms);
  const sun = equatorial(sunLongitude(ms), 0, ms);
  const { alt, az, H } = horizontal(moon, ms, lat, lon);
  // seen from the ground rather than the Earth's centre it stands up to a degree lower (horizontal parallax)
  const parallax = asin(6378.14 / km);
  const dra = sun.ra - moon.ra;
  const elong = Math.acos(Math.max(-1, Math.min(1, sin(sun.dec) * sin(moon.dec) + cos(sun.dec) * cos(moon.dec) * cos(dra)))) / DEG;
  const phase = atan2(149598000 * sin(elong), km - 149598000 * cos(elong)); // the Sun-Moon-Earth angle
  const chi = atan2(cos(sun.dec) * sin(dra), sin(sun.dec) * cos(moon.dec) - cos(sun.dec) * sin(moon.dec) * cos(dra));
  const q = atan2(sin(H), tan(lat) * cos(moon.dec) - sin(moon.dec) * cos(H));
  return {
    alt: alt - parallax * cos(alt),
    az,
    lit: (1 + cos(phase)) / 2,
    waxing: norm(lambda - sunLongitude(ms)) < 180,
    limb: norm(chi - q),
    north: norm(-q),
  };
}

const api = { sunLongitude, moonLongitude, ayanamsa, elongation, tithi, sunSign, nakshatra, nextNewMoon, sunPosition, moonPosition };
if (typeof module === 'object' && module.exports) module.exports = api;
else root.Astro = api;
})(this);

// The widget's city under the real sky, drawn pixel by pixel from the data tools/make_skylines.py makes
// (assets/weather/city): the sky's colours for the Sun's altitude, its glow on the Sun's side, stars, the clouds the
// weather calls for, and every surface of the city lit by its own facing (east faces at sunrise, west faces at
// sunset, low floors in shadow while tops still catch the light), its windows lighting up one by one after sunset,
// snow on its roofs, rain on its glass. Pure: it fills plain arrays, so test/sky.test.js can run it in Node; the page
// (sky.js `paint`) puts the result on a canvas once, when the light or the weather changes, and adds the water and
// the bloom. `look` comes from SkyLook.look().
//   SkyScene.paintSky(out, look)                       rows 0..WATER of an RGBA W x H buffer
//   SkyScene.paintCity(out, emit, maps, look)           clouds, then the city over it (emit: its lights alone)
//   SkyScene.skyAt(look, x, y)                         one pixel of the clear sky, linear RGB (tests)
(function (root) {
  const W = 680;
  const H = 460;
  const CITY_H = 330; // rows the city data covers
  const BASE = 316; // where the buildings stand
  const WATER = 322; // the river's edge
  const GLASS = 1;
  const TREE = 2;
  const STONE = 3;

  /* ---------- colour ---------- */

  const toLin = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const c = i / 255;
    toLin[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }
  const LUT = 4096;
  const toSrgb = new Uint8ClampedArray(LUT + 1);
  for (let i = 0; i <= LUT; i++) {
    const l = i / LUT;
    toSrgb[i] = Math.round(255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055));
  }
  /** linear 0..1 (plus a little dither, so the dark gradients don't band) -> 0..255 */
  const enc = (l, d) => toSrgb[Math.max(0, Math.min(LUT, Math.round(l * LUT + d)))];

  // a fixed pseudo-random sequence (the same stars and rain every time)
  function rng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const smooth = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  // the stars: magnitudes spread as in the real sky (ten times as many each 2 magnitudes fainter); a sky's limiting
  // magnitude decides how many show (look.stars: 0..1)
  const STARS = (() => {
    const r = rng(1987);
    return Array.from({ length: 640 }, () => {
      const m = 6 + 2 * Math.log10(Math.max(0.0008, r()));
      const tone = r();
      return { x: r() * W, y: r() ** 1.15 * (WATER - 14), m, rgb: tone < 0.2 ? [0.82, 0.88, 1] : tone > 0.85 ? [1, 0.9, 0.76] : [1, 0.98, 0.95] };
    });
  })();

  // a 1D noise for rain shafts and the soft unevenness of a deck's underside
  const NOISE = (() => {
    const r = rng(404);
    const pts = Array.from({ length: 33 }, () => r());
    return (x) => {
      const p = (x / W) * 32;
      const i = Math.floor(p);
      const f = p - i;
      const a = pts[Math.max(0, Math.min(32, i))];
      const b = pts[Math.max(0, Math.min(32, i + 1))];
      return a + (b - a) * f * f * (3 - 2 * f);
    };
  })();

  /* ---------- the sky ---------- */

  const mixC = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  /** How much of the Sun's glow reaches column x (0..1), and row y (0..1), as the look sets them. */
  function glowX(look, x) {
    const d = (x / W - look.sunX) / look.sky.spread;
    return Math.exp(-d * d);
  }
  function glowY(look, v) {
    return Math.exp(-v / look.sky.rise);
  }

  /** One pixel of the sky (no clouds), linear RGB: the gradient, the Sun's glow, the belt opposite, haze, city light. */
  function skyAt(look, x, y) {
    const s = look.sky;
    const v = Math.max(0, (WATER - y) / WATER); // 0 at the horizon .. 1 at the top
    // the gradient: most of the change is low down (the air is thickest toward the horizon)
    const t = 1 - (1 - v) ** 2.6;
    let c = t < 0.42 ? mixC(s.hor, s.mid, t / 0.42) : mixC(s.mid, s.zen, (t - 0.42) / 0.58);
    // the Sun's side: the horizon takes the glow's colour, strongest low and near the Sun
    const gx = glowX(look, x);
    const g = s.glow * gx * glowY(look, v);
    c = mixC(c, s.sun, Math.min(1, g));
    // the halo round the Sun itself (forward scattering), when it's up or just under the horizon
    if (s.halo > 0) {
      const dx = x - look.sunX * W;
      const dy = (y - look.sunY) * 1.4;
      const d = Math.sqrt(dx * dx + dy * dy);
      const h = s.halo * Math.exp(-d / 70);
      c = [c[0] + s.sun[0] * h, c[1] + s.sun[1] * h, c[2] + s.sun[2] * h];
    }
    // twilight: the pink belt above the Earth's shadow, away from the Sun
    if (s.belt > 0) {
      const b = s.belt * Math.exp(-(((v - 0.16) / 0.09) ** 2)) * (1 - gx);
      c = mixC(c, s.beltRgb, b);
    }
    // haze (the air quality): low down, the colour washes toward the haze
    if (look.haze > 0) c = mixC(c, look.hazeRgb, look.haze * Math.exp(-v / 0.32));
    // the city's light thrown up into the air at night
    if (look.lp > 0) {
      const l = look.lp * Math.exp(-v / 0.2);
      c = [c[0] + look.lpRgb[0] * l, c[1] + look.lpRgb[1] * l, c[2] + look.lpRgb[2] * l];
    }
    return c;
  }

  /** Rows 0..WATER of `out` (RGBA, W x H): the sky and its stars. */
  function paintSky(out, look) {
    const dither = rng(7);
    for (let y = 0; y < WATER; y++) {
      for (let x = 0; x < W; x++) {
        const c = skyAt(look, x, y);
        const i = (y * W + x) * 4;
        const d = dither() - 0.5;
        out[i] = enc(c[0], d);
        out[i + 1] = enc(c[1], d);
        out[i + 2] = enc(c[2], d);
        out[i + 3] = 255;
      }
    }
    // the stars down to the sky's limiting magnitude, fading toward the horizon's murk
    if (look.stars > 0.01) {
      const limit = 1.2 + 4.8 * look.stars;
      for (const st of STARS) {
        if (st.m > limit) continue;
        const v = (WATER - st.y) / WATER;
        const k = Math.min(1, (limit - st.m) / 2.2) * smooth(0.06, 0.4, v) * 0.95;
        if (k < 0.03) continue;
        const x = st.x | 0;
        const y = st.y | 0;
        const add = (xx, yy, a) => {
          if (xx < 0 || xx >= W || yy < 0 || yy >= WATER) return;
          const i = (yy * W + xx) * 4;
          for (let ch = 0; ch < 3; ch++) out[i + ch] = Math.min(255, out[i + ch] + 255 * a * st.rgb[ch]);
        };
        add(x, y, k);
        if (k > 0.55) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) add(x + dx, y + dy, (k - 0.5) * 0.45);
      }
    }
  }

  /* ---------- clouds and the city ---------- */

  const YAW = new Float32Array(256 * 2); // facing code -> [x, z] of the surface's normal (x right, z toward us)
  for (let c = 0; c < 256; c++) {
    const yaw = ((Math.min(c, 254) / 254) * 180 - 90) * (Math.PI / 180);
    YAW[c * 2] = Math.sin(yaw);
    YAW[c * 2 + 1] = Math.cos(yaw);
  }
  const hash = (a, b) => {
    let h = Math.imul(a, 374761393) + Math.imul(b, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };

  /** The colour of a window's light: warm lamps, warm-white LEDs, neutral, cool office light (linear). */
  function windowLight(tint) {
    if (tint < 90) return [1, 0.62, 0.3];
    if (tint < 140) return [1, 0.78, 0.5];
    if (tint < 200) return [1, 0.9, 0.74];
    return [0.78, 0.88, 1];
  }
  const LIGHTS = Array.from({ length: 256 }, (_, i) => windowLight(i));

  /**
   * Clouds over the sky, then the city, into `out` (rows 0..CITY_H; the sky must be there already, and the Moon
   * drawn on it). `emit` (RGBA, W x CITY_H) gets the city's own lights alone, for the bloom and the reflections.
   * maps: { albedo, shape, lights } (RGBA, W x CITY_H) and clouds (RGBA, W/2 x CITY_H/2).
   */
  function paintCity(out, emit, maps, look) {
    const { albedo, shape, lights, clouds } = maps;
    const cl = look.clouds;
    const L = look.light;
    const sunSide = look.sunX >= 0.5 ? 1 : -1;
    const mirror = sunSide > 0; // the cloud picture is lit from the left: mirrored when the Sun is on the right
    const CW = W / 2;
    const CH = CITY_H / 2;
    const dither = rng(11);
    const homes = look.windows * 249; // how many windows are lit: homes, and office floors (glass towers)
    const offices = (look.offices ?? look.windows) * 249;
    for (let y = 0; y < CITY_H; y++) {
      const v = Math.max(0, (WATER - y) / WATER);
      // the deck's colour for this row (overcast skies): lighter overhead, toward the horizon's colour low down
      const deckRow = cl.deck > 0 ? mixC(cl.deckHor, cl.deckTop, 1 - (1 - v) ** 1.6) : null;
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        if (y >= WATER) {
          out[i + 3] = 0;
          continue;
        }
        let r = toLin[out[i]];
        let g = toLin[out[i + 1]];
        let b = toLin[out[i + 2]];
        // clouds (only in the sky: the city stands in front of them)
        if ((cl.cumulus > 0 || cl.deck > 0) && y < BASE) {
          const cx = Math.min(CW - 1.001, (mirror ? W - 1 - x : x) / 2);
          const cy = Math.min(CH - 1.001, y / 2);
          const x0 = cx | 0;
          const y0 = cy | 0;
          const fx = cx - x0;
          const fy = cy - y0;
          const tap = (ch) => {
            const p = (y0 * CW + x0) * 4 + ch;
            const q = p + CW * 4;
            return ((clouds[p] * (1 - fx) + clouds[p + 4] * fx) * (1 - fy) + (clouds[q] * (1 - fx) + clouds[q + 4] * fx) * fy) / 255;
          };
          if (cl.deck > 0) {
            const dens = tap(2);
            // a full deck, its rolls darker where it's thick; rain shafts hang from it toward the horizon
            let k = 1.1 - 0.42 * dens;
            if (cl.shafts > 0) k *= 1 - cl.shafts * smooth(0.55, 0.85, NOISE(x * 1.7 + 90)) * Math.exp(-v / 0.35);
            const a = Math.min(1, cl.deck * (0.82 + 0.4 * dens));
            r += (deckRow[0] * k - r) * a;
            g += (deckRow[1] * k - g) * a;
            b += (deckRow[2] * k - b) * a;
          }
          if (cl.cumulus > 0) {
            // fewer, smaller clouds for a mostly clear sky: only the strongest show, and only their cores
            const raw = tap(0);
            const cut = 1 - cl.cumulus;
            const dens = Math.max(0, Math.min(1, (raw - cut * 0.8) / 0.32));
            if (dens > 0.002) {
              const lit = tap(1);
              let c = mixC(cl.base, cl.top, lit);
              // the edges on the Sun's side glow (a silver lining), more so near the Sun
              const rim = cl.rim * (1 - dens) * glowX(look, x);
              c = [c[0] + cl.rimRgb[0] * rim, c[1] + cl.rimRgb[1] * rim, c[2] + cl.rimRgb[2] * rim];
              r += (c[0] - r) * dens;
              g += (c[1] - g) * dens;
              b += (c[2] - b) * dens;
            }
          }
        }
        const j = i;
        const alpha = albedo[j + 3] / 255;
        if (alpha > 0) {
          const code = shape[j + 2];
          const depth = code >> 6;
          const material = (code >> 4) & 3;
          const bid = code & 15;
          const h = shape[j + 1];
          const nx = YAW[shape[j] * 2];
          const nz = YAW[shape[j] * 2 + 1];
          let ar = toLin[albedo[j]];
          let ag = toLin[albedo[j + 1]];
          let ab = toLin[albedo[j + 2]];
          const win = lights[j];
          const isPane = win > 0 && win < 250;
          if (look.wet) {
            ar *= 0.72;
            ag *= 0.72;
            ab *= 0.74;
          }
          // sunlight: by the surface's facing, only above the shadow the city in front casts when the Sun is low
          let sun = 0;
          if (L.amount > 0) {
            const lambert = Math.max(0, nx * L.x + nz * L.z);
            const thr = L.shadow * (0.65 + 0.7 * hash(bid, depth + 3));
            sun = lambert * smooth(thr - 9, thr + 9, h) * L.amount;
            if (material === TREE) sun *= 0.55;
          }
          // sky light, a little more on the faces turned to the bright side of the sky (and less on any wall under a
          // deck, which sees half the sky)
          const wall = L.wall ?? 1;
          const side = (1 + L.side * Math.max(0, nx * sunSide)) * wall;
          const low = look.cityGlow * Math.max(0, 1 - h / 170) ** 2; // the street's light on the lower floors at night
          const lr = L.amb[0] * side + L.dir[0] * sun + look.glowRgb[0] * low;
          const lg = L.amb[1] * side + L.dir[1] * sun + look.glowRgb[1] * low;
          const lb = L.amb[2] * side + L.dir[2] * sun + look.glowRgb[2] * low;
          let cr = ar * lr;
          let cg = ag * lg;
          let cb = ab * lb;
          // a line of light on the edges and roofs turned to a low Sun: the silhouette's sun-side edge (the sky or a
          // further building beside it) and the parapet (the sky above it)
          if (L.rim > 0 && material !== TREE) {
            const sx = x + sunSide;
            const beside = sx >= 0 && sx < W ? (y * W + sx) * 4 : -1;
            const edge = beside >= 0 && (albedo[beside + 3] === 0 || shape[beside + 2] >> 6 < depth) && Math.max(0, nx * sunSide) > 0.15;
            const roof = y > 0 && albedo[((y - 1) * W + x) * 4 + 3] === 0;
            const k = L.rim * L.amount * ((edge ? 0.9 : 0) + (roof ? 0.6 : 0)) * smooth(L.shadow * 0.5 - 9, L.shadow * 0.5 + 9, h);
            if (k > 0) {
              cr += L.dir[0] * k * 0.8;
              cg += L.dir[1] * k * 0.8;
              cb += L.dir[2] * k * 0.8;
            }
          }
          // glass (curtain walls and window panes) mirrors the sky, and the Sun when it faces it
          if (material === GLASS || isPane) {
            const toSun = Math.max(0, nx * sunSide);
            const f = (material === GLASS ? 0.34 : 0.2) + (look.wet ? 0.14 : 0) + 0.2 * toSun * look.sky.glow;
            const sideGlow = toSun * look.sky.glow * 0.9;
            const rr = look.refl[0] + look.sky.sun[0] * sideGlow;
            const rg = look.refl[1] + look.sky.sun[1] * sideGlow;
            const rb = look.refl[2] + look.sky.sun[2] * sideGlow;
            cr += (rr - cr) * f;
            cg += (rg - cg) * f;
            cb += (rb - cb) * f;
            // a few panes facing a low Sun blaze gold
            if (L.glint > 0 && sun > 0.4 && hash((x >> 1) + 7, (y >> 2) + bid * 31) > 0.82) {
              const k = L.glint * sun;
              cr += L.dir[0] * k;
              cg += L.dir[1] * k;
              cb += L.dir[2] * k;
            }
          }
          // snow on roofs, ledges, trees and the quay: a bright, slightly blue white under the same light
          const snow = (lights[j + 2] / 255) * look.snow;
          if (snow > 0) {
            // lying flat, it sees the whole sky
            const k = 0.95 / wall;
            cr += (k * lr * 0.95 - cr) * snow;
            cg += (k * lg * 0.98 - cg) * snow;
            cb += (k * lb * 1.05 - cb) * snow;
          }
          // lights: windows in their order, the street lamps, the red beacons
          let er = 0;
          let eg = 0;
          let eb = 0;
          if (isPane && win <= (material === GLASS ? offices : homes)) {
            const c = LIGHTS[lights[j + 1]];
            // each window its own brightness: a lamp in a back room, a bright kitchen, a screen
            const n = hash(win, lights[j + 1] * 7 + bid);
            const k = look.emit * (0.16 + 0.6 * n * n);
            er = c[0] * k;
            eg = c[1] * k;
            eb = c[2] * k;
          } else if (win === 250 && look.lamps > 0) {
            er = 1 * look.lamps;
            eg = 0.7 * look.lamps;
            eb = 0.38 * look.lamps;
          } else if (win === 251 && look.beacons > 0) {
            er = 1 * look.beacons;
            eg = 0.08 * look.beacons;
            eb = 0.05 * look.beacons;
          }
          // air between us and the building: far ones fade into the horizon's colour (more in haze, fog, rain)
          const fog = look.aerial[depth];
          if (fog > 0) {
            const hz = mixC(look.sky.hor, look.sky.sun, Math.min(1, look.sky.glow * glowX(look, x) * 0.45));
            cr += (hz[0] - cr) * fog;
            cg += (hz[1] - cg) * fog;
            cb += (hz[2] - cb) * fog;
            const keep = 1 - fog * 0.75;
            er *= keep;
            eg *= keep;
            eb *= keep;
          }
          cr = Math.max(cr, er);
          cg = Math.max(cg, eg);
          cb = Math.max(cb, eb);
          r += (cr - r) * alpha;
          g += (cg - g) * alpha;
          b += (cb - b) * alpha;
          const k = (y * W + x) * 4;
          emit[k] = enc(er, 0);
          emit[k + 1] = enc(eg, 0);
          emit[k + 2] = enc(eb, 0);
          emit[k + 3] = 255;
        }
        // fog: the low air thickens to white (or the city's glow at night)
        if (look.fog > 0) {
          const f = look.fog * (0.35 + 0.65 * Math.exp(-v / 0.22));
          r += (look.fogRgb[0] - r) * f;
          g += (look.fogRgb[1] - g) * f;
          b += (look.fogRgb[2] - b) * f;
        }
        const d = dither() - 0.5;
        out[i] = enc(r, d);
        out[i + 1] = enc(g, d);
        out[i + 2] = enc(b, d);
        out[i + 3] = 255;
      }
    }
  }

  const api = { W, H, CITY_H, BASE, WATER, GLASS, TREE, STONE, skyAt, paintSky, paintCity, toLin, enc, rng };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SkyScene = api;
})(this);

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

  // Where the words' band starts, as a fraction of the hero: just above their top, never above BAND[0] (where the
  // scrim is at full strength) and never below 0.9.
  function bandStart(wordsTop, heroHeight) {
    if (!(heroHeight > 0)) return BAND[0];
    return Math.min(0.9, Math.max(BAND[0], Math.round((wordsTop / heroHeight - 0.02) * 100) / 100));
  }

  // A short pause between slices of work, so a slow phone never has a long task.
  const yieldNow = () => new Promise((resolve) => root.setTimeout(resolve, 0));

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
    for (let y = 0; y < h; y += 2) {
      fillRows(SkyScene, look, grid, y, Math.min(h, y + 2));
      await yieldNow();
    }
    const small = doc.createElement('canvas');
    small.width = w;
    small.height = h;
    const sctx = small.getContext('2d');
    const img = sctx.createImageData(w, h);
    const dither = rng(7);
    for (let p = 0; p < w * h; p++) {
      const n = dither() - 0.5;
      img.data[p * 4] = enc(grid.rgb[p * 3], n);
      img.data[p * 4 + 1] = enc(grid.rgb[p * 3 + 1], n);
      img.data[p * 4 + 2] = enc(grid.rgb[p * 3 + 2], n);
      img.data[p * 4 + 3] = 255;
    }
    sctx.putImageData(img, 0, 0);
    await yieldNow();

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
    await yieldNow();

    const words = hero.querySelector('.say');
    const pick = chooseInk(gridPixels(grid, bandStart(words ? words.offsetTop : 0, hero.clientHeight), BAND[1]));
    hero.dataset.phase = phase;
    hero.dataset.sun = az < 180 ? 'east' : 'west';
    hero.dataset.ink = pick.ink;
    hero.style.setProperty('--scrim', String(pick.scrim));
    hero.style.setProperty('--nav-scrim', String(navScrim(gridPixels(grid, TOP[0], TOP[1]))));
    hero.style.backgroundColor = css(pick.backdrop); // the colour behind the words where they read worst
    await yieldNow();

    // the plane for this light: the golden picture the page starts with, the day one, or after dark its cabin lights on
    const kind = phase === 'golden' ? null : phase === 'day' ? 'daySrcset' : 'nightSrcset';
    if (kind) {
      doc.querySelectorAll('[data-night-srcset]').forEach((el) => {
        el.srcset = el.dataset[kind];
      });
    }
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

  return { NAVY, INK, BAND, TOP, NAV_SCRIM, placeFor, phaseOf, contrast, mix, samplePixels, chooseInk, navScrim, bandStart, placeFromOffsets, timeText, newGrid, fillRows, gridPixels, start };
});

// The home hero's card, made something to try once the page has loaded (W1): its three buttons become real buttons
// that show what they do in the app, honestly, without pretending a meeting is joined.
//   Join now      the plane takes off with its card (a fade with reduced motion), a note under the store button says
//                 what Join does in the app, the focus moves to that store button, and the plane comes back.
//   Snooze 2 min  a bubble over the card: in the app the plane comes back in 2 minutes.
//   Running late? a bubble: the app drafts "Running 5 minutes late" to the organizer; you press Send.
// Screen readers hear each result through one polite status line. Without script the card stays a picture
// (aria-hidden, inside the plane's role="img"), so no button is ever dead.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.MeetbellTryCard = api;
    api.start();
  }
})(this, function (root) {
  const SAY = {
    join: 'In Meetbell, Join now opens your meeting straight in Teams or Zoom. Get it to fly before your real meetings.',
    snooze: 'Snoozed. In Meetbell the plane comes back in 2 minutes.',
    late: 'Meetbell drafts “Running 5 minutes late” to the organizer. You press Send.'
  };
  const LABEL = { join: 'Join now', snooze: 'Snooze 2 min', late: 'Running late?' };

  // How the plane leaves and comes back: a climb to the right, or only a fade with reduced motion.
  function plan(reduce) {
    return reduce
      ? { leave: [{ opacity: 1 }, { opacity: 0 }], leaveMs: 250, back: [{ opacity: 0 }, { opacity: 1 }], backMs: 250, away: 2600 }
      : {
          leave: [{ transform: 'translate(0, 0) rotate(0deg)', opacity: 1 }, { transform: 'translate(40vw, -42vh) rotate(-9deg) scale(0.9)', opacity: 0 }],
          leaveMs: 1300,
          back: [{ opacity: 0, transform: 'translateX(-6vw)' }, { opacity: 1, transform: 'none' }],
          backMs: 700,
          away: 2400
        };
  }

  function start() {
    const doc = root.document;
    const flight = doc.querySelector('.sky-hero .flight');
    const card = flight && flight.querySelector('.rcard');
    const store = doc.querySelector('.sky-hero .btn');
    if (!flight || !card || !store || !card.animate) return;
    const reduce = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const banner = flight.querySelector('.banner');

    // the plane stays a described picture; its card becomes a group of real buttons

    flight.removeAttribute('role');
    flight.removeAttribute('aria-label');
    const plane = flight.querySelector('.plane');
    if (plane) plane.alt = 'A little airliner painted Teams';
    banner.removeAttribute('aria-hidden');
    card.setAttribute('role', 'group');
    card.setAttribute('aria-label', 'Try the reminder card');
    card.querySelectorAll('.tools').forEach((el) => el.setAttribute('aria-hidden', 'true'));
    const status = doc.createElement('p');
    status.className = 'sr-only';
    status.setAttribute('role', 'status');
    flight.parentNode.appendChild(status);
    const bubble = doc.createElement('p');
    bubble.className = 'try-bubble';
    bubble.setAttribute('aria-hidden', 'true');
    bubble.hidden = true;
    card.appendChild(bubble);
    const note = doc.createElement('p');
    note.className = 'try-note';
    note.setAttribute('aria-hidden', 'true');
    note.hidden = true;
    store.parentNode.after(note);

    let bubbleTimer = 0;
    const say = (text) => {
      status.textContent = '';
      root.setTimeout(() => (status.textContent = text), 50);
    };
    const show = (text) => {
      bubble.textContent = text;
      bubble.hidden = false;
      root.clearTimeout(bubbleTimer);
      bubbleTimer = root.setTimeout(() => (bubble.hidden = true), 4500);
      say(text);
    };

    const buttons = [];
    for (const kind of ['join', 'snooze', 'late']) {
      const span = card.querySelector(`.actions .${kind}`);
      if (!span) continue;
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = span.className;
      b.innerHTML = span.innerHTML;
      b.setAttribute('aria-label', `${LABEL[kind]} (try it)`);
      span.replaceWith(b);
      buttons.push(b);
      b.addEventListener('click', () => {
        if (kind !== 'join') return show(SAY[kind]);
        bubble.hidden = true;
        buttons.forEach((x) => (x.disabled = true));
        const p = plan(reduce);
        flight.animate(p.leave, { duration: p.leaveMs, easing: 'cubic-bezier(.4,0,.7,.4)', fill: 'forwards' });
        note.textContent = SAY.join;
        note.hidden = false;
        say(SAY.join);
        store.classList.add('nudge');
        store.focus({ preventScroll: true });
        root.setTimeout(() => {
          flight.animate(p.back, { duration: p.backMs, easing: 'ease-out', fill: 'forwards' });
          buttons.forEach((x) => (x.disabled = false));
          store.classList.remove('nudge');
        }, p.leaveMs + p.away);
      });
    }
  }

  return { SAY, LABEL, plan, start };
});
