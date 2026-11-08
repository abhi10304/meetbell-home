// js/boot.js decides, once the page has loaded, what the hero may add: the card to try (always, its own file) and
// the live sky (only where it is cheap: not on phones, not on 4 cores or fewer). What these pin: the rule, and that
// nothing is fetched before load. Run in a stand-in window.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const CODE = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'boot.js'), 'utf8');

function boot({ coarse, width, cores }) {
  const added = [];
  const listeners = {};
  const hero = { classList: { added: [], add(c) { this.added.push(c); } } };
  const win = {
    innerWidth: width,
    navigator: { hardwareConcurrency: cores },
    matchMedia: (q) => ({ matches: /coarse/.test(q) ? coarse : false }),
    addEventListener: (type, fn) => (listeners[type] = fn),
    document: {
      querySelector: () => hero,
      createElement: () => ({}),
      body: { appendChild: (el) => added.push(el.src) }
    }
  };
  win.window = win;
  vm.runInNewContext(CODE, win);
  assert.deepEqual(added, [], 'nothing before load');
  listeners.load();
  return { added, hero };
}

test('a desktop with 8 cores gets the card to try and the live sky; the hero is marked ready', () => {
  const r = boot({ coarse: false, width: 1440, cores: 8 });
  assert.deepEqual(r.added, ['js/try-card.js', 'js/live-sky.js']);
  assert.deepEqual(r.hero.classList.added, ['ready']);
});

test('a phone or a 4-core machine gets only the card to try (the painted sky stays)', () => {
  assert.deepEqual(boot({ coarse: true, width: 390, cores: 8 }).added, ['js/try-card.js']);
  assert.deepEqual(boot({ coarse: false, width: 1440, cores: 4 }).added, ['js/try-card.js']);
});
