// The home (look C, "fly with the plane"). What these pin, and why:
// - js/home.js: the card's time, the scroll-range arithmetic the Firefox fallback uses (the same "cover / contain /
//   entry / exit" points CSS scroll-driven animations use), and the card's swing settling back to rest;
// - the home keeps every SEO part of the live home it replaced: title, description, canonical, social tags, the three
//   JSON-LD blocks, relative internal links, the store buttons first, the works-with row, the accessibility statement;
// - in a real browser: the plane's stacked pictures stay exactly on top of each other at every scroll position (a
//   pixel apart shows as a double plane), and with reduced motion nothing animates.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const B = require('../build-site.js');
const Home = require('../../_src/js/home.js');

const ROOT = B.ROOT;
const CONFIG = B.readConfig();
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const home = read('index.html');
const pick = (h, re) => (h.match(re) || [])[1];

test('timeText: the card\'s time in English 12-hour form without Intl', () => {
  assert.equal(Home.timeText(new Date(2026, 10, 9, 16, 35)), '4:35 PM');
  assert.equal(Home.timeText(new Date(2026, 10, 9, 0, 5)), '12:05 AM');
  assert.equal(Home.timeText(new Date(2026, 10, 9, 12, 0)), '12:00 PM');
});

test('point: the scroll position of a range point, as CSS view timelines place it', () => {
  const vh = 900;
  const tall = { top: 2000, height: 3000 }; // taller than the screen
  assert.equal(Home.point('cover 0%', tall, 99999, vh), 1100, 'cover 0%: its top at the screen\'s bottom');
  assert.equal(Home.point('cover 100%', tall, 99999, vh), 5000, 'cover 100%: its bottom at the screen\'s top');
  assert.equal(Home.point('contain 0%', tall, 99999, vh), 2000, 'contain 0%: its top at the screen\'s top');
  assert.equal(Home.point('contain 100%', tall, 99999, vh), 4100, 'contain 100%: its bottom at the screen\'s bottom');
  assert.equal(Home.point('exit 0%', tall, 99999, vh), 4100);
  assert.equal(Home.point('entry 100%', tall, 99999, vh), 2000);
  assert.equal(Home.point('cover 50%', tall, 99999, vh), 3050);
  const short = { top: 2000, height: 400 }; // shorter than the screen
  assert.equal(Home.point('contain 0%', short, 99999, vh), 1500, 'a short one is contained once its bottom is in');
  assert.equal(Home.point('contain 100%', short, 99999, vh), 2000);
  assert.equal(Home.point('cover 40vh', tall, 99999, vh), 1100 + 360);
  assert.equal(Home.point('25%', null, 8000, vh), 2000, 'a plain percentage is of the root\'s whole scroll');
  assert.equal(Home.point('nonsense', tall, 99999, vh), 0);
});

test('progress: clamped to 0..1, and a range of no length is a step', () => {
  assert.equal(Home.progress(50, 100, 200), 0);
  assert.equal(Home.progress(150, 100, 200), 0.5);
  assert.equal(Home.progress(250, 100, 200), 1);
  assert.equal(Home.progress(99, 100, 100), 0);
  assert.equal(Home.progress(100, 100, 100), 1);
});

test('the card\'s swing: a lean while the scroll speeds up, then back to rest within a few seconds, never past a few degrees', () => {
  let s = { y: 0, v: 0, theta: 0, omega: 0, still: 0 };
  const dt = 1 / 60;
  let y = 0;
  let most = 0;
  for (let i = 0; i < 60; i++) {
    y += 40 * Math.min(1, i / 10); // a flick: up to 2,400 px/s
    s = Home.swingStep(s, y, dt);
    most = Math.max(most, Math.abs(s.theta));
  }
  assert.ok(most > 0.5, `it leans (${most.toFixed(2)} deg)`);
  for (let i = 0; i < 240; i++) {
    s = Home.swingStep(s, y, dt); // the scroll stops
    most = Math.max(most, Math.abs(s.theta));
  }
  assert.ok(most <= Home.SPRING.MAX * 1.6, `at most ${most.toFixed(2)} deg`);
  assert.ok(Math.abs(s.theta) < 0.05 && Math.abs(s.omega) < 0.2, `at rest 4 s later (${s.theta.toFixed(3)} deg)`);
  assert.ok(s.still > 3.9, 'and it knows the scroll has been still');
});

test('urlsOf: every picture the world uses, once, in the order of the page', () => {
  const els = [{ bg: 'url("img/a.webp")' }, { bg: 'none' }, { bg: 'url("img/b.webp"), linear-gradient(red, blue)' }, { bg: 'url(img/a.webp)' }];
  const doc = { querySelectorAll: () => els };
  assert.deepEqual(Home.urlsOf(doc, (el) => ({ backgroundImage: el.bg })), ['img/a.webp', 'img/b.webp']);
});

