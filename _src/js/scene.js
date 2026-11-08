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
