// _src/js/try-card.js turns the home hero's card into something to try (gate W1). What these pin:
// - it says only what the app really does (snooze = 2 minutes, running late = a 5-minute note you send yourself,
//   Join opens Teams or Zoom), and never that a meeting was joined;
// - with reduced motion the plane only fades, it never flies;
// - without script the card stays a picture inside the plane's role="img" (no dead buttons).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const Try = require('../../_src/js/try-card.js');

test('the messages say what the app does, with its defaults (snooze 2 min, late 5 min, you press Send)', () => {
  assert.match(Try.SAY.snooze, /2 minutes/);
  assert.match(Try.SAY.late, /5 minutes/);
  assert.match(Try.SAY.late, /You press Send/);
  assert.match(Try.SAY.join, /Teams or Zoom/);
  assert.doesNotMatch(Object.values(Try.SAY).join(' '), /you('ve| have) joined|joined the meeting/i);
});

test('reduced motion: the plane only fades; otherwise it climbs away to the right', () => {
  const calm = Try.plan(true);
  assert.ok(calm.leave.every((k) => !('transform' in k)) && calm.back.every((k) => !('transform' in k)));
  const fly = Try.plan(false);
  assert.match(fly.leave.at(-1).transform, /translate\(40vw, -42vh\)/);
  assert.ok(fly.leaveMs >= 1000 && fly.leaveMs <= 1600);
});

test('without script the card is part of the plane\'s picture: aria-hidden, no buttons in the markup', () => {
  const home = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
  const flight = home.match(/<div class="flight[^"]*" role="img" aria-label="[^"]+">([\s\S]*?)<div class="say">/)[1];
  assert.match(flight, /<div class="banner" aria-hidden="true">/);
  assert.doesNotMatch(flight, /<button/);
  assert.ok(fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'try-card.js'), 'utf8').includes('MeetbellTryCard'), 'the card to try is its own file');
  assert.ok(!fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'live-sky.js'), 'utf8').includes('MeetbellTryCard'), 'and not in the sky bundle');
});