test("the world's pictures come in two steps after load: the first screen's clouds, then the rest once the visitor scrolls", () => {
  const css = read('home.css');
  const tierOf = (file) => [...css.matchAll(/([^{}]*)\{[^}]*url\(img\/(?:sky|world)\/([\w-]+)\.webp\)/g)].filter((m) => m[2] === file).map((m) => (/\.art /.test(m[1]) ? 'art' : /\.ready/.test(m[1]) ? 'ready' : 'first'));
  assert.deepEqual([...new Set(tierOf('golden-whole'))], ['ready'], "the first screen's clouds, as the live home fetched them");
  // (dusk-whole is also the first screen's cloud when the live sky is at twilight)
  for (const f of ['cloud-golden-soft', 'sky-dusk', 'sky-night', 'cloud-dusk-soft', 'cloud-night-soft', 'deck-golden-back-960', 'deck-golden-front-960', 'deck-fog-back-960', 'deck-fog-front-960', 'city-desktop', 'city-phone', 'runway-desktop', 'runway-phone']) {
    assert.ok(tierOf(f).length && tierOf(f).every((t) => t === 'art'), `${f} later (${tierOf(f)})`);
  }
  const js = read('js/home.js');
  assert.match(js, /addEventListener\('scroll', art, \{ passive: true \}\)/, 'the first scroll asks for the rest');
  assert.doesNotMatch(js, /setTimeout\(art/, 'never by a timer: a visitor who only reads the first screen fetches no more');
});

test('the first paint draws only the golden sky and the light from the world; the rest is laid out after load', () => {
  const css = read('home.css');
  assert.match(css, /html:not\(\.ready\) \.world > :not\(\.golden, \.sky-light\), html:not\(\.ready\) \.world\.front \{ display: none; \}/);
  assert.match(read('js/home.js'), /function ready\(\) \{\s*html\.classList\.add\('ready'\);[\s\S]*?if \(fallback\) \{\s*collect\(\);\s*again\(\);/, 'the fallback then drives the layers that came');
});

test("the light the hero's words rise into: the whole sky's top, by the words' own place, never a band behind them", () => {
  const css = read('home.css');
  assert.doesNotMatch(css, /\.say::before/, 'no glow box behind the words (it read as a peach band)');
  assert.match(css, /\.sky-hero \.say \{ view-timeline: --say block;/);
  assert.match(css, /timeline-scope: [^;]*--say/);
  assert.match(css, /\.sky-light > i \{ --tl: --say; --r0: cover 12%; --r1: cover 26%; \}/, 'full once the words are about 60 % up the screen, on any screen height');
  assert.match(css, /\.sky-light \{ --tl: --golden; --r0: contain 0%; --r1: contain 10%; \}/, 'gone once the words have left');
  assert.match(css, /\[data-ink='light'\] \.sky-light \{ display: none; \}/, 'none behind white words');
  assert.match(read('js/home.js'), /'--say': '#hero \.say'/, 'the fallback knows the words\' timeline');
});

test('only the signs take the mouse (a column\'s empty top over a rising sign took its links\' clicks); the beam is not drawn before the flight', () => {
  const css = read('home.css');
  assert.match(css, /\.col \{ pointer-events: none; \}\n\.col \.sign \{ pointer-events: auto; \}/);
  assert.match(css, /\.rig \.beam \{[^}]*visibility: hidden;[^}]*\}\n\.art \.rig \.beam \{ visibility: visible; \}/);
  assert.match(css, /\.rig \.beam \{ animation-name: beam-in; \}/, 'in flight: hidden, not just transparent, until night shows it');
  assert.match(css, /@keyframes beam-in \{ from \{ opacity: 0; visibility: hidden; \} to \{ opacity: 1; visibility: visible; \} \}/);
});

test('the gear really comes up: the first picture goes once the gear-up one is decoded, and a picture with no source draws nothing', () => {
  const css = read('home.css');
  assert.match(css, /\.plane\.p-golden \{ --tl: --hero; --r0: exit 45%; --r1: exit 52%; \}/, 'after the gear-up picture is in (exit 30-45 %)');
  assert.match(css, /\.geared \.rig \.plane\.p-golden \{ animation-name: fade-out; \}/);
  assert.doesNotMatch(css, /(^|[,{]\s*)\.rig \.plane\.p-golden[^{]*\{[^}]*animation-name/m, 'never before .geared: without the gear-up picture the plane would vanish');
  assert.match(css, /\.rig img\.plane:not\(\[src\], \[srcset\]\) \{ visibility: hidden; \}/);
  const js = read('js/home.js');
  assert.match(js, /classList\.contains\('p-gearup'\)\) \{\s*decoded\.then\(\(\) => \{\s*html\.classList\.add\('geared'\)/);
  const pose = home.match(/<div class="pose">([\s\S]*?)<i class="beam">/)[1];
  const order = [...pose.matchAll(/class="plane (p-[\w-]+)"/g)].map((m) => m[1]);
  assert.deepEqual(order, ['p-golden', 'p-gearup', 'p-goldgu', 'p-dusk', 'p-nightgu', 'p-night'], 'the pictures in the order the flight shows them, each over the last');
});

test('the home keeps every SEO part of the live home', () => {
  assert.equal(B.htmlToText(pick(home, /<title>([\s\S]*?)<\/title>/)), 'Meetbell: free meeting reminder app for Windows and Mac');
  assert.match(home, /<meta name="description" content="A free Windows and Mac app: a little airliner flies across your screen before every meeting, towing your reminder\. Join in one click\. No account, no ads\." \/>/);
  assert.match(home, new RegExp(`<link rel="canonical" href="${CONFIG.siteUrl}" />`));
  for (const tag of ['og:type', 'og:site_name', 'og:title', 'og:description', 'og:url', 'og:image', 'og:image:alt']) assert.match(home, new RegExp(`<meta property="${tag}" content="[^"]+" />`), tag);
  for (const tag of ['twitter:card', 'twitter:title', 'twitter:description', 'twitter:image']) assert.match(home, new RegExp(`<meta name="${tag}" content="[^"]+" />`), tag);
  const types = [...home.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])['@type']);
  assert.deepEqual(types, ['SoftwareApplication', 'Person', 'WebSite', 'Organization', 'VideoObject'], 'and the flight clip (WEB-10)');
  const main = pick(home, /<main[^>]*>([\s\S]*?)<\/main>/);
  const footer = pick(home, /<footer>([\s\S]*?)<\/footer>/);
  const nav = pick(home, /<header class="top">([\s\S]*?)<\/header>/);
  for (const part of [main, footer, nav]) assert.doesNotMatch(part, new RegExp(`href="${CONFIG.siteUrl}`), 'internal links are relative');
  for (const page of ['features.html', 'faq.html', 'guides.html', 'privacy.html', 'for-it.html', 'about.html', 'compare-windows-notifications.html']) assert.ok(main.includes(`href="${page}"`), `main links ${page}`);
  assert.ok(footer.includes('href="accessibility.html"'), 'the accessibility statement');
  const hero = pick(home, /<section class="sky-hero"[^>]*>([\s\S]*?)<\/section>/);
  const links = [...hero.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1]);
  // a phone's "Send the link to my computer" with the two store pages under it (WEB-7; shown on a narrow touch screen
  // only), then the two stores' buttons: no link in the hero leads anywhere but the stores or the visitor's own e-mail
  assert.deepEqual(links, [B.sendHref(CONFIG.siteUrl), B.msStoreLink(CONFIG), CONFIG.macStoreUrl, B.msStoreLink(CONFIG), CONFIG.macStoreUrl], 'the hero\'s only links are the phone\'s e-mail and the two stores');
  const works = [...pick(main, /<ul class="works">([\s\S]*?)<\/ul>/).matchAll(/<li>/g)].length;
  assert.equal(works, 15, 'the works-with row');
  assert.doesNotMatch(home, /hreflang/, 'one language, no hreflang (as the live home)');
  assert.equal((home.match(/<h2[\s>]/g) || []).length, 13, 'every section keeps its heading (and the footer\'s four)');
});

test('layOut: the skipped signs are laid out in the page\'s order, in quiet moments, as many as fit in each one', () => {
  const laid = [];
  const queue = [];
  const sign = (n) => ({ classList: { add: (c) => laid.push(`${n}.${c}`) }, getBoundingClientRect: () => laid.push(`${n}:layout`) });
  const quiet = (...left) => ({ timeRemaining: () => (left.length ? left.shift() : 0) });
  let finished = false;
  Home.layOut(['a', 'b', 'c', 'd', 'e'].map(sign), (fn) => queue.push(fn), () => (finished = true));
  assert.deepEqual(laid, ['a.laid'], 'the first at once, with no layout forced (the next frame lays it out)');
  queue.shift()(quiet(40, 12));
  assert.deepEqual(laid.slice(1), ['b.laid', 'b:layout', 'c.laid', 'c:layout'], 'a quiet moment: laid out there and then, while more than 25 ms are left');
  assert.equal(finished, false);
  queue.shift()(quiet(0));
  assert.deepEqual(laid.slice(5), ['d.laid', 'd:layout'], 'at least one each time, even with no time left');
  queue.shift()();
  assert.deepEqual(laid.slice(7), ['e.laid'], 'without a deadline (no requestIdleCallback): one, laid out by the next frame');
  assert.equal(finished, true, 'done with the last one');
  assert.equal(queue.length, 0, 'nothing scheduled after the last');
  Home.layOut([], () => assert.fail('nothing to schedule'), () => (finished = 'empty'));
  assert.equal(finished, 'empty');
});

test('the first paint lays out the hero and the sign under it alone: the signs below are skipped until js/home.js lays them out', () => {
  const css = read('home.css');
  assert.match(css, /\.stage:not\(\.land\) \.sign, \.foot \.sign \{ content-visibility: auto; contain-intrinsic-block-size: \d+px; \}/, 'a fixed guess: "auto" made Chrome lay every skipped sign out in one long task after the first paint');
  assert.match(css, /\.stage:not\(\.land\) \.sign\.laid, \.foot \.sign\.laid, #how > \.sign:first-child \{ content-visibility: visible; \}/, 'laid out for good, and the one just under the first screen never skipped (it was laid out in one long task right after the first paint)');
  const js = read('js/home.js');
  assert.match(js, /layOut\(doc\.querySelectorAll\('\.stage:not\(\.land\) \.sign, \.foot \.sign'\), idle\)/);
});

test('on a desktop the plane climbs away first (shrinks where it is), then glides to its slot: the rising headline is hidden less', () => {
  // measured with the plane's own opaque mask and the card's box (1440 x 900): an h1 line more than 10 % hidden for
  // 552 px of scroll when it moved and shrank together, 368 px shrinking over the first 15 %; at 40 % the card sat
  // over the words longer (600 px), moving down first was worse too (600 px); a phone gained nothing (400 px either way)
  const css = read('home.css');
  assert.match(css, /@keyframes fly-in \{[^@]*to \{ transform: translate\(0, calc\(var\(--dy\) \+ 78svh\)\) scale\(var\(--s\)\); \}/, 'in from the left to the same slot, the 78svh it went up given back');
  // (the climb then set off at once, ease-out, so the card is away before the kicker under it has risen)
  assert.match(css, /@keyframes rig-climb \{ 0% \{ transform: none; animation-timing-function: cubic-bezier\(0\.2, 0\.6, 0\.4, 1\); \} 15% \{ transform: scale\(var\(--s\)\); animation-timing-function: cubic-bezier\(0\.45, 0, 0\.3, 1\); \} to \{ transform: translate\(var\(--dx\), var\(--dy\)\) scale\(var\(--s\)\); \} \}/);
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\) and \(min-width: 1100px\), \(prefers-reduced-motion: no-preference\) and \(min-width: 1024px\) and \(max-height: 699px\) \{\n  \.rig \{ animation-name: rig-climb; \}\n  \.rig \.slot \{ animation-name: none; \}\n\}/, 'on the desktop flight only, never with reduced motion');
});

test('on a tall desktop the headline hands over to the plane: the kicker and h1 fade out before the plane\'s lane reaches them, the climb starts with the first scroll', () => {
  const css = read('home.css');
  const block = (css.match(/@media \(prefers-reduced-motion: no-preference\) and \(min-width: 1100px\) and \(min-height: 700px\) \{([\s\S]*?)\n\}/) || [])[1];
  assert.ok(block, 'tall desktops only, never with reduced motion (a short laptop\'s words stand beside the plane)');
  assert.match(block, /\.sky-hero \{ max-height: 100svh; justify-content: safe flex-end; \}/, 'the hero\'s box is the screen\'s height, its words where they were (safe: overflowing below, not above)');
  assert.match(block, /\.sky-hero h1 \{ animation-name: hand-over;[^}]*animation-timeline: var\(--tl\); animation-range: var\(--r0\) var\(--r1\); \}/);
  assert.match(css, /\.sky-hero h1 \{ --tl: --hero; --r0: exit \d+%; --r1: exit \d+%; \}/);
  assert.match(css, /@keyframes hand-over \{ to \{ opacity: 0; \} \}/);
  assert.doesNotMatch(block, /\.lead|\.act|\.btn/, 'the lead and the store buttons stay');
  assert.match(css, /\.sda-fallback :is\([^)]*\.sky-hero h1/, 'the Firefox fallback drives it');
  assert.match(css, /@supports not \(\(animation-timeline: scroll\(\)\) and \(timeline-scope: --a\)\) \{\s*:is\([^)]*\.sky-hero h1/, 'held visible before the fallback runs');
});

test('the white-out inside the deck keeps its beat in less scroll: 80 % of a screen, 70 % on a phone (a full screen read as the page ending)', () => {
  const css = read('home.css');
  assert.match(css, /#st-deck \{ view-timeline: --deck block; height: 80vh; \}/);
  assert.match(css, /@media \(max-width: 759px\) \{ #st-deck \{ height: 70svh; \} \}/);
});

// the white-out's keyframes as [progress %, opacity] stops, and its opacity at any point of the deck
const stops = (css, name) => {
  const body = (css.match(new RegExp(`@keyframes ${name} \\{([^@]*?\\})\\s*\\}`)) || [])[1] || '';
  return [...body.matchAll(/([\d.%,\s]+)\{\s*opacity:\s*([\d.]+);\s*\}/g)].flatMap((m) => m[1].split(',').map((p) => [parseFloat(p), Number(m[2])])).sort((a, b) => a[0] - b[0]);
};
const at = (s, p) => {
  for (let i = 1; i < s.length; i++) if (p <= s[i][0]) return s[i - 1][1] + ((s[i][1] - s[i - 1][1]) * (p - s[i - 1][0])) / (s[i][0] - s[i - 1][0] || 1);
  return s[s.length - 1][1];
};

test('the white-out has a line to read: it comes and goes inside the veil\'s bright middle, and never without the veil', () => {
  const css = read('home.css');
  const deck = pick(home, /(<div class="deck-gap" id="st-deck"[^>]*>[\s\S]*?<\/div>)/);
  assert.ok(deck, 'the deck');
  assert.doesNotMatch(deck, /aria-hidden/, 'the line is read too');
  // the next chapter's plain name (the Fable review: a decorative sentence there said nothing)
  assert.match(deck, /<p class="col deck-line">Your day<\/p>/);
  assert.match(css, /\.deck-line \{ --tl: --deck; --r0: cover 0%; --r1: cover 100%; \}/, 'on the deck\'s own timeline, as the veil');
  assert.match(css, /\.veil \{ --tl: --deck; --r0: cover 0%; --r1: cover 100%; \}/);
  const veil = stops(css, 'white-out');
  const line = stops(css, 'deck-line');
  assert.ok(veil.length >= 5 && line.length >= 4, 'both sets of keyframes read');
  for (let p = 0; p <= 100; p += 0.5) if (at(line, p) > 0) assert.ok(at(veil, p) >= 0.6, `at ${p} % the line shows (${at(line, p).toFixed(2)}) over a veil of only ${at(veil, p).toFixed(2)}`);
  assert.equal(Math.max(...line.map((s) => s[1])), 1, 'fully there at the veil\'s brightest');
  assert.match(css, /#st-deck \{[^}]*background-color: rgb\(/, 'the white-out\'s own colour behind the line, for a check that reads the page\'s colours (the world always paints over it)');
  for (const block of [/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/, /@media \(forced-colors: active\) \{([\s\S]*?)\n\}/]) assert.match(css.match(block)[1], /\.deck-line \{ display: none; \}/, 'no veil, no line');
  assert.match(css, /\.sda-fallback :is\([^)]*\.deck-line/, 'the Firefox fallback drives it');
  assert.match(css, /@supports not \(\(animation-timeline: scroll\(\)\) and \(timeline-scope: --a\)\) \{\s*:is\([^)]*\.deck-line/, 'held at its start before the fallback runs');
});

test('on a phone the dark signs are a little more opaque, so the white card on its tow line does not ghost through them', () => {
  const css = read('home.css');
  // (the published home.css has no comments: the phone block opens with the signs' rule)
  const phone = css.match(/@media \(max-width: 759px\) \{\n  \.sign \{([^}]*)\}/);
  assert.ok(phone, 'the phone rule for the signs');
  assert.match(phone[1], /background: rgb\(12, 16, 46\);/, 'solid: at 92 % the card\'s words read through, at 97 % its shape');
  assert.match(css, /\.sign\.light \{\s*background: rgba\(250, 247, 242, 0\.92\);/, 'the light signs keep their own glass');
});

test('where the plane stands over the words, it and its card go up with them (S4); the card is gone before the plane flies in again, so it never shows between or through the signs (WEB-8)', () => {
  const css = read('home.css');
  assert.match(css, /\.rig \.banner \{ --tl: --hero; --r0: exit 64%; --r1: exit 80%; \}/, 'once it is off the screen');
  const over = css.match(/@media \(prefers-reduced-motion: no-preference\) and \(max-width: 1023px\), \(prefers-reduced-motion: no-preference\) and \(max-width: 1099px\) and \(min-height: 700px\) \{([^}]*\})\s*\}/);
  assert.ok(over && /\.rig \.banner \{ animation-name: card-away; \}/.test(over[1]), 'on every screen with the centred layout, and never with reduced motion');
  const tablet = /@media \(max-width: 1023px\), \(max-width: 1099px\) and \(min-height: 700px\) \{([\s\S]*?)\n\}/g;
  assert.ok([...css.matchAll(tablet)].some((m) => /\n  \.rig \{ left: calc\(50% - var\(--w\) \/ 2\);/.test(m[1]) && /\n  \.sky-hero \.say \{ z-index: 4; \}/.test(m[1])), 'the last of the words pass in front of the plane (its z-index is 3)');
  assert.match(css, /@media \(max-width: 1023px\), \(max-width: 1099px\) and \(min-height: 700px\) \{\s*\.rig \{ --r0: cover 100svh; --r1: cover 178svh; \}\s*\}/, 'from the first px of scroll');
  assert.match(css, /@keyframes page-away \{ to \{ transform: translateY\(-78svh\); \} \}/, 'as far up as the scroll goes: 78 of 78');
  assert.match(css, /\.rig \.slot \{ --tl: --hero; --r0: exit 88%; --r1: exit 118%; \}/, 'and in again after the card has gone');
  assert.match(css, /@keyframes card-away \{ to \{ opacity: 0; visibility: hidden; \} \}/, 'hidden at the end, so its buttons leave the Tab order too');
  assert.match(css, /\.sda-fallback :is\([^)]*\.rig \.banner/, 'the Firefox fallback drives it');
});

test('a light sign\'s lazy picture waits as a light box, not a dark one, on a slow line', () => {
  const css = read('home.css');
  assert.match(css, /\.how img \{[^}]*background: #e9e6f2;/);
  assert.doesNotMatch(css, /\.how img \{[^}]*background: #15161d;/);
  assert.match(home, /<ol class="how">\s*<li class="sign light">/, 'the steps are light signs');
});

test('after sunset the flight starts from dusk: the golden hour\'s sky, clouds and the plane\'s light are dusk\'s, never back to golden', () => {
  const css = read('home.css');
  const after = ":is([data-phase='night'], [data-phase='twilight']).art";
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  assert.match(css, new RegExp(`${esc(after)} \\.sky\\.golden \\{ background-image: url\\(img/world/sky-dusk\\.webp\\); \\}`));
  assert.match(css, new RegExp(`${esc(after)} \\.cl\\.w-golden:is\\(\\.g-far1, \\.g-far2, \\.g-mid\\) \\{ background-image: url\\(img/sky/dusk-whole\\.webp\\); \\}`));
  assert.match(css, new RegExp(`${esc(after)} \\.cl\\.soft\\.w-golden \\{ background-image: url\\(img/world/cloud-dusk-soft\\.webp\\); \\}`));
  // js/live-sky.js gives every picture its data-night-srcset after dark (twilight too): the plane brought back over
  // the live sky is then lit for dusk
  const goldgu = home.match(/<img class="plane p-goldgu"[^>]*>/)[0];
  assert.match(goldgu, /data-night-srcset="img\/sky\/plane-dusk-gearup-725\.webp 725w, img\/sky\/plane-dusk-gearup-1360\.webp 1360w"/);
  assert.match(goldgu, /data-day-srcset="img\/sky\/plane-golden-gearup-725\.webp/, 'a day visitor still flies into the golden hour');
});

test('a short laptop (under 700 px tall) lays the first screen in two columns, and from 1024 px wide flies the desktop lane', () => {
  const css = read('home.css');
  const short = css.match(/@media \(max-height: 699px\) and \(min-width: 760px\) \{([\s\S]*?)\n\}/);
  assert.ok(short, 'the short-screen block');
  assert.match(short[1], /\.sky-hero \{[^}]*padding-top: calc\(var\(--nav-solid\) \+ 24px\);/, 'the words begin under the navigation, not under the card');
  assert.match(short[1], /\.sky-hero \.say \{[^}]*display: block;[^}]*margin-inline-start: calc\(50vw - var\(--m\)\);/, 'beside the plane, in the right half');
  assert.match(short[1], /\.rig \{ left: 4vw;[^}]*--dx: calc\(var\(--lane-c\) - var\(--w\) \* var\(--s\) \/ 2 - 4vw\);/, 'the plane on the left half, its cruise slot where it always was');
  assert.match(short[1], /body \{ --w: min\(460px, 44vw\); --cz: 0\.96;/);
  assert.match(short[1], /\[data-ink='light'\] \.cl\.w-golden\.hero-cloud \{ --om: 0; \}/, 'behind white words the moonlit cloud fades out early');
  assert.match(css, /@media \(max-height: 699px\) and \(min-width: 760px\) and \(max-width: 1023px\) \{[^@]*body \{ --wheel-x: calc\(4vw \+ 0\.547 \* var\(--w\) \* var\(--s\)\); \}\s*\.rig \{ --dx: 0px; \}/, 'narrower, the plane keeps to the left, the runway under its wheels');
  // seo-1's breakpoint: a 1093 px wide laptop (1366 x 768 at 125 %) is a desktop, not a tablet
  for (const m of css.matchAll(/@media ([^{]*1099px[^{]*)\{/g)) assert.equal(m[1].trim().replaceAll('(prefers-reduced-motion: no-preference) and ', ''), '(max-width: 1023px), (max-width: 1099px) and (min-height: 700px)', 'every tablet rule leaves out short screens from 1024 px');
  assert.match(css, /@media \(min-width: 1100px\), \(min-width: 1024px\) and \(max-height: 699px\) \{\n  body \{ --col: min\(680px, 46vw\);/);
});

// ---------- in a real browser (skipped where there is no Chrome) ----------
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].some((p) => fs.existsSync(p)) || !!process.env.CHROME_PATH;

async function withHome(opts, fn) {
  const { launchChrome } = require('../shoot-pages.js');
  const { startServer } = require('../site-audit.js');
  const { server, base } = await startServer(ROOT);
  const chrome = await launchChrome();
  try {
    const tab = await chrome.open(base + 'index.html?at=golden', { theme: 'dark', ...opts });
    await tab.evaluate("new Promise((r) => { const t0 = Date.now(); const t = () => (document.documentElement.classList.contains('ready') || Date.now() - t0 > 8000 ? r() : setTimeout(t, 50)); t(); })");
    return await fn(tab);
  } finally {
    await chrome.close();
    server.close();
  }
}

test('in Chrome: the plane\'s stacked pictures stay exactly on top of each other at every scroll position', { skip: !CHROME, timeout: 180000 }, async () => {
  for (const view of [{ width: 1440, height: 900 }, { width: 1280, height: 590, deviceScaleFactor: 1.5 }, { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }]) {
    await withHome(view, async (tab) => {
      const max = await tab.evaluate('document.documentElement.scrollHeight - innerHeight');
      let worst = 0;
      for (let i = 0; i <= 24; i++) {
        const y = Math.round((i / 24) * max);
        const d = await tab.evaluate(`(async () => {
          scrollTo(0, ${y});
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          const r = [...document.querySelectorAll('.rig img.plane')].map((p) => p.getBoundingClientRect());
          return Math.max(...r.map((b) => Math.max(Math.abs(b.left - r[0].left), Math.abs(b.top - r[0].top), Math.abs(b.width - r[0].width), Math.abs(b.height - r[0].height))));
        })()`);
        worst = Math.max(worst, d);
      }
      assert.ok(worst < 0.01, `${view.width} x ${view.height}: the pictures are ${worst} px apart`);
    });
  }
});

test('in Chrome: at 320 px nothing reaches past the screen\'s edge once the flight\'s pictures have come (the audit\'s reflow scan)', { skip: !CHROME, timeout: 120000 }, async () => {
  // the site audit's own scan, wherever its Tab walk leaves the page (the first scroll brings .art): the landing
  // light's beam, transparent until night and lit from then on, reached 48-128 px past a 320 px screen
  await withHome({ width: 320, height: 800 }, async (tab) => {
    await tab.evaluate(fs.readFileSync(path.join(__dirname, '..', 'site-audit-inpage.js'), 'utf8') + ';true');
    const r = await tab.evaluate(`(async () => {
      const settle = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 300))));
      scrollTo(0, 1);
      await new Promise((r) => setTimeout(r, 300));
      const out = { art: document.documentElement.classList.contains('art'), at: {} };
      const max = document.documentElement.scrollHeight - innerHeight;
      for (const [name, y] of [['top', 0], ['night', document.querySelector('#st-night').getBoundingClientRect().top + scrollY], ['landing', max]]) {
        scrollTo(0, y);
        await settle();
        const s = __a11y.overflowScan();
        out.at[name] = { wide: s.wide, over: s.docScrollWidth > s.vw, beam: getComputedStyle(document.querySelector('.rig .beam')).visibility };
      }
      return out;
    })()`);
    assert.ok(r.art, 'the flight\'s pictures were asked for');
    for (const [name, a] of Object.entries(r.at)) {
      assert.deepEqual(a.wide, [], `${name}: no element past the edge`);
      assert.equal(a.over, false, `${name}: no sideways scroll`);
    }
    assert.equal(r.at.top.beam, 'hidden', 'the beam is not there before night');
    assert.equal(r.at.landing.beam, 'visible', 'and lights the landing');
  });
});

test('in Chrome: a short laptop\'s first screen shows the h1, the lead and the store button beside the plane and its card, and the plane never crosses the words as the hero leaves', { skip: !CHROME, timeout: 420000 }, async () => {
  // 1366 x 768 at 125 % and the owner's 1280 x 720 at 150 % (590 px of page under the browser's bars); stacked, the
  // h1 began under the card at 595 of 614 px and the store button at 898
  for (const view of [{ width: 1093, height: 614, deviceScaleFactor: 1.25 }, { width: 1280, height: 590, deviceScaleFactor: 1.5 }, { width: 800, height: 500 }]) {
    await withHome(view, async (tab) => {
      const r = await tab.evaluate(`(async () => {
        const box = (s) => document.querySelector(s).getBoundingClientRect();
        const at0 = { vh: innerHeight, h1: box('#hero-h').bottom, lead: box('.sky-hero .lead').bottom, btn: box('.sky-hero .btn').bottom, card: box('.rcard').bottom };
        // the words' boxes on screen against the plane's box and the card's, at every 24 px of the hero's way out
        const over = [];
        const end = box('.sky-hero').height;
        for (let y = 0; y <= end; y += 24) {
          scrollTo(0, y);
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          for (const s of ['#hero-h', '.sky-hero .lead', '.sky-hero .act']) {
            const w = box(s);
            if (w.bottom <= 0 || w.top >= innerHeight) continue;
            for (const p of [box('.rig .pose'), box('.rcard')]) {
              const ix = Math.min(w.right, p.right) - Math.max(w.left, p.left);
              const iy = Math.min(w.bottom, p.bottom, innerHeight) - Math.max(w.top, p.top, 0);
              if (ix > 0 && iy > 0) over.push(s + ' at ' + y + ' px: ' + Math.round(ix) + ' x ' + Math.round(iy));
            }
          }
        }
        return { ...at0, over };
      })()`);
      for (const k of ['h1', 'lead', 'btn', 'card']) assert.ok(r[k] <= r.vh, `${view.width} x ${view.height}: the ${k} ends at ${Math.round(r[k])} of ${r.vh} px`);
      assert.deepEqual(r.over, [], `${view.width} x ${view.height}: no word under the plane or its card`);
    });
  }
});

test('in Chrome: every sign skipped on the first paint is laid out soon after, for good, at its real size', { skip: !CHROME, timeout: 240000 }, async () => {
  for (const view of [{ width: 390, height: 844, deviceScaleFactor: 2, mobile: true }, { width: 1440, height: 900 }]) {
    await withHome(view, async (tab) => {
      const r = await tab.evaluate(`(async () => {
        const signs = [...document.querySelectorAll('.stage:not(.land) .sign, .foot .sign')];
        const t0 = Date.now();
        while (signs.some((s) => !s.classList.contains('laid')) && Date.now() - t0 < 30000) await new Promise((r) => setTimeout(r, 200));
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const read = () => ({ h: document.documentElement.scrollHeight, boxes: signs.map((s) => Math.round(s.getBoundingClientRect().height)).join(',') });
        const ms = Date.now() - t0;
        const laid = read();
        const count = signs.filter((s) => s.classList.contains('laid')).length;
        // the same signs with nothing skipped at all: the page must be exactly as it was laid out
        signs.forEach((s) => s.style.setProperty('content-visibility', 'visible'));
        const plain = read();
        return { n: signs.length, laid: count, ms, same: laid.h === plain.h && laid.boxes === plain.boxes, h: laid.h, plainH: plain.h };
      })()`);
      // every sign but the landing's gate
      assert.equal(r.n, (home.match(/class="[^"]*\bsign\b[^"]*"/g) || []).length - 1, 'the signs below the first screen');
      assert.equal(r.laid, r.n, `${view.width}: every sign laid out (${r.laid} of ${r.n} after ${r.ms} ms)`);
      assert.ok(r.ms < 15000, `${view.width}: all of them within 15 s of the test's look (${r.ms} ms)`);
      assert.ok(r.same, `${view.width}: laid out as if never skipped (${r.h} vs ${r.plainH} px)`);
    });
  }
});

test('in Chrome: with reduced motion nothing animates, and one still plane stays in the hero', { skip: !CHROME, timeout: 120000 }, async () => {
  for (const view of [{ width: 1440, height: 900 }, { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }]) {
    await withHome({ ...view, reducedMotion: true }, async (tab) => {
      await tab.evaluate('new Promise((r) => setTimeout(r, 800))');
      const r = await tab.evaluate(`(async () => {
        const before = document.getAnimations().length;
        scrollTo(0, 3000);
        await new Promise((r) => setTimeout(r, 300));
        const visible = [...document.querySelectorAll('.rig img.plane')].filter((p) => p.checkVisibility({ checkOpacity: true }) && p.getBoundingClientRect().width > 0).length;
        const rig = document.querySelector('.rig').getBoundingClientRect();
        return { before, after: document.getAnimations().length, visible, world: getComputedStyle(document.querySelector('.world')).display, rigTop: rig.top };
      })()`);
      assert.equal(r.before, 0, `${view.width}: no animation`);
      assert.equal(r.after, 0, `${view.width}: none after a scroll either`);
      assert.equal(r.visible, 1, 'one plane picture');
      assert.equal(r.world, 'none', 'no moving world');
      assert.ok(r.rigTop < -2000, 'the plane stays in the hero, which has scrolled away');
    });
  }
});

test('in Chrome: in the white-out the line is there to read at every size, clear of the plane and its card, and passes the audit\'s contrast scan', { skip: !CHROME, timeout: 600000 }, async () => {
  const INPAGE = fs.readFileSync(path.join(ROOT, '_tools', 'site-audit-inpage.js'), 'utf8');
  for (const view of [{ width: 1440, height: 900 }, { width: 1280, height: 590, deviceScaleFactor: 1.5 }, { width: 1093, height: 614, deviceScaleFactor: 1.25 }, { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }]) {
    await withHome(view, async (tab) => {
      await tab.evaluate(INPAGE + ';true');
      const r = await tab.evaluate(`(async () => {
        // the page settled first, as a reader scrolling down meets it: every sign the first paint skipped laid out (the
        // wait of the test above), so the deck's middle measured here is where it stays. (Measured before, the deck's
        // place moved under the scroll and the white-out was missed; the 20 s open() used to wait hid that.)
        const signs = [...document.querySelectorAll('.stage:not(.land) .sign, .foot .sign')];
        const t0 = Date.now();
        while (signs.some((s) => !s.classList.contains('laid')) && Date.now() - t0 < 30000) await new Promise((r) => setTimeout(r, 200));
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const deck = document.getElementById('st-deck');
        const top = deck.getBoundingClientRect().top + scrollY;
        // the deck's view timeline (cover): its middle, where the veil is brightest
        scrollTo(0, top - innerHeight + (deck.offsetHeight + innerHeight) * 0.5);
        await new Promise((r) => setTimeout(r, 700));
        const line = document.querySelector('.deck-line');
        const b = line.getBoundingClientRect();
        const clear = ['.rig .pose', '.rcard'].map((s) => document.querySelector(s).getBoundingClientRect()).every((p) => Math.min(b.right, p.right) <= Math.max(b.left, p.left) || Math.min(b.bottom, p.bottom) <= Math.max(b.top, p.top));
        const scan = __a11y.textScan().filter((t) => t.text === 'Your day');
        return { op: Number(getComputedStyle(line).opacity), veil: Number(getComputedStyle(document.querySelector('.veil')).opacity), top: b.top, bottom: b.bottom, left: b.left, right: b.right, vw: innerWidth, vh: innerHeight, clear, scan };
      })()`);
      const v = `${view.width} x ${view.height}`;
      assert.ok(r.op > 0.95 && r.veil > 0.8, `${v}: the line (${r.op}) over the bright veil (${r.veil})`);
      assert.ok(r.top >= 0 && r.bottom <= r.vh && r.left >= 0 && r.right <= r.vw, `${v}: inside the screen`);
      assert.ok(r.clear, `${v}: clear of the plane and its card`);
      assert.ok(r.scan.length && r.scan.every((t) => t.ratio >= t.need), `${v}: contrast ${JSON.stringify(r.scan)}`);
    });
  }
});

test('in Chrome: on tall desktops no visible word is ever under the plane or its card as the hero leaves, and the lead and the store button stay', { skip: !CHROME, timeout: 600000 }, async () => {
  for (const view of [{ width: 1440, height: 900 }, { width: 1536, height: 864 }, { width: 1920, height: 1080 }]) {
    await withHome(view, async (tab) => {
      const r = await tab.evaluate(`(async () => {
        const vis = (el) => { let o = 1; for (let n = el; n && n.nodeType === 1; n = n.parentElement) o *= Number(getComputedStyle(n).opacity); return o; };
        const at0 = { btn: document.querySelector('.sky-hero .btn').getBoundingClientRect().bottom, vh: innerHeight };
        const over = [];
        let faded = 1;
        const end = document.querySelector('.sky-hero').getBoundingClientRect().height;
        for (let y = 0; y <= end; y += 24) {
          scrollTo(0, y);
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          const blockers = [...document.querySelectorAll('.rig img.plane')].filter((p) => vis(p) > 0.05).slice(0, 1).concat(document.querySelector('.rcard')).map((p) => p.getBoundingClientRect());
          for (const s of ['.sky-hero h1', '.sky-hero .lead', '.sky-hero .act a']) for (const el of document.querySelectorAll(s)) {
            if (vis(el) < 0.05) continue;
            if (s !== '.sky-hero h1') faded = Math.min(faded, vis(el));
            const range = document.createRange();
            range.selectNodeContents(el);
            for (const b of range.getClientRects()) for (const p of blockers) {
              const ix = Math.min(b.right, p.right) - Math.max(b.left, p.left);
              const iy = Math.min(b.bottom, p.bottom, innerHeight) - Math.max(b.top, p.top, 0);
              if (ix > 1 && iy > 1) over.push(s + ' at ' + y);
            }
          }
        }
        return { ...at0, over: [...new Set(over)], faded };
      })()`);
      const v = `${view.width} x ${view.height}`;
      assert.ok(r.btn <= r.vh, `${v}: the store button in the first screen`);
      assert.deepEqual(r.over, [], `${v}: no visible word under the plane or its card`);
      assert.equal(r.faded, 1, `${v}: the lead and the store buttons never fade`);
    });
  }
});

test('the headline keeps to two lines in its column (container units), the same size as before at the common sizes', () => {
  const css = read('home.css');
  assert.match(css, /\.sky-hero \.say \{[^}]*container-type: inline-size;[^}]*\}/);
  const m = css.match(/font-size: clamp\(40px, min\(6\.1vw, 9\.6svh, \(100cqi - 56px\) \* 5 \/ 9 \/ ([\d.]+)\), 92px\);/);
  assert.ok(m, 'the cap by the column, after the plain rule (a browser without container units keeps that one)');
  const cap = (vw) => ((vw - 128 - 56) * 5) / 9 / Number(m[1]);
  const was = (vw, vh) => Math.min(Math.max(40, Math.min(0.061 * vw, 0.096 * vh)), 92);
  for (const [vw, vh] of [[1440, 900], [1366, 768], [1280, 720], [1536, 864], [1920, 1080]]) assert.ok(cap(vw) >= was(vw, vh), `${vw} x ${vh}: as it was (${was(vw, vh).toFixed(2)} px)`);
  assert.ok(cap(1366) < was(1366, 900), '1366 x 900: smaller, so it keeps to two lines');
  // (SL-25) "arrives by air." is one unit: at 1920 x 800 the column fit "arrives" on the first line and left "by air."
  assert.match(read('index.html'), /Your next meeting arrives&nbsp;by&nbsp;air\.<\/h1>/);
});

// (FIX-SITE) 1024 x 768 and the tablet sizes: the card covered the kicker there (the banner zooms with --cz); 1280 x 800 and
// 1100 x 800 took the headline past the fold. (SL-19) Browser windows, not screens: a 1440 x 900 MacBook Air's page is
// 1440 x 788 in Chrome and 1440 x 810 in Safari, a 1600 x 900 laptop's 1600 x 789; there "arrives by air." was cut at
// the fold. The headline ends at least 8 px above it, its descenders whole.
test('in Chrome: at load no word sits under the plane or its card at any common laptop or desktop size, nor on a phone', { skip: !CHROME, timeout: 900000 }, async () => {
  const { launchChrome } = require('../shoot-pages.js');
  const { startServer } = require('../site-audit.js');
  const { server, base } = await startServer(ROOT);
  const chrome = await launchChrome();
  const bad = [];
  try {
    for (const view of [{ width: 1280, height: 720 }, { width: 1366, height: 768 }, { width: 1366, height: 900 }, { width: 1440, height: 900 }, { width: 1536, height: 864 }, { width: 1920, height: 1080 }, { width: 1280, height: 590, deviceScaleFactor: 1.5 }, { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }, { width: 1024, height: 768 }, { width: 1099, height: 768 }, { width: 768, height: 1024, deviceScaleFactor: 2, mobile: true }, { width: 1280, height: 800 }, { width: 1100, height: 800 }, { width: 1200, height: 880 }, { width: 1440, height: 788 }, { width: 1440, height: 810 }, { width: 1600, height: 789 }, { width: 1366, height: 800 }, { width: 1400, height: 800 }, { width: 1470, height: 844 }, { width: 1600, height: 810 }, { width: 1440, height: 860 }, { width: 393, height: 727, deviceScaleFactor: 3, mobile: true }, { width: 412, height: 732, deviceScaleFactor: 3, mobile: true }, { width: 430, height: 739, deviceScaleFactor: 3, mobile: true }, { width: 360, height: 740, deviceScaleFactor: 3, mobile: true }, { width: 1920, height: 800 }, { width: 1920, height: 860 }]) {
      const tab = await chrome.open(base + 'index.html?at=golden', { theme: 'dark', ...view });
      const over = await tab.evaluate(`(() => {
        const blockers = [document.querySelector('.rig img.plane.p-golden'), document.querySelector('.rcard')].map((p) => p.getBoundingClientRect());
        const out = [];
        for (const s of ['.sky-hero h1', '.sky-hero .lead', '.sky-hero .act a', '.sky-hero .hero-facts li']) for (const el of document.querySelectorAll(s)) {
          const range = document.createRange();
          range.selectNodeContents(el);
          for (const b of range.getClientRects()) for (const p of blockers) {
            const ix = Math.min(b.right, p.right) - Math.max(b.left, p.left);
            const iy = Math.min(b.bottom, p.bottom) - Math.max(b.top, p.top);
            if (ix > 1 && iy > 1) out.push(s + ' ' + Math.round(ix) + ' x ' + Math.round(iy));
          }
        }
        // on a laptop or desktop the headline and the store button are whole in the first screen
        if (innerWidth >= 1024 && innerHeight >= 700) {
          const btn = [...document.querySelectorAll('.sky-hero .act a')].find((e) => e.getBoundingClientRect().width > 0);
          for (const [n, e, room] of [['h1', document.querySelector('.sky-hero h1'), 8], ['button', btn, 0]]) if (e.getBoundingClientRect().bottom > innerHeight - room) out.push(n + ' within ' + room + ' px of the fold or past it by ' + Math.round(e.getBoundingClientRect().bottom - innerHeight + room));
        }
        // (SL-27) on a phone up to 840 px tall the visible button ("Send the link to my computer" with a touch screen) is
        // whole in the first screen, with room under it
        if (innerWidth < 760 && innerHeight <= 840) {
          const btn = [...document.querySelectorAll('.sky-hero .act a, .sky-hero .send-btn')].find((e) => e.getBoundingClientRect().width > 0);
          if (!btn) out.push('no button shows');
          else if (btn.getBoundingClientRect().bottom > innerHeight - 16) out.push('phone button within 16 px of the fold or past it by ' + Math.round(btn.getBoundingClientRect().bottom - innerHeight + 16));
        }
        // (SL-25) "arrives by air." stays on one line: a wide, short window broke it as "Your next meeting arrives / by air."
        {
          const h1 = document.querySelector('.sky-hero h1');
          const text = [...h1.childNodes].filter((x) => x.nodeType === 3).pop();
          const top = (word) => { const i = text.data.indexOf(word); const r = document.createRange(); r.setStart(text, i); r.setEnd(text, i + word.length); return Math.round(r.getBoundingClientRect().top); };
          if (top('arrives') !== top('air.')) out.push('"arrives" and "by air." on different lines');
        }
        return out;
      })()`);
      await tab.close();
      if (over.length) bad.push(`${view.width} x ${view.height}: ${over.join(', ')}`);
    }
  } finally {
    await chrome.close();
    server.close();
  }
  assert.deepEqual(bad, []);
});

test('the world\'s pictures are read after the frame that draws .ready / .art, never in the same task (WEB-18: a long task each)', () => {
  const log = [];
  const win = { requestAnimationFrame: (f) => log.push('frame') && f(), setTimeout: (f) => log.push('task') && f() };
  Home.afterRender(win, () => log.push('read'));
  assert.deepEqual(log, ['frame', 'task', 'read']);
  const src = fs.readFileSync(path.join(ROOT, '_src', 'js', 'home.js'), 'utf8');
  assert.equal((src.match(/afterRender\(root, \(\) => decodeAhead\(urlsOf\(/g) || []).length, 2, 'both reads wait for the frame');
  assert.doesNotMatch(src.replace(/afterRender\(root, \(\) => decodeAhead\(urlsOf\(/g, ''), /decodeAhead\(urlsOf\(/, 'none reads in the task that changed the class');
});

// SL-11: "24 languages" fell alone onto a second line at 1280 x 720, and the kicker left "Mac" alone on a phone.
// SL-13: a Mac read "Windows 10 and 11" before "macOS 13 or later".
test('the hero\'s kicker and facts wrap balanced, and a Mac reads macOS first', () => {
  const css = read('home.css');
  assert.match(css, /\.sky-hero h1 \.kicker \{[^}]*text-wrap: balance;/);
  assert.match(css, /\.sky-hero \.hero-facts \{[^}]*text-wrap: balance;/);
  assert.doesNotMatch(css.match(/\.sky-hero \.hero-facts \{[^}]*\}/)[0], /display: flex/, 'a flex row can\'t balance');
  assert.match(css, /\.sky-hero \.hero-facts \.on-mac, \.mac \.sky-hero \.hero-facts \.off-mac \{ display: none; \}/);
  assert.match(css, /\.mac \.sky-hero \.hero-facts \.on-mac \{ display: inline-block; \}/);
  const facts = read('index.html').match(/<ul class="hero-facts"[^>]*>([\s\S]*?)<\/ul>/)[1];
  const order = [...facts.matchAll(/<li( class="([^"]+)")?>([^<]+)<\/li>/g)].map((m) => [m[2] || '', m[3]]);
  const shown = (mac) => order.filter(([c]) => c !== (mac ? 'off-mac' : 'on-mac')).map(([, t]) => t);
  assert.deepEqual(shown(false).slice(0, 4), ['Free', 'No account', 'Windows 10 and 11', 'macOS 13 or later']);
  assert.match(shown(false)[4], /^\d+ languages$/);
  assert.deepEqual(shown(true).slice(2, 4), ['macOS 13 or later', 'Windows 10 and 11']);
  assert.match(facts, /<!--llms-skip--><li class="on-mac">/, 'the Mac\'s copy isn\'t read twice into llms-full.txt');
});

// SL-7: the tow line began under the picture's foot, 0.17 plane widths below the near engine's nacelle (row 500 of
// 681 at the rope's column, the picture's middle), and faded in from 30 %: the card hung from the air. The banner hangs
// from the picture's bottom edge (snap, eight sizes): the rope grows up from there to the nacelle.
test('the tow line reaches up to the plane nacelle and the card stays where it was', () => {
  const css = read('_src/home.css');
  const plane = css.match(/\.rig \.plane \{[^}]*width: ([\d.]+)%;[^}]*aspect-ratio: 1360 \/ 681;/);
  const height = (Number(plane[1]) / 100) * 681 / 1360; // the picture's height, in rig widths
  // --up is set on the banner (SL-20: its pivot shares it), the rope reads it
  const up = css.match(/\.rig \.banner \{ --up: calc\(([\d.]+) \* var\(--w\) \/ var\(--cz\) \+ (\d+)px\);/);
  const line = css.match(/\.rig \.rope \{ [^}]*height: calc\(40px \+ var\(--up\)\); margin-top: calc\(-1 \* var\(--up\)\);[^}]*linear-gradient\(color-mix\(in srgb, var\(--glow\) (\d+)%/);
  assert.ok(up && line, 'the rope grows upward by --up, its height and its margin together');
  const rope = [null, up[1], up[2], line[1]];
  const row = 681 - (Number(rope[1]) / height) * 681;
  assert.ok(Math.abs(row - 500) < 2, `the rope reaches the picture's row ${row.toFixed(1)}, the nacelle's foot (500)`);
  assert.ok(Number(rope[2]) <= 8, 'and tucks under it by a few px, no more');
  assert.ok(Number(rope[3]) >= 80, 'seen from its start');
});

// SL-20: the card swung (js/home.js, up to 6 degrees) and was reeled in (reel-in) about the picture's foot, --up below the
// rope's top: in a swing the rope's top slid about 10 px along the nacelle, and reeled in, the line shrank toward a point
// in the air. Both turn about the rope's top now.
test('the card swings and is reeled in about the rope\'s top, where it meets the nacelle', () => {
  const css = read('_src/home.css');
  const rule = (sel) => { const at = css.indexOf(sel + ' {'); return at < 0 ? '' : css.slice(at, css.indexOf('}', at)); };
  assert.match(rule('.rig .banner'), /--up: calc\(/, 'the banner sets --up, so its own pivot and the rope read one value');
  for (const sel of ['.rig .banner', '.rig .reel']) assert.match(rule(sel), /transform-origin: 50% calc\(-1 \* var\(--up\)\);/, `${sel} turns about the rope's top`);
  assert.doesNotMatch(rule('.rig .rope'), /--up:/, 'the rope doesn\'t set its own (it would stop matching the pivot)');
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /\.rig \.(banner|reel)\b[^{]*\{[^}]*transform-origin: 50% 0/, 'no other rule puts the pivot back at the foot');
  assert.match(read('home.css'), /\.rig \.banner \{--up:calc\(|\.rig \.banner ?\{ ?--up: ?calc\(/, 'the published stylesheet has it too');
});

test('in Chrome: a 6 degree swing keeps the rope\'s top on the nacelle, and reeling in shrinks the line toward it', { skip: !CHROME, timeout: 300000 }, async () => {
  const { launchChrome } = require('../shoot-pages.js');
  const { startServer } = require('../site-audit.js');
  const { server, base } = await startServer(ROOT);
  const chrome = await launchChrome();
  const bad = [];
  try {
    for (const view of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }, { width: 1024, height: 768 }, { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }]) {
      const tab = await chrome.open(base + 'index.html?at=golden', { theme: 'dark', reducedMotion: true, ...view });
      const r = await tab.evaluate(`(() => {
        const banner = document.querySelector('.rig .banner'), reel = document.querySelector('.rig .reel'), rope = document.querySelector('.rig .rope');
        const top = () => { const b = rope.getBoundingClientRect(); return { x: (b.left + b.right) / 2, y: b.top, right: b.right, left: b.left }; };
        reel.style.animation = 'none';
        const at = top();
        banner.style.rotate = '6deg';
        const cw = top();
        banner.style.rotate = '-6deg';
        const ccw = top();
        banner.style.rotate = '';
        reel.style.transform = 'scale(0.5)';
        const half = top();
        reel.style.transform = '';
        return { h: rope.getBoundingClientRect().height, slide: Math.max(cw.right - at.x, at.x - ccw.left) - 1, drop: Math.abs(half.y - at.y), shift: Math.abs(half.x - at.x) };
      })()`);
      await tab.close();
      const v = `${view.width} x ${view.height}`;
      if (!(r.h > 40)) bad.push(`${v}: no rope to measure (${r.h} px tall)`);
      if (r.slide > 2) bad.push(`${v}: in a 6 degree swing the rope's top slides ${r.slide.toFixed(1)} px`);
      if (r.drop > 2 || r.shift > 2) bad.push(`${v}: reeled in to half, the rope's top moves ${r.shift.toFixed(1)} x ${r.drop.toFixed(1)} px`);
    }
  } finally {
    await chrome.close();
    server.close();
  }
  assert.deepEqual(bad, []);
});

// SL-6: a phone's "Send the link to my computer" was an e-mail only; where the browser can share, the share sheet opens.
test('shareSend: the share sheet with the e-mail\'s words and address, the e-mail where there is none or sharing fails', async () => {
  const href = B.sendHref(CONFIG.siteUrl).replace(/&amp;/g, '&');
  const link = (to = href) => {
    const on = {};
    return { href: to, addEventListener: (t, f) => (on[t] = f), click: () => { let stopped = false; on.click({ preventDefault: () => (stopped = true) }); return stopped; } };
  };
  const went = [];
  const go = (h) => went.push(h);
  const tick = () => new Promise((r) => setTimeout(r, 0));
  assert.equal(Home.shareSend([link()], {}, go), 0, 'no share sheet: the e-mail as it is');
  assert.equal(Home.shareSend([link()], undefined, go), 0);
  const shared = [];
  const a = link();
  assert.equal(Home.shareSend([a], { share: (d) => (shared.push(d), Promise.resolve()) }, go), 1);
  assert.ok(a.click(), 'the e-mail is not opened as well');
  await tick();
  assert.deepEqual(shared, [{ title: 'Meetbell', text: 'Meetbell: try this on your computer', url: CONFIG.siteUrl }]);
  assert.deepEqual(went, []);
  const closed = link();
  Home.shareSend([closed], { share: () => Promise.reject(Object.assign(new Error('x'), { name: 'AbortError' })) }, go);
  closed.click();
  await tick();
  assert.deepEqual(went, [], 'the visitor closed the sheet: nothing more');
  const broken = link();
  Home.shareSend([broken], { share: () => Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' })) }, go);
  broken.click();
  await tick();
  assert.deepEqual(went, [href], 'sharing failed: the e-mail');
  assert.equal(Home.shareSend([link()], { share: () => Promise.resolve(), canShare: () => false }, go), 0, 'a browser that can\'t share a link: the e-mail');
  const worded = link('mailto:?subject=S&body=' + encodeURIComponent('Meetbell, a free meeting reminder for Windows and Mac: ' + CONFIG.siteUrl));
  const urls = [];
  Home.shareSend([worded], { share: (d) => (urls.push(d.url), Promise.resolve()) }, go);
  worded.click();
  await tick();
  assert.deepEqual(urls, [CONFIG.siteUrl], 'words before the address in the e-mail: the address alone is shared');
  assert.match(read('_src/js/home.js'), /shareSend\(doc\.querySelectorAll\('\.send a\[href\^="mailto:"\]'\), root\.navigator/);
});

// FIX-SITE (the phone's long first layout): no phone has Segoe UI Variable, and looking it up made Chrome's first layout
// of the home about 0.4 s longer on the audit's slow phone. It is named only from 760 px, after the rules it overrides.
test('Segoe UI Variable is asked for only from 760 px', () => {
  const css = read('_src/home.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const outside = css.replace(/@media \(min-width: 760px\) \{[^{}]*(\{[^{}]*\}[^{}]*)*\}/g, '');
  assert.doesNotMatch(outside, /Segoe UI Variable/);
  assert.match(css, /@media \(min-width: 760px\) \{\s*\.sky-hero h1 \{ font-family: 'Segoe UI Variable Display'/);
  assert.ok(css.lastIndexOf("@media (min-width: 760px) { .rcard { font-family: 'Segoe UI Variable Text'") > css.indexOf('.rcard {'), 'the card\'s after its base rule');
});

test('S-4: the city picture\'s top edge fades in (a mask over the horizon row, 14.6 % of its 2400 x 820 and 1200 x 410 pictures), so no hard line crosses the dusk', () => {
  const css = read('_src/home.css');
  assert.match(css, /\.art \.ground \.city \{ -webkit-mask-image: linear-gradient\(to bottom, transparent calc\(0\.0485 \* var\(--rw\)\), #000 calc\(0\.0555 \* var\(--rw\)\)\)/);
  assert.match(read('home.css'), /mask-image: linear-gradient\(to bottom, transparent calc\(0\.0485/, 'the built file has it too');
  // the horizon row of the picture (0.146 of its height) lies inside the ramp, in rw units: 0.146 * 820 / 2400
  const horizon = (0.146 * 820) / 2400;
  assert.ok(horizon > 0.0485 && horizon < 0.0555 + 0.002, `the horizon row (${horizon.toFixed(4)} rw) is inside the fade`);
});

test('S-9: the hero card has 1.2.0\'s stage words and Snooze chevron inside next blocks (shown only when 1.2.0 is live)', () => {
  const src = read('_src/index.html');
  assert.equal((src.match(/<!--next-->Get ready · <!--\/next-->Starting in/g) || []).length, 4);
  assert.match(src, /<!--next-->Time to join · <!--\/next-->Starting in <span class="flap">1<\/span> minute/);
  assert.match(src, /Snooze 2 min<!--next--><svg class="chev"[^>]*aria-hidden="true">[\s\S]*?<\/svg><!--\/next-->/);
  assert.match(read('_src/home.css'), /\.rcard \.snooze \.chev \{ width: 10px;[^}]*margin-inline-start: 6px; \}/);
  const built = read('index.html');
  if (!/winNext|live/.test(JSON.stringify(require('../../_src/site.config.json').winNext || {}) ) || !(require('../../_src/site.config.json').winNext || {}).live) {
    assert.doesNotMatch(built, /Get ready · |class="chev"/, 'not live yet: the 1.1.4 card stays');
  }
});

test('nothing on the home moves by itself for more than five seconds (WCAG 2.2.2): one round a scroll, then rest', () => {
  const css = read('_src/home.css');
  assert.doesNotMatch(css + read('_src/home-nojs.css'), /animation[^;]*\binfinite\b/, 'no endless animation');
  const [, bob] = css.match(/\.ready \.rig \.bob\.moving \{ animation: bob ([\d.]+)s ease-in-out; \}/);
  assert.ok(Number(bob) < 5, `the drift is ${bob} s`);
  const [, one, times, step] = css.match(/\.runway\.moving \.rabbit \{ animation: rabbit ([\d.]+)s linear (\d+); animation-delay: calc\(var\(--i\) \* (\d+)ms\); \}/);
  assert.ok(one * times + (5 * step) / 1000 < 5, 'the lights run under five seconds, the last one\'s start included');

  // the round: a second start while it runs does nothing, the last child's end closes it, an earlier child's does not
  let ended;
  const classes = new Set();
  const last = {};
  const el = { lastElementChild: last, addEventListener: (n, fn) => n === 'animationend' && (ended = fn), classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) } };
  const go = Home.round(el);
  assert.equal(classes.size, 0, 'nothing before the first start');
  go();
  go();
  assert.deepEqual([...classes], ['moving']);
  ended({ target: {} });
  assert.equal(classes.size, 1, 'the first light\'s end is not the round\'s');
  ended({ target: last });
  assert.equal(classes.size, 0);
  go();
  ended({ target: el });
  assert.equal(classes.size, 0, 'the element\'s own animation ends it too');
  assert.doesNotThrow(Home.round(null), 'a page without the plane');
});
