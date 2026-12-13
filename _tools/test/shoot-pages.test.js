// _tools/shoot-pages.js's wait for a page's pictures (VERIFY-R4C). open() waited until every image was complete, but a lazy
// image outside the viewport is never fetched until it comes near, so every page with one (the home has five below
// the fold) paid the whole 20 s wait: the Chrome tests took 20 minutes and the test folder looked hung. What this pins:
// a lazy picture off screen isn't waited for; any other picture still is, a lazy one in view included; open() and a
// full-page shot's resize() both use the one wait.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { IMAGES_READY } = require('../shoot-pages.js');

// A stand-in page 900 px tall and 1440 wide: each image { complete, loading, top, height }.
function ready(images) {
  const document = {
    images: images.map((i) => ({
      complete: i.complete,
      loading: i.loading || 'auto',
      getBoundingClientRect: () => ({ top: i.top, bottom: i.top + i.height, left: 0, right: i.height ? 400 : 0 }),
    })),
  };
  return vm.runInNewContext(IMAGES_READY, { document, innerHeight: 900, innerWidth: 1440 });
}

test('the page wait skips a lazy picture below the fold, and waits for every picture a visitor sees', () => {
  assert.equal(typeof IMAGES_READY, 'string', 'shoot-pages.js exports its wait');
  const done = { complete: true, top: 0, height: 300 };
  assert.equal(ready([done]), true);
  assert.equal(ready([done, { complete: false, loading: 'lazy', top: 2400, height: 500 }]), true, 'a lazy picture below the fold');
  assert.equal(ready([done, { complete: false, loading: 'lazy', top: -900, height: 400 }]), true, 'a lazy picture above it (scrolled past)');
  assert.equal(ready([done, { complete: false, loading: 'lazy', top: 0, height: 0 }]), true, 'a lazy picture not shown (display: none)');
  assert.equal(ready([done, { complete: false, loading: 'lazy', top: 700, height: 500 }]), false, 'a lazy picture reaching into view');
  assert.equal(ready([done, { complete: false, loading: 'eager', top: 2400, height: 500 }]), false, 'an eager picture, wherever it is');
  assert.equal(ready([done, { complete: false, top: 2400, height: 500 }]), false, 'a picture without loading="lazy"');
});

test('open() and a full-page shot\'s resize() both wait with it, and nothing else waits for every image', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'shoot-pages.js'), 'utf8');
  assert.equal(src.match(/until\(IMAGES_READY, s\)/g).length, 2);
  assert.doesNotMatch(src, /every\(\(i\) => i\.complete\)/);
});
