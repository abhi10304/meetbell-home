// Built by _tools/build-site.js from js/boot.js: edit those, not this file.
// Once the page has loaded: the hero may start its bob and fetch its clouds (.ready); the card to try comes on its
// own (js/try-card.js); and the live sky (js/live-sky.js) only where painting is cheap: not on a phone (a coarse
// pointer on a screen under 1024 px) and not on 4 cores or fewer, where the painted golden-hour sky stays. The same
// rule is MeetbellSky.shouldPaint in live-sky.js. None of it competes with the first paint.
addEventListener('load', function () {
  var hero = document.querySelector('.sky-hero');
  if (hero) hero.classList.add('ready');
  var add = function (src) {
    var s = document.createElement('script');
    s.src = src;
    document.body.appendChild(s);
  };
  add('js/try-card.js');
  var coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  var phone = coarse && window.innerWidth < 1024;
  if (!phone && Number(navigator.hardwareConcurrency) > 4) add('js/live-sky.js');
});
