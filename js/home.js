// Built by _tools/build-site.js from js/home.js: edit those, not this file.
// Meetbell home: the little script beside the CSS scroll-driven animations of home.css (look C, "fly with the plane").
// js/boot.js adds it once the page has loaded, so none of it competes with the first paint.
//   1. The card's meeting starts five minutes from now, on the visitor's own clock.
//   2. In a quiet moment: html.ready (the first screen's clouds), then once the visitor starts to scroll html.art (the
//      rest of the flight's pictures); every one is decoded ahead, one at a time, and kept, so none is first decoded
//      in the frame it scrolls into view; html.geared once the plane's gear-up picture is ready to cover the first.
//   3. The card on the tow line swings a little when the scroll changes speed: a damped spring (the app's: stiffness
//      60, damping ratio 0.2) toward a lean from the smoothed scroll acceleration. One `rotate` on one small layer,
//      only while something moves; nothing with reduced motion.
//   4. Where CSS scroll-driven animations are missing (Firefox; ?fallback forces it to check it), the same keyframes
//      are paused and their currentTime set from the scroll position: one passive scroll listener, one
//      requestAnimationFrame, the stages' positions measured only on load and resize (no layout reads per frame).
//   5. The first paint lays out the hero and the sign under it alone: home.css skips every sign below (content-
//      visibility). From here, in quiet moments, the signs are laid out for good (.laid), top to bottom, a few at a
//      time, so that layout (about a second on a slow phone) is neither in front of the first paint nor one long task
//      after it, and every size has settled before the visitor scrolls there.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.MeetbellHome = api;
    api.start();
  }
})(this, function (root) {
  // "4:35 PM": the card's time, as the English page writes it (no Intl, which costs a slow phone ~0.1 s to start)
  function timeText(d) {
    const h = d.getHours();
    return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  }

  // Where a range point is, in scroll px: "cover 30%", "exit 0%", "contain 0%", "cover 40vh", or "25%" of the root's
  // scroll. `box` is the subject's { top, height } in page px, `max` the root's scroll range, `vh` the viewport.
  function point(spec, box, max, vh) {
    const m = String(spec).trim().match(/^(?:(cover|contain|entry|exit)\s+)?(-?[\d.]+)(%|px|vh|svh|lvh|dvh)?$/);
    if (!m) return 0;
    const [, name, num, unit = '%'] = m;
    let a = 0;
    let b = max;
    if (box) {
      const { top: t, height: h } = box;
      const c0 = h >= vh ? t : t + h - vh; // contain 0%
      const c1 = h >= vh ? t + h - vh : t; // contain 100%
      const r = { cover: [t - vh, t + h], contain: [c0, c1], entry: [t - vh, c0], exit: [c1, t + h] }[name || 'cover'];
      a = r[0];
      b = r[1];
    }
    const n = parseFloat(num);
    if (unit === '%') return a + ((b - a) * n) / 100;
    return a + (unit === 'px' ? n : (n * vh) / 100);
  }
  // How far through [a, b] the scroll is, 0..1 (a range of no length is a step at b).
  const progress = (y, a, b) => (b > a ? Math.min(1, Math.max(0, (y - a) / (b - a))) : y >= b ? 1 : 0);

  // The card's swing: one step of the spring (the app's numbers), from the scroll position y at frame time dt (s).
  const SPRING = { K: 60, ZETA: 0.2, GAIN: 2.6e-4, MAX: 6, SMOOTH: 0.12 };
  function swingStep(s, y, dt) {
    const raw = (y - s.y) / dt;
    const prev = s.v;
    const v = prev + (raw - prev) * (1 - Math.exp(-dt / SPRING.SMOOTH));
    const target = Math.max(-SPRING.MAX, Math.min(SPRING.MAX, ((v - prev) / dt) * SPRING.GAIN));
    const C = 2 * SPRING.ZETA * Math.sqrt(SPRING.K);
    const omega = s.omega + (SPRING.K * (target - s.theta) - C * s.omega) * dt;
    return { y, v, omega, theta: s.theta + omega * dt, still: raw === 0 ? s.still + dt : 0 };
  }

  // Runs fn once the browser has drawn the page as it now is (a frame, then a task after it), so reading the styles there
  // finds them already worked out. Read in the same task as the class that changes them (.ready, .art), they were worked
  // out there and then: 65-85 ms on the audit's phone (four times slower than this one), a long task each (WEB-18).
  function afterRender(win, fn) {
    win.requestAnimationFrame(() => win.setTimeout(fn, 0));
  }

  // Christmas (WEB-17): a plane picture's files in the app's Christmas livery, the same pose and light (night or not).
  function festive(srcset) {
    return String(srcset)
      .replace(/plane-night-gearup-/g, 'plane-christmas-night-gearup-')
      .replace(/plane-(?:golden|day|dusk)-gearup-/g, 'plane-christmas-gearup-')
      .replace(/plane-night-(\d)/g, 'plane-christmas-night-$1')
      .replace(/plane-(?:golden|day)-(\d)/g, 'plane-christmas-$1');
  }

  // The world's pictures in the order the flight meets them (the ones a stage shows first, first).
  function urlsOf(doc, getStyle) {
    const urls = [];
    doc.querySelectorAll('.world, .world *').forEach((el) => {
      for (const m of getStyle(el).backgroundImage.matchAll(/url\("?([^")]+)"?\)/g)) if (!urls.includes(m[1])) urls.push(m[1]);
    });
    return urls;
  }

  function start() {
    const doc = root.document;
    const html = doc.documentElement;
    const reduce = root.matchMedia('(prefers-reduced-motion: reduce)');
    const query = root.location.search;

    const when = timeText(new Date(Math.floor((Date.now() + 5 * 60000) / 60000) * 60000));
    doc.querySelectorAll('[data-live-time]').forEach((el) => {
      el.textContent = el.dataset.liveTime.replace('{time}', when);
    });

    // ---------- the fallback: the CSS keyframes driven by the scroll position ----------
    // the world reads the stages' named view timelines from outside their subtrees, so it needs timeline-scope too
    const CSS = root.CSS;
    const supported = CSS && CSS.supports && CSS.supports('animation-timeline: scroll()') && CSS.supports('timeline-scope: --a');
    const fallback = (!supported || /[?&]fallback\b/.test(query)) && !reduce.matches;
    const SUBJECT = { '--hero': '#hero', '--say': '#hero .say', '--golden': '#st-golden', '--deck': '#st-deck', '--dusk': '#st-dusk', '--night': '#st-night', '--land': '#st-land' };
    const items = [];

    // The world's pictures come in two steps, after the page has loaded: first (.ready) the first screen's clouds,
    // which the page has always fetched after load; then, once the visitor starts to scroll (.art), the rest of the
    // flight: the plane's other pictures, the golden hour's near clouds, the deck, dusk, the city at night, the
    // runway. A visitor who only reads the first screen fetches no more than the page did before. Each picture is
    // decoded ahead in the order the flight meets it, one at a time in quiet moments, and kept, so the browser keeps
    // it decoded until it is drawn. The gear only comes up (.geared: the first picture fades out under the gear-up
    // one) once the gear-up picture is decoded, so the plane is never missing for a moment.
    const kept = [];
    const decoding = [];
    const idle = root.requestIdleCallback ? (fn) => root.requestIdleCallback(fn, { timeout: 2000 }) : (fn) => root.setTimeout(fn, 50);
    const nodecode = /[?&]nodecode/.test(query);
    let busy = false;
    function decodeNext() {
      const url = decoding.shift();
      if (!url) return void (busy = false);
      busy = true;
      const img = new root.Image();
      img.src = url;
      kept.push(img);
      (img.decode ? img.decode() : Promise.resolve()).catch(() => {}).then(() => idle(decodeNext));
    }
    function decodeAhead(urls) {
      if (nodecode) return;
      for (const u of urls) if (!decoding.includes(u) && !kept.some((k) => k.src === u)) decoding.push(u);
      if (!busy) idle(decodeNext);
    }
    let arted = false;
    function art() {
      if (arted) return;
      arted = true;
      root.removeEventListener('scroll', art);
      html.classList.add('art');
      const xmas = html.classList.contains('xmas');
      doc.querySelectorAll('.rig img[data-srcset]').forEach((img) => {
        img.srcset = xmas ? festive(img.dataset.srcset) : img.dataset.srcset;
        img.removeAttribute('data-srcset');
        const decoded = img.decode ? img.decode() : Promise.resolve();
        if (img.classList.contains('p-gearup')) {
          decoded.then(() => {
            html.classList.add('geared');
            if (fallback) {
              collect();
              again();
            }
          }, () => {});
        } else decoded.catch(() => {});
      });
      afterRender(root, () => decodeAhead(urlsOf(doc, (el) => root.getComputedStyle(el))));
    }
    function ready() {
      html.classList.add('ready');
      if (reduce.matches) return;
      // the world's layers are laid out from here on (not in the first paint): the fallback drives their animations too
      if (fallback) {
        collect();
        again();
      }
      afterRender(root, () => decodeAhead(urlsOf(doc, (el) => root.getComputedStyle(el))));
      if (root.scrollY > 0) art();
      else root.addEventListener('scroll', art, { passive: true });
    }
    if (root.requestIdleCallback) root.requestIdleCallback(ready, { timeout: 1200 });
    else root.setTimeout(ready, 200);
    // the signs the first paint skipped, laid out one a frame from now on (with reduced motion too)
    layOut(doc.querySelectorAll('.stage:not(.land) .sign, .foot .sign'), idle);
    posterNear([...doc.querySelectorAll('video.flight-clip')], root.IntersectionObserver);
    // (a visitor who asked the browser to save data gets the poster and the play button)
    if (!(root.navigator.connection && root.navigator.connection.saveData)) watchClips([...doc.querySelectorAll('video.flight-clip')], root.IntersectionObserver, reduce);
    shareSend(doc.querySelectorAll('.send a[href^="mailto:"]'), root.navigator, (href) => root.location.assign(href));

    function measure() {
      const vh = root.innerHeight;
      const max = Math.max(1, html.scrollHeight - vh);
      const boxes = {};
      for (const [name, sel] of Object.entries(SUBJECT)) {
        const el = doc.querySelector(sel);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        boxes[name] = { top: r.top + root.scrollY, height: r.height };
      }
      for (const it of items) {
        const box = it.tl === 'scroll(root)' ? null : boxes[it.tl];
        it.a = point(it.r0, box, max, vh);
        it.b = point(it.r1, box, max, vh);
      }
    }
    function drive() {
      const y = root.scrollY;
      for (const it of items) it.anim.currentTime = progress(y, it.a, it.b) * 1000;
    }

    // home.css gives every scroll-driven animation a 1 s duration under .sda-fallback, paused; collect them (again when
    // one starts later, as the first picture's fade once the gear is up)
    function collect() {
      for (const anim of doc.getAnimations()) {
        if (!anim.animationName || /^(bob|rabbit|sign-rise|nudge)$/.test(anim.animationName) || items.some((it) => it.anim === anim)) continue;
        const fx = anim.effect;
        if (!fx || !fx.target) continue;
        const cs = root.getComputedStyle(fx.target, fx.pseudoElement || null);
        const tl = cs.getPropertyValue('--tl').trim();
        if (!tl) continue;
        anim.pause();
        items.push({ anim, tl, r0: cs.getPropertyValue('--r0').trim() || '0%', r1: cs.getPropertyValue('--r1').trim() || '100%' });
      }
    }
    function again() {
      measure();
      drive();
    }
    if (fallback) {
      html.classList.add('sda-fallback');
      collect();
      again();
      root.addEventListener('resize', again);
      if (root.ResizeObserver) new root.ResizeObserver(again).observe(doc.body);
    }

    // ---------- the card's swing, and the fallback's frame ----------
    const banner = doc.querySelector('.rig .banner');
    const swing = !reduce.matches && banner;
    let raf = 0;
    let lastT = 0;
    let s = { y: root.scrollY, v: 0, theta: 0, omega: 0, still: 0 };
    function frame(t) {
      raf = 0;
      if (fallback) drive();
      if (!swing) return;
      const dt = lastT ? Math.min(0.05, (t - lastT) / 1000) : 1 / 60;
      lastT = t;
      s = swingStep(s, root.scrollY, dt);
      banner.style.rotate = s.theta.toFixed(2) + 'deg';
      if (s.still < 0.25 || Math.abs(s.theta) > 0.02 || Math.abs(s.omega) > 0.05) raf = root.requestAnimationFrame(frame);
      else {
        s = { y: root.scrollY, v: 0, theta: 0, omega: 0, still: 0 };
        lastT = 0;
        banner.style.rotate = '';
      }
    }
    function onScroll() {
      if (raf) return;
      if (!lastT) s.y = root.scrollY;
      raf = root.requestAnimationFrame(frame);
    }
    if (swing || fallback) root.addEventListener('scroll', onScroll, { passive: true });

    // the plane's drift and the runway's running lights: one short round each time the visitor moves on, then rest
    if (!reduce.matches) {
      const drift = round(doc.querySelector('.rig .bob'));
      const lights = round(doc.querySelector('.runway'));
      drift();
      root.addEventListener('scroll', () => {
        drift();
        lights();
      }, { passive: true });
    }
  }

  // Nothing on the page moves by itself for more than five seconds (WCAG 2.2.2): the returned function starts one round
  // of `el`'s own animation (home.css: .moving, under 5 s), and nothing while a round is on. The round ends with the
  // animation of `el`, or of its last child.
  function round(el) {
    if (!el) return () => {};
    el.addEventListener('animationend', (e) => {
      if (e.target === el || e.target === el.lastElementChild) el.classList.remove('moving');
    });
    return () => el.classList.add('moving');
  }

  // The flight clips (WEB-10, muted): each plays while at least half of it is in view and pauses when it leaves, so
  // none loads before the visitor gets to it (preload="none"). Not with reduced motion: then it keeps its play button.
  // A clip the visitor paused stays paused. `reduce` is the page's media query (or true / false): turned on mid-visit,
  // the clips pause; off again, the ones in view play (SL-14). Returns the observer, or null when nothing is watched.
  function watchClips(videos, IO, reduce) {
    const q = reduce && typeof reduce === 'object' ? reduce : { matches: !!reduce };
    if ((q.matches && !q.addEventListener) || !IO || !videos.length) return null;
    const paused = new Set();
    const inView = new Set();
    const play = (v) => {
      if (q.matches || paused.has(v) || !v.paused) return;
      v.dataset.auto = '1';
      const p = v.play();
      if (p && p.catch) p.catch(() => {});
    };
    const stop = (v) => {
      if (v.paused) return;
      v.dataset.auto = '1';
      v.pause();
    };
    const io = new IO((entries) => {
      for (const e of entries) {
        const v = e.target;
        if (e.isIntersecting && e.intersectionRatio >= 0.5) {
          inView.add(v);
          play(v);
        } else {
          inView.delete(v);
          stop(v);
        }
      }
    }, { threshold: [0, 0.5] });
    for (const v of videos) {
      // a pause the page did not make is the visitor's own
      v.addEventListener('pause', () => (v.dataset.auto ? delete v.dataset.auto : paused.add(v)));
      v.addEventListener('play', () => (v.dataset.auto ? delete v.dataset.auto : paused.delete(v)));
      io.observe(v);
    }
    if (q.addEventListener) q.addEventListener('change', () => videos.forEach((v) => (q.matches ? stop(v) : inView.has(v) && play(v))));
    return io;
  }

  // The home's clip posters come a screen before the clip does (data-poster: a poster attribute is fetched with the
  // page). Without an observer, at once. Returns how many it watches.
  function posterNear(videos, IO) {
    const waiting = videos.filter((v) => v.dataset.poster);
    const show = (v) => {
      v.poster = v.dataset.poster;
      delete v.dataset.poster;
    };
    if (!IO) {
      waiting.forEach(show);
      return 0;
    }
    const io = new IO((entries) => {
      for (const e of entries) if (e.isIntersecting) {
        show(e.target);
        io.unobserve(e.target);
      }
    }, { rootMargin: '100% 0px' });
    waiting.forEach((v) => io.observe(v));
    return waiting.length;
  }

  // A phone's "Send the link to my computer" (SL-6): the share sheet where the browser has one (WhatsApp, Slack, Mail,
  // AirDrop...), with the same words and address as the e-mail; the e-mail itself where it hasn't, or if sharing fails
  // (a visitor closing the sheet is not a failure). `go` opens an address (the e-mail). Returns how many it wired.
  function shareSend(links, nav, go) {
    if (!nav || typeof nav.share !== 'function') return 0;
    let n = 0;
    for (const a of links) {
      const mail = new URL(a.href);
      // (the e-mail's body may say what the link is before it: the address is its https:// part)
      const url = ((mail.searchParams.get('body') || '').match(/https:\/\/\S+/) || [''])[0];
      const data = { title: 'Meetbell', text: mail.searchParams.get('subject') || '', url };
      if (!data.url || (nav.canShare && !nav.canShare(data))) continue;
      a.addEventListener('click', (e) => {
        e.preventDefault();
        Promise.resolve()
          .then(() => nav.share(data))
          .catch((err) => (err && err.name === 'AbortError' ? null : go(a.href)));
      });
      n++;
    }
    return n;
  }

  // Lays the signs out for good in the page's order: the first at once (the next frame lays it out), then in each quiet
  // moment `schedule` gives (requestIdleCallback's deadline) as many as fit: each laid out there and then, while more
  // than 25 ms of the moment are left, at least one. So no task is long, and the frames between carry no layout of
  // their own (a sign a frame added a frame's work for every sign). Without a deadline, one at a time.
  function layOut(signs, schedule, done) {
    let i = 0;
    (function next(quiet) {
      do {
        if (i >= signs.length) return void (done && done());
        const sign = signs[i++];
        sign.classList.add('laid');
        if (quiet) sign.getBoundingClientRect();
      } while (quiet && quiet.timeRemaining() > 25);
      if (i < signs.length) schedule(next);
      else if (done) done();
    })();
  }

  return { timeText, point, progress, swingStep, SPRING, urlsOf, layOut, watchClips, posterNear, shareSend, festive, afterRender, round, start };
});
