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
